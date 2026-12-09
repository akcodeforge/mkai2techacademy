import prisma from '@/lib/prisma';
import { TAX_CONFIG } from '@/lib/config/taxConfig';

export class FulfillmentValidationError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'FulfillmentValidationError';
    this.code = code;
  }
}

export interface CouponValidationResult {
  isValid: boolean;
  couponId?: string;
  code?: string;
  discountType?: 'PERCENTAGE' | 'FIXED_AMOUNT';
  discountValue?: number;
  discountAmount: number;
  reason?: string;
}

export interface PricingBreakdown {
  originalAmount: number;
  couponDiscount: number;
  referralDiscount: number;
  totalDiscount: number;
  discountPercentage: number;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  finalAmount: number;
  isDiscountCapped: boolean;
  maxAllowedDiscount: number;
}

export function calculateValidityDays(validityType?: string, customDays?: number | null): number {
  switch (validityType) {
    case 'DAYS_30':
      return 30;
    case 'MONTHS_3':
      return 90;
    case 'MONTHS_6':
      return 180;
    case 'YEAR_1':
      return 365;
    case 'LIFETIME':
      return 3650;
    case 'CUSTOM_DAYS':
      return customDays || 365;
    default:
      return 365;
  }
}

export class CommerceService {
  /**
   * Maximum combined discount percentage permitted across coupon and referral rewards (PRD §11)
   */
  static readonly MAX_COMBINED_DISCOUNT_PERCENT = 50; // 50% cap

  /**
   * Validate coupon code for a user and product
   */
  static async validateCoupon(
    code: string,
    userId: string,
    productType: 'COURSE' | 'BATCH',
    productId: string,
    originalAmount: number
  ): Promise<CouponValidationResult> {
    if (!code || !code.trim()) {
      return { isValid: false, discountAmount: 0, reason: 'Coupon code cannot be empty.' };
    }

    const cleanCode = code.trim().toUpperCase();

    const coupon = await prisma.coupon.findUnique({
      where: { code: cleanCode },
    });

    if (!coupon) {
      return { isValid: false, discountAmount: 0, reason: `Invalid coupon code: '${cleanCode}'.` };
    }

    if (!coupon.isActive) {
      return { isValid: false, discountAmount: 0, reason: 'This coupon is currently inactive.' };
    }

    const now = new Date();
    if (now < new Date(coupon.validFrom)) {
      return { isValid: false, discountAmount: 0, reason: 'This coupon is not yet valid.' };
    }

    if (now > new Date(coupon.validUntil)) {
      return { isValid: false, discountAmount: 0, reason: 'This coupon has expired.' };
    }

    if (coupon.maxTotalUses !== null && coupon.usedCount >= coupon.maxTotalUses) {
      return { isValid: false, discountAmount: 0, reason: 'Coupon usage limit has been reached.' };
    }

    if (originalAmount < Number(coupon.minPurchase)) {
      return {
        isValid: false,
        discountAmount: 0,
        reason: `Minimum purchase of ₹${Number(coupon.minPurchase).toLocaleString('en-IN')} required to use this coupon.`,
      };
    }

    // Product scope validation
    if (productType === 'COURSE' && coupon.applicableCourseId && coupon.applicableCourseId !== productId) {
      return { isValid: false, discountAmount: 0, reason: 'This coupon is not applicable to this course.' };
    }

    if (productType === 'BATCH' && coupon.applicableBatchId && coupon.applicableBatchId !== productId) {
      return { isValid: false, discountAmount: 0, reason: 'This coupon is not applicable to this batch.' };
    }

    // Single use globally per student (PRD §11)
    const existingRedemption = await prisma.couponRedemption.findUnique({
      where: {
        couponId_userId: {
          couponId: coupon.id,
          userId,
        },
      },
    });

    if (existingRedemption) {
      return {
        isValid: false,
        discountAmount: 0,
        reason: 'You have already redeemed this coupon code. Coupons can only be used once per student.',
      };
    }

    // Calculate discount amount
    let discountAmount = 0;
    const couponDiscountValue = Number(coupon.discountValue);
    if (coupon.discountType === 'PERCENTAGE') {
      discountAmount = Math.round((couponDiscountValue / 100) * originalAmount);
    } else {
      discountAmount = couponDiscountValue;
    }

    // Safety: discount cannot exceed original amount
    discountAmount = Math.min(discountAmount, originalAmount);

    return {
      isValid: true,
      couponId: coupon.id,
      code: coupon.code,
      discountType: coupon.discountType as 'PERCENTAGE' | 'FIXED_AMOUNT',
      discountValue: couponDiscountValue,
      discountAmount,
    };
  }

  /**
   * Get student's available referral reward balance
   */
  static async getReferralBalance(userId: string): Promise<number> {
    const records = await prisma.rewardLedger.findMany({
      where: { userId },
    });

    const balance = records.reduce((sum, r) => sum + Number(r.amount), 0);
    return Math.max(0, balance);
  }

  /**
   * Calculate final pricing breakdown enforcing server-side discount cap (PRD §11)
   */
  static calculatePricing(
    originalAmount: number,
    rawCouponDiscount: number = 0,
    rawReferralDiscount: number = 0
  ): PricingBreakdown {
    const maxAllowedDiscount = Math.round((this.MAX_COMBINED_DISCOUNT_PERCENT / 100) * originalAmount);
    const requestedTotalDiscount = rawCouponDiscount + rawReferralDiscount;

    let couponDiscount = rawCouponDiscount;
    let referralDiscount = rawReferralDiscount;
    let isDiscountCapped = false;

    if (requestedTotalDiscount > maxAllowedDiscount) {
      isDiscountCapped = true;
      couponDiscount = Math.min(rawCouponDiscount, maxAllowedDiscount);
      const remainingAllowed = maxAllowedDiscount - couponDiscount;
      referralDiscount = Math.min(rawReferralDiscount, remainingAllowed);
    }

    const totalDiscount = couponDiscount + referralDiscount;
    const finalAmount = Math.max(0, originalAmount - totalDiscount);
    const discountPercentage = Number(((totalDiscount / originalAmount) * 100).toFixed(1));

    // Under provisional tax configuration, tuition is displayed transparently
    const taxableAmount = finalAmount;
    const cgstAmount = 0;
    const sgstAmount = 0;
    const igstAmount = 0;

    return {
      originalAmount,
      couponDiscount,
      referralDiscount,
      totalDiscount,
      discountPercentage,
      taxableAmount,
      cgstAmount,
      sgstAmount,
      igstAmount,
      finalAmount,
      isDiscountCapped,
      maxAllowedDiscount,
    };
  }

  /**
   * Allocate next database-atomic tax invoice / provisional tuition receipt number
   * using PostgreSQL sequence `invoice_number_seq`.
   * Format: MKAN/2026-27/INV-XXXXX
   */
  static async generateInvoiceNumber(
    db: { $queryRaw: typeof prisma.$queryRaw } = prisma
  ): Promise<string> {
    const rows = await db.$queryRaw<Array<{ seq: bigint | number | string }>>`
      SELECT nextval('invoice_number_seq') AS "seq"
    `;
    const rawSeq = rows?.[0]?.seq;
    const seqNum = typeof rawSeq === 'bigint' ? Number(rawSeq) : Number(rawSeq);
    if (!Number.isFinite(seqNum) || seqNum < 1) {
      throw new Error('Failed to allocate monotonic invoice sequence number.');
    }
    const nextSeq = String(Math.trunc(seqNum)).padStart(5, '0');
    return `MKAN/2026-27/INV-${nextSeq}`;
  }

  /**
   * Allocate next database-atomic credit note number
   * using PostgreSQL sequence `credit_note_number_seq`.
   * Format: MKAN/2026-27/CN-XXXXX
   */
  static async generateCreditNoteNumber(
    db: { $queryRaw: typeof prisma.$queryRaw } = prisma
  ): Promise<string> {
    const rows = await db.$queryRaw<Array<{ seq: bigint | number | string }>>`
      SELECT nextval('credit_note_number_seq') AS "seq"
    `;
    const rawSeq = rows?.[0]?.seq;
    const seqNum = typeof rawSeq === 'bigint' ? Number(rawSeq) : Number(rawSeq);
    if (!Number.isFinite(seqNum) || seqNum < 1) {
      throw new Error('Failed to allocate monotonic credit note sequence number.');
    }
    const nextSeq = String(Math.trunc(seqNum)).padStart(5, '0');
    return `MKAN/2026-27/CN-${nextSeq}`;
  }

  /**
   * Atomic Order Fulfillment on Verified Payment.
   * Order-State Transition Rules:
   * - MANUAL_UPI: allowed only from VERIFICATION_PENDING
   * - CASHFREE_ONLINE: allowed from PENDING or FAILED (safe recovery for delayed/out-of-order SUCCESS after FAILED)
   * - MANUAL_ADMIN: allowed from PENDING, VERIFICATION_PENDING, or FAILED
   * - SUCCESSFUL orders return idempotently; REFUNDED orders are terminal and always rejected.
   */
  static async fulfillOrder(
    orderId: string,
    paymentDetails: {
      gatewayTxnId: string;
      method: string;
      amount: number;
      rawWebhookData?: string;
      enrolmentSource?: 'CASHFREE_ONLINE' | 'MANUAL_UPI' | 'MANUAL_ADMIN';
      adminId?: string;
      submissionId?: string;
    }
  ): Promise<{ success: boolean; isAlreadyFulfilled: boolean }> {
    const existingOrder = await prisma.order.findUnique({
      where: { id: orderId },
      include: {
        user: { include: { studentProfile: true } },
        course: true,
        batch: true,
        entitlement: true,
        invoice: true,
      },
    });

    if (!existingOrder) {
      throw new Error(`Order not found: ${orderId}`);
    }

    // Idempotency check: if order is already SUCCESSFUL, return early
    if (existingOrder.status === 'SUCCESSFUL') {
      return { success: true, isAlreadyFulfilled: true };
    }

    const enrolmentSource = paymentDetails.enrolmentSource || 'CASHFREE_ONLINE';

    if (enrolmentSource === 'CASHFREE_ONLINE' && existingOrder.paymentGateway !== 'CASHFREE') {
      throw new Error(`Order ${existingOrder.orderNumber} is not a Cashfree order.`);
    }

    const allowedSourceStatuses: Array<'PENDING' | 'VERIFICATION_PENDING' | 'FAILED'> =
      enrolmentSource === 'MANUAL_UPI'
        ? ['VERIFICATION_PENDING']
        : enrolmentSource === 'CASHFREE_ONLINE'
          ? ['PENDING', 'FAILED']
          : ['PENDING', 'VERIFICATION_PENDING', 'FAILED'];

    if (!allowedSourceStatuses.includes(existingOrder.status as any)) {
      throw new Error(
        `Order ${existingOrder.orderNumber} cannot be fulfilled from status '${existingOrder.status}' via '${enrolmentSource}'.`
      );
    }

    const userId = existingOrder.userId;
    const productType = existingOrder.productType as 'COURSE' | 'BATCH';
    const course = existingOrder.course;
    const batch = existingOrder.batch;

    // Calculate entitlement validity in days
    const validityDays = calculateValidityDays(
      course?.validityType || batch?.validityType,
      course?.customDays || batch?.customDays
    );
    const expiresAt = new Date(Date.now() + validityDays * 24 * 60 * 60 * 1000);

    // Fetch Super Admin for audit log linkage
    const superAdmin = paymentDetails.adminId
      ? null
      : await prisma.user.findFirst({
          where: { role: 'SUPER_ADMIN' },
        });
    const auditAdminId = paymentDetails.adminId || superAdmin?.id || userId;

    // Execute atomic transaction
    const txOutcome = await prisma.$transaction(async (tx) => {
      // 0. Atomic conditional claim prevents concurrent double-approval and rejects REFUNDED/terminal races
      const claimed = await tx.order.updateMany({
        where: {
          id: existingOrder.id,
          status: { in: allowedSourceStatuses },
        },
        data: {
          status: 'SUCCESSFUL',
          ...(enrolmentSource === 'CASHFREE_ONLINE'
            ? { cashfreePaymentId: paymentDetails.gatewayTxnId }
            : {}),
        },
      });

      if (claimed.count === 0) {
        const latest = await tx.order.findUnique({
          where: { id: existingOrder.id },
          select: { status: true },
        });
        if (latest?.status === 'SUCCESSFUL') {
          return { success: true, isAlreadyFulfilled: true };
        }
        throw new Error(
          `Order ${existingOrder.orderNumber} transitioned to non-fulfillable status '${latest?.status || 'UNKNOWN'}' concurrently.`
        );
      }

      // 0b. Mark Manual UPI Submission approved if applicable
      if (paymentDetails.submissionId) {
        await tx.manualUpiSubmission.update({
          where: { id: paymentDetails.submissionId },
          data: {
            status: 'APPROVED',
            reviewedByAdminId: auditAdminId,
            reviewedAt: new Date(),
          },
        });
      }

      // 1. Record Payment
      await tx.payment.create({
        data: {
          orderId: existingOrder.id,
          gatewayTxnId: paymentDetails.gatewayTxnId,
          method: paymentDetails.method,
          amount: paymentDetails.amount,
          status: 'SUCCESS',
          rawWebhookData: paymentDetails.rawWebhookData,
        },
      });

      // 2. Create or Activate Entitlement
      await tx.entitlement.create({
        data: {
          userId,
          orderId: existingOrder.id,
          productType,
          courseId: existingOrder.courseId,
          batchId: existingOrder.batchId,
          enrolmentSource,
          paymentStatus: 'PAID',
          startsAt: new Date(),
          expiresAt,
          isActive: true,
        },
      });

      // 4. Revalidate & Atomically Consume Coupon if applied
      if (existingOrder.couponCode) {
        const coupon = await tx.coupon.findUnique({
          where: { code: existingOrder.couponCode },
        });

        if (!coupon) {
          throw new FulfillmentValidationError(
            'COUPON_NOT_FOUND',
            `Applied coupon '${existingOrder.couponCode}' no longer exists. Locked order pricing was preserved; reject or resolve manually.`
          );
        }

        const updatedCoupons = await tx.$executeRaw`
          UPDATE "Coupon"
          SET "usedCount" = "usedCount" + 1
          WHERE "id" = ${coupon.id}
            AND "isActive" = true
            AND "validFrom" <= NOW()
            AND "validUntil" >= NOW()
            AND ("maxTotalUses" IS NULL OR "usedCount" < "maxTotalUses")
        `;

        if (updatedCoupons !== 1) {
          throw new FulfillmentValidationError(
            'COUPON_NO_LONGER_VALID',
            `Coupon '${existingOrder.couponCode}' is inactive, expired, or has reached its maximum usage limit. Locked order pricing was preserved; reject or resolve manually.`
          );
        }

        await tx.couponRedemption.create({
          data: {
            couponId: coupon.id,
            userId,
            orderId: existingOrder.id,
          },
        });
      }

      // 5. Lock Student Row, Revalidate Referral Balance & Debit RewardLedger
      if (Number(existingOrder.referralDiscount) > 0) {
        await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;

        const balanceRows = await tx.$queryRaw<{ balance: unknown }[]>`
          SELECT COALESCE(SUM("amount"), 0) AS "balance"
          FROM "RewardLedger"
          WHERE "userId" = ${userId}
        `;
        const availableBalance = Math.max(0, Number(balanceRows[0]?.balance ?? 0));
        const requiredReferral = Number(existingOrder.referralDiscount);

        if (availableBalance < requiredReferral) {
          throw new FulfillmentValidationError(
            'INSUFFICIENT_REFERRAL_BALANCE',
            `Insufficient referral reward balance (available: ₹${availableBalance}, required: ₹${requiredReferral}). Locked order pricing was preserved; reject or resolve manually.`
          );
        }

        await tx.rewardLedger.create({
          data: {
            userId,
            rewardType: 'REFERRAL_REDEMPTION',
            amount: -requiredReferral, // Debit
            referenceId: existingOrder.id,
            notes: `Referral discount applied on order ${existingOrder.orderNumber}`,
          },
        });
      }

      // 6. Referral Program: Reward Referrer if student was referred (PRD §11)
      const studentProfile = existingOrder.user.studentProfile;
      if (studentProfile?.referredById) {
        const REFERRER_REWARD_AMOUNT = 500; // ₹500 reward per PRD §11
        await tx.rewardLedger.create({
          data: {
            userId: studentProfile.referredById,
            rewardType: 'REFERRAL_PURCHASE_REWARD',
            amount: REFERRER_REWARD_AMOUNT,
            referenceId: existingOrder.id,
            notes: `Referral bonus earned from purchase by ${existingOrder.user.name || existingOrder.user.email}`,
          },
        });
      }

      // 7. Allocate database-atomic Provisional Tuition Receipt / Tax Invoice number
      const invoiceNumber = await CommerceService.generateInvoiceNumber(tx);
      const recipientState = studentProfile?.state || 'Uttar Pradesh';

      await tx.invoice.create({
        data: {
          invoiceNumber,
          orderId: existingOrder.id,
          recipientName: existingOrder.user.name || 'Student',
          recipientState,
          sacCode: TAX_CONFIG.defaultSacCode,
          taxableValue: existingOrder.taxableAmount,
          cgstRate: 0.0,
          cgstAmount: 0.0,
          sgstRate: 0.0,
          sgstAmount: 0.0,
          igstRate: 0.0,
          igstAmount: 0.0,
          totalAmount: existingOrder.finalAmount,
          pdfKey: `invoices/${invoiceNumber.replace(/\//g, '_')}.pdf`,
        },
      });

      // 8. Immutable Administrative Audit Event
      await tx.auditEvent.create({
        data: {
          adminId: auditAdminId,
          action: enrolmentSource === 'MANUAL_UPI' ? 'MANUAL_UPI_PAYMENT_VERIFIED' : 'COMMERCE_PURCHASE_SUCCESS',
          entityType: 'Order',
          entityId: existingOrder.id,
          oldValues: { status: existingOrder.status },
          newValues: {
            status: 'SUCCESSFUL',
            orderNumber: existingOrder.orderNumber,
            productType,
            finalAmount: Number(existingOrder.finalAmount),
            gatewayTxnId: paymentDetails.gatewayTxnId,
            method: paymentDetails.method,
            enrolmentSource,
          },
        },
      });

      // 9. In-app Student Notification
      const productTitle = course?.title || batch?.name || 'Academic Program';
      await tx.notification.create({
        data: {
          userId,
          title: 'Order Confirmed & Course Access Activated!',
          message: `Your enrollment in "${productTitle}" is active. Your receipt is available under My Orders.`,
          isRead: false,
        },
      });

      return { success: true, isAlreadyFulfilled: false };
    });

    return txOutcome;
  }
}
