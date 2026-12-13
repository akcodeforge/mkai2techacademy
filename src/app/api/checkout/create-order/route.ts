import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';
import { CommerceService } from '@/lib/services/commerceService';
import {
  CashfreeConfigError,
  CashfreeGatewayError,
  CashfreeService,
} from '@/lib/payments/cashfree';

const MAX_ORDER_NUMBER_ATTEMPTS = 5;
type CheckoutPaymentMode = 'MANUAL_UPI' | 'CASHFREE';

function generateSecureOrderNumber(date: Date = new Date()): string {
  const today = date.toISOString().slice(0, 10).replace(/-/g, '');
  const randomSuffix = crypto.randomBytes(6).toString('hex').toUpperCase();
  return `ORD-${today}-${randomSuffix}`;
}

function buildScopedIdempotencyKey(
  userId: string,
  paymentMode: CheckoutPaymentMode,
  productType: string,
  productId: string,
  clientKey: string
): string {
  const digest = crypto
    .createHash('sha256')
    .update(`${userId}:${paymentMode}:${productType}:${productId}:${clientKey}`)
    .digest('hex')
    .slice(0, 32);
  return `IDEM_${paymentMode}_${digest}`;
}

function formatOrderPricing(order: {
  originalAmount: unknown;
  couponDiscount: unknown;
  referralDiscount: unknown;
  taxableAmount: unknown;
  cgstAmount: unknown;
  sgstAmount: unknown;
  igstAmount: unknown;
  finalAmount: unknown;
}) {
  return {
    originalAmount: Number(order.originalAmount),
    couponDiscount: Number(order.couponDiscount),
    referralDiscount: Number(order.referralDiscount),
    taxableAmount: Number(order.taxableAmount),
    cgstAmount: Number(order.cgstAmount),
    sgstAmount: Number(order.sgstAmount),
    igstAmount: Number(order.igstAmount),
    finalAmount: Number(order.finalAmount),
  };
}

/**
 * Create Payment Order for Course or Batch Purchase (Manual UPI QR or Cashfree PG)
 * PRD §10, §11, §12:
 * - Student buys for self only
 * - Single product purchase (No bundles, no cart)
 * - Server-side discount calculation & 50% cap
 * - Client-supplied amounts, currency, status, or gateway IDs are never trusted
 */
export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.STUDENT, UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = await req.json();
    const {
      productType,
      productId,
      couponCode,
      useReferralBalance = false,
      billingDetails,
      paymentMode: rawPaymentMode,
      idempotencyKey: bodyIdempotencyKey,
    } = body;

    const paymentMode: CheckoutPaymentMode =
      rawPaymentMode === undefined || rawPaymentMode === null || rawPaymentMode === ''
        ? 'MANUAL_UPI'
        : rawPaymentMode;

    if (paymentMode !== 'MANUAL_UPI' && paymentMode !== 'CASHFREE') {
      return NextResponse.json(
        { error: 'Valid payment mode (MANUAL_UPI or CASHFREE) is required.' },
        { status: 400 }
      );
    }

    const rawClientIdemKey =
      (req.headers.get('x-idempotency-key') ?? bodyIdempotencyKey ?? '').toString().trim();
    if (rawClientIdemKey.length > 128) {
      return NextResponse.json(
        { error: 'Idempotency key must not exceed 128 characters.' },
        { status: 400 }
      );
    }

    if (!productType || !['COURSE', 'BATCH'].includes(productType)) {
      return NextResponse.json({ error: 'Valid product type (COURSE or BATCH) is required.' }, { status: 400 });
    }

    if (!productId) {
      return NextResponse.json({ error: 'Product ID is required.' }, { status: 400 });
    }

    // 1. Fetch Product & Price from Database (Never trust client prices)
    let productTitle = '';
    let originalPrice = 0;
    let courseId: string | null = null;
    let batchId: string | null = null;

    if (productType === 'COURSE') {
      const course = await prisma.course.findUnique({
        where: { id: productId },
      });
      if (!course || !course.isPublished || course.deletedAt !== null) {
        return NextResponse.json({ error: 'Selected course is not available for purchase.' }, { status: 404 });
      }
      productTitle = course.title;
      originalPrice = Number(course.discountedPrice ?? course.basePrice);
      courseId = course.id;
    } else {
      const batch = await prisma.batch.findUnique({
        where: { id: productId },
      });
      if (!batch || !batch.isPublished) {
        return NextResponse.json({ error: 'Selected batch is not available for purchase.' }, { status: 404 });
      }
      productTitle = batch.name;
      originalPrice = Number(batch.discountedPrice ?? batch.basePrice);
      batchId = batch.id;
    }

    // 2. Prevent Duplicate Enrolment Check
    const activeEntitlement = await prisma.entitlement.findFirst({
      where: {
        userId: auth.user.id,
        productType,
        ...(courseId ? { courseId } : { batchId }),
        isActive: true,
        expiresAt: { gt: new Date() },
      },
    });

    if (activeEntitlement) {
      return NextResponse.json(
        {
          error: `You already have an active enrollment in "${productTitle}". Repurchase is not permitted while current access is active.`,
        },
        { status: 409 }
      );
    }

    // 3. Server-side Coupon Validation
    let couponDiscount = 0;
    let validatedCouponCode: string | null = null;

    if (couponCode && couponCode.trim()) {
      const couponValidation = await CommerceService.validateCoupon(
        couponCode,
        auth.user.id,
        productType,
        productId,
        originalPrice
      );

      if (!couponValidation.isValid) {
        return NextResponse.json({ error: couponValidation.reason }, { status: 400 });
      }
      couponDiscount = couponValidation.discountAmount;
      validatedCouponCode = couponValidation.code || null;
    }

    // 4. Server-side Referral Reward Balance Check
    let referralDiscount = 0;
    if (useReferralBalance) {
      const availableBalance = await CommerceService.getReferralBalance(auth.user.id);
      referralDiscount = Math.min(availableBalance, originalPrice);
    }

    // 5. Calculate Final Pricing Breakdown with 50% Cap (PRD §11)
    const pricing = CommerceService.calculatePricing(
      originalPrice,
      couponDiscount,
      referralDiscount
    );

    // 6. Update student billing state if supplied
    if (billingDetails?.state) {
      await prisma.studentProfile.updateMany({
        where: { userId: auth.user.id },
        data: {
          state: billingDetails.state,
          city: billingDetails.city || undefined,
          addressLine: billingDetails.address || undefined,
          pincode: billingDetails.pincode || undefined,
        },
      });
    }

    // 7. Payment-Mode Configuration Pre-Check & Idempotency Replay Handling
    const scopedIdempotencyKey = rawClientIdemKey
      ? buildScopedIdempotencyKey(auth.user.id, paymentMode, productType, productId, rawClientIdemKey)
      : null;

    if (paymentMode === 'CASHFREE') {
      const explicitMockAllowed =
        process.env.NODE_ENV === 'test' && process.env.CASHFREE_ALLOW_DEV_MOCK === 'true';
      if (!explicitMockAllowed && !CashfreeService.isApiConfigured()) {
        return NextResponse.json(
          { error: 'Cashfree online payment is currently unavailable. Please contact Academy support.' },
          { status: 503 }
        );
      }

      const amountPaise = Math.round(pricing.finalAmount * 100);
      if (!Number.isFinite(pricing.finalAmount) || amountPaise <= 0) {
        return NextResponse.json(
          { error: 'Cashfree online checkout requires a positive payable INR amount.' },
          { status: 400 }
        );
      }

      const buildCashfreeReplayResponse = async (initialOrder: any) => {
        let existingOrder = initialOrder;
        if (existingOrder.userId !== auth.user.id) {
          return NextResponse.json({ error: 'Order ownership mismatch.' }, { status: 403 });
        }

        // If a concurrent request with the same idempotencyKey is currently awaiting Cashfree /orders,
        // wait briefly for cashfreeOrderId initialization instead of prematurely failing.
        for (
          let waitAttempt = 0;
          waitAttempt < 10 && existingOrder.status === 'PENDING' && !existingOrder.cashfreeOrderId;
          waitAttempt++
        ) {
          await new Promise((resolve) => setTimeout(resolve, 50));
          const refreshed = await prisma.order.findUnique({ where: { id: existingOrder.id } });
          if (!refreshed) break;
          existingOrder = refreshed;
        }

        if (existingOrder.status === 'SUCCESSFUL') {
          return NextResponse.json(
            { error: 'This order has already been paid and fulfilled.' },
            { status: 409 }
          );
        }
        if (existingOrder.status === 'REFUNDED') {
          return NextResponse.json(
            { error: 'This order has already been refunded.' },
            { status: 409 }
          );
        }
        if (existingOrder.status === 'FAILED' || !existingOrder.cashfreeOrderId) {
          return NextResponse.json(
            { error: 'Previous payment order attempt failed or is still initializing; please retry.' },
            { status: 409 }
          );
        }

        let cfStatus: any;
        try {
          cfStatus = await CashfreeService.getOrderStatus(existingOrder.orderNumber);
        } catch (gwErr: any) {
          if (gwErr instanceof CashfreeConfigError) {
            return NextResponse.json(
              { error: 'Cashfree online payment is currently unavailable.' },
              { status: 503 }
            );
          }
          if (gwErr instanceof CashfreeGatewayError && gwErr.code === 'CASHFREE_TIMEOUT') {
            return NextResponse.json(
              { error: 'Payment gateway timed out while retrieving order status. Please retry.' },
              { status: 504 }
            );
          }
          return NextResponse.json(
            { error: 'Payment gateway failed while retrieving order status. Please try again.' },
            { status: 502 }
          );
        }
        if (String(cfStatus?.order_status || '').toUpperCase() === 'PAID') {
          return NextResponse.json(
            { error: 'Payment is already completed on Cashfree; please verify payment.' },
            { status: 409 }
          );
        }

        const sessionFromGateway =
          typeof cfStatus?.payment_session_id === 'string' && cfStatus.payment_session_id.trim()
            ? cfStatus.payment_session_id.trim()
            : null;

        return NextResponse.json({
          success: true,
          idempotentReplay: true,
          orderId: existingOrder.id,
          orderNumber: existingOrder.orderNumber,
          cashfreeOrderId: existingOrder.cashfreeOrderId,
          paymentSessionId: sessionFromGateway,
          orderStatus: cfStatus?.order_status || 'ACTIVE',
          status: existingOrder.status,
          paymentMode: 'CASHFREE',
          currency: 'INR',
          amountPaise: Math.round(Number(existingOrder.finalAmount) * 100),
          pricing: formatOrderPricing(existingOrder),
          product: {
            id: productId,
            type: productType,
            title: productTitle,
          },
        });
      };

      if (scopedIdempotencyKey) {
        const existingIdempotentOrder = await prisma.order.findUnique({
          where: { idempotencyKey: scopedIdempotencyKey },
        });
        if (existingIdempotentOrder) {
          return await buildCashfreeReplayResponse(existingIdempotentOrder);
        }
      }

      // Create internal PENDING Cashfree order before external gateway call
      let order: any = null;
      for (let attempt = 0; attempt < MAX_ORDER_NUMBER_ATTEMPTS; attempt++) {
        const orderNumber = generateSecureOrderNumber();
        const idempotencyKey =
          scopedIdempotencyKey || `IDEM_${orderNumber}_${crypto.randomBytes(8).toString('hex')}`;
        try {
          order = await prisma.$transaction(async (tx) => {
            if (productType === 'COURSE' && courseId) {
              const lockedCourse = await tx.$queryRaw<Array<{ id: string }>>`
                SELECT id FROM "Course" WHERE id = ${courseId} AND "deletedAt" IS NULL AND "isPublished" = true FOR SHARE
              `;
              if (lockedCourse.length === 0) {
                throw new Error('COURSE_UNAVAILABLE');
              }
            }
            return tx.order.create({
              data: {
                orderNumber,
                userId: auth.user.id,
                productType,
                courseId,
                batchId,
                originalAmount: pricing.originalAmount,
                couponCode: validatedCouponCode,
                couponDiscount: pricing.couponDiscount,
                referralDiscount: pricing.referralDiscount,
                taxableAmount: pricing.taxableAmount,
                cgstAmount: pricing.cgstAmount,
                sgstAmount: pricing.sgstAmount,
                igstAmount: pricing.igstAmount,
                finalAmount: pricing.finalAmount,
                status: 'PENDING',
                paymentGateway: 'CASHFREE',
                cashfreeOrderId: null,
                idempotencyKey,
              },
            });
          });
          break;
        } catch (createErr: any) {
          if (createErr?.message === 'COURSE_UNAVAILABLE') {
            return NextResponse.json({ error: 'Selected course is not available for purchase.' }, { status: 404 });
          }
          const target = Array.isArray(createErr?.meta?.target)
            ? createErr.meta.target.join(',')
            : String(createErr?.meta?.target || '');
          if (createErr?.code === 'P2002' && scopedIdempotencyKey && target.includes('idempotencyKey')) {
            const winningOrder = await prisma.order.findUnique({
              where: { idempotencyKey: scopedIdempotencyKey },
            });
            if (winningOrder) {
              return await buildCashfreeReplayResponse(winningOrder);
            }
          }
          if (createErr?.code === 'P2002' && attempt < MAX_ORDER_NUMBER_ATTEMPTS - 1) {
            continue;
          }
          throw createErr;
        }
      }

      if (!order) {
        throw new Error('ORDER_CREATION_EXHAUSTED');
      }

      const studentProfile = await prisma.studentProfile.findUnique({
        where: { userId: auth.user.id },
        select: { mobile: true },
      });
      const customerPhone =
        studentProfile?.mobile && studentProfile.mobile.trim().length >= 10
          ? studentProfile.mobile.trim()
          : '9999999999';
      const appUrl = (process.env.NEXT_PUBLIC_APP_URL || '').trim().replace(/\/+$/, '');

      let cfOrder: Awaited<ReturnType<typeof CashfreeService.createOrder>>;
      try {
        cfOrder = await CashfreeService.createOrder({
          orderId: order.orderNumber,
          orderAmount: pricing.finalAmount,
          orderCurrency: 'INR',
          customerDetails: {
            customerId: auth.user.id,
            customerName:
              (typeof billingDetails?.fullName === 'string' && billingDetails.fullName.trim()) ||
              auth.user.name ||
              'Student',
            customerEmail: auth.user.email,
            customerPhone,
          },
          orderMeta: appUrl
            ? {
                returnUrl: `${appUrl}/student/orders?order_id=${encodeURIComponent(order.orderNumber)}`,
                notifyUrl: `${appUrl}/api/webhooks/cashfree`,
              }
            : undefined,
          orderNote: `${productType}: ${productTitle}`.slice(0, 200),
        });
      } catch (gwErr: any) {
        // Prevent orphaned PENDING orders with null cashfreeOrderId on gateway failure/timeout
        await prisma.order.updateMany({
          where: {
            id: order.id,
            status: 'PENDING',
            cashfreeOrderId: null,
          },
          data: {
            status: 'FAILED',
          },
        });

        if (gwErr instanceof CashfreeConfigError) {
          return NextResponse.json(
            { error: 'Cashfree online payment is currently unavailable.' },
            { status: 503 }
          );
        }
        if (gwErr instanceof CashfreeGatewayError && gwErr.code === 'CASHFREE_TIMEOUT') {
          return NextResponse.json(
            { error: 'Payment gateway timed out while initializing order. Please retry.' },
            { status: 504 }
          );
        }
        return NextResponse.json(
          { error: 'Payment gateway failed to initialize order. Please try again.' },
          { status: 502 }
        );
      }

      const bound = await prisma.order.updateMany({
        where: {
          id: order.id,
          status: 'PENDING',
          cashfreeOrderId: null,
        },
        data: {
          cashfreeOrderId: cfOrder.cfOrderId,
        },
      });

      if (bound.count !== 1) {
        return NextResponse.json(
          { error: 'Order state changed concurrently during payment initialization.' },
          { status: 409 }
        );
      }

      return NextResponse.json({
        success: true,
        orderId: order.id,
        orderNumber: order.orderNumber,
        cashfreeOrderId: cfOrder.cfOrderId,
        paymentSessionId: cfOrder.paymentSessionId,
        orderStatus: cfOrder.orderStatus,
        status: 'PENDING',
        paymentMode: 'CASHFREE',
        currency: 'INR',
        amountPaise,
        pricing,
        product: {
          id: productId,
          type: productType,
          title: productTitle,
        },
      });
    }

    // 7b. Check Manual UPI Payment Configuration
    const paymentSetting = await prisma.paymentSetting.findUnique({
      where: { id: 'default' },
    });

    if (!paymentSetting || !paymentSetting.isManualUpiEnabled || !paymentSetting.upiId) {
      return NextResponse.json(
        { error: 'Manual UPI payment is currently unavailable. Please contact Academy support.' },
        { status: 503 }
      );
    }

    // 8. Price-Locking Safeguard:
    // If an order for this product is already VERIFICATION_PENDING, return it as-is without repricing.
    const lockedOrder = await prisma.order.findFirst({
      where: {
        userId: auth.user.id,
        productType,
        ...(productType === 'COURSE' ? { courseId } : { batchId }),
        status: 'VERIFICATION_PENDING',
      },
      orderBy: { createdAt: 'desc' },
    });

    if (lockedOrder) {
      return NextResponse.json({
        success: true,
        orderId: lockedOrder.id,
        orderNumber: lockedOrder.orderNumber,
        status: lockedOrder.status,
        paymentMode: 'MANUAL_UPI',
        pricing: formatOrderPricing(lockedOrder),
        product: {
          id: productId,
          type: productType,
          title: productTitle,
        },
        upiConfig: {
          upiId: paymentSetting.upiId,
          displayName: paymentSetting.displayName,
          qrImageUrl: paymentSetting.qrImageUrl,
          studentInstructions: paymentSetting.studentInstructions,
          supportContact: paymentSetting.supportContact,
        },
      });
    }

    // 9. Persist Manual UPI Order in Database with CSPRNG Order Number & collision retry
    let order: any = null;
    for (let attempt = 0; attempt < MAX_ORDER_NUMBER_ATTEMPTS; attempt++) {
      const orderNumber = generateSecureOrderNumber();
      const idempotencyKey =
        scopedIdempotencyKey || `IDEM_${orderNumber}_${crypto.randomBytes(8).toString('hex')}`;
      try {
        order = await prisma.$transaction(async (tx) => {
          if (productType === 'COURSE' && courseId) {
            const lockedCourse = await tx.$queryRaw<Array<{ id: string }>>`
              SELECT id FROM "Course" WHERE id = ${courseId} AND "deletedAt" IS NULL AND "isPublished" = true FOR SHARE
            `;
            if (lockedCourse.length === 0) {
              throw new Error('COURSE_UNAVAILABLE');
            }
          }
          return tx.order.create({
            data: {
              orderNumber,
              userId: auth.user.id,
              productType,
              courseId,
              batchId,
              originalAmount: pricing.originalAmount,
              couponCode: validatedCouponCode,
              couponDiscount: pricing.couponDiscount,
              referralDiscount: pricing.referralDiscount,
              taxableAmount: pricing.taxableAmount,
              cgstAmount: pricing.cgstAmount,
              sgstAmount: pricing.sgstAmount,
              igstAmount: pricing.igstAmount,
              finalAmount: pricing.finalAmount,
              status: 'PENDING',
              paymentGateway: 'MANUAL_UPI',
              idempotencyKey,
            },
          });
        });
        break;
      } catch (createErr: any) {
        if (createErr?.message === 'COURSE_UNAVAILABLE') {
          return NextResponse.json({ error: 'Selected course is not available for purchase.' }, { status: 404 });
        }
        const target = Array.isArray(createErr?.meta?.target)
          ? createErr.meta.target.join(',')
          : String(createErr?.meta?.target || '');
        if (createErr?.code === 'P2002' && scopedIdempotencyKey && target.includes('idempotencyKey')) {
          const existingOrder = await prisma.order.findUnique({
            where: { idempotencyKey: scopedIdempotencyKey },
          });
          if (existingOrder) {
            return NextResponse.json({
              success: true,
              idempotentReplay: true,
              orderId: existingOrder.id,
              orderNumber: existingOrder.orderNumber,
              status: existingOrder.status,
              paymentMode: 'MANUAL_UPI',
              pricing: formatOrderPricing(existingOrder),
              product: {
                id: productId,
                type: productType,
                title: productTitle,
              },
              upiConfig: {
                upiId: paymentSetting.upiId,
                displayName: paymentSetting.displayName,
                qrImageUrl: paymentSetting.qrImageUrl,
                studentInstructions: paymentSetting.studentInstructions,
                supportContact: paymentSetting.supportContact,
              },
            });
          }
        }
        if (createErr?.code === 'P2002' && attempt < MAX_ORDER_NUMBER_ATTEMPTS - 1) {
          continue;
        }
        throw createErr;
      }
    }

    if (!order) {
      throw new Error('ORDER_CREATION_EXHAUSTED');
    }

    return NextResponse.json({
      success: true,
      orderId: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      paymentMode: 'MANUAL_UPI',
      pricing,
      product: {
        id: productId,
        type: productType,
        title: productTitle,
      },
      upiConfig: {
        upiId: paymentSetting.upiId,
        displayName: paymentSetting.displayName,
        qrImageUrl: paymentSetting.qrImageUrl,
        studentInstructions: paymentSetting.studentInstructions,
        supportContact: paymentSetting.supportContact,
      },
    });
  } catch (error) {
    console.error('Order creation error.');
    return NextResponse.json(
      { error: 'Failed to create payment order.' },
      { status: 500 }
    );
  }
}
