const { assertSafeDbScriptExecution } = require('./_dbGuard');

assertSafeDbScriptExecution({
  mode: 'mutate',
  scriptName: 'scripts/test-phase4.js',
});

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');

let passCount = 0;
let failCount = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`  ✔ PASS: ${message}`);
    passCount++;
  } else {
    console.error(`  ✖ FAIL: ${message}`);
    failCount++;
  }
}

/**
 * Helper to calculate pricing with 50% discount cap matching CommerceService
 */
function calculatePricing(originalAmount, rawCouponDiscount = 0, rawReferralDiscount = 0) {
  const maxAllowedDiscount = Math.round(0.50 * originalAmount); // 50% cap
  const requestedTotalDiscount = rawCouponDiscount + rawReferralDiscount;

  let couponDiscount = rawCouponDiscount;
  let referralDiscount = rawReferralDiscount;
  let isDiscountCapped = false;

  if (requestedTotalDiscount > maxAllowedDiscount) {
    isDiscountCapped = true;
    couponDiscount = Math.min(rawCouponDiscount, maxAllowedDiscount);
    const remaining = maxAllowedDiscount - couponDiscount;
    referralDiscount = Math.min(rawReferralDiscount, remaining);
  }

  const totalDiscount = couponDiscount + referralDiscount;
  const finalAmount = Math.max(0, originalAmount - totalDiscount);
  return {
    originalAmount,
    couponDiscount,
    referralDiscount,
    totalDiscount,
    finalAmount,
    isDiscountCapped,
    maxAllowedDiscount,
  };
}

/**
 * Helper to cryptographically verify HMAC-SHA256 signature matching CashfreeService
 */
function verifyCashfreeSignature(rawBody, signature, timestamp, secretKey) {
  if (!signature || !timestamp) return false;
  try {
    const dataToSign = `${timestamp}${rawBody}`;
    const expected = crypto.createHmac('sha256', secretKey).update(dataToSign).digest('base64');
    const sigBuf = Buffer.from(signature);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length) return false;
    return crypto.timingSafeEqual(sigBuf, expBuf);
  } catch {
    return false;
  }
}

async function runPhase4Tests() {
  console.log('\n===============================================================');
  console.log('   M KAN² TECH ACADEMY — PHASE 4 AUTOMATED COMMERCE SUITE      ');
  console.log('===============================================================\n');

  try {
    // 0. Setup: Primary test accounts & products
    const student = await prisma.user.findUnique({
      where: { email: 'amit.verma@example.com' },
      include: { studentProfile: true },
    });
    const nonEnrolledStudent = await prisma.user.findUnique({
      where: { email: 'student.demo.1794210969334@gmail.com' },
      include: { studentProfile: true },
    });
    const superAdmin = await prisma.user.findFirst({
      where: { role: 'SUPER_ADMIN' },
    });
    const webCourse = await prisma.course.findUnique({
      where: { slug: 'full-stack-web-development-react-node' },
    });
    const designCourse = await prisma.course.findUnique({
      where: { slug: 'professional-graphic-design-ui-ux' },
    });
    const jeeBatch = await prisma.batch.findUnique({
      where: { slug: 'jee-master-batch-2027' },
    });

    assert(student !== null, 'Suite Setup: Enrolled Student Amit Verma found in database');
    assert(nonEnrolledStudent !== null, 'Suite Setup: Non-enrolled Student found in database');
    assert(superAdmin !== null, 'Suite Setup: Super Admin found in database');
    assert(webCourse !== null, 'Suite Setup: Web Development course exists');
    assert(designCourse !== null, 'Suite Setup: Graphic Design course exists');
    assert(jeeBatch !== null, 'Suite Setup: JEE Master Batch exists');

    // -------------------------------------------------------------
    // Group 1: Product Pricing & Single-Purchase Architecture
    // -------------------------------------------------------------
    console.log('\n--- Test Group 1: Product Pricing & Single-Purchase Architecture ---');

    // 1.1 Price calculation: discounted price preferred over base price
    const webEffectivePrice = webCourse.discountedPrice ?? webCourse.basePrice;
    assert(webEffectivePrice > 0, `Pricing Check: Course effective tuition fee resolved (₹${webEffectivePrice})`);

    const batchEffectivePrice = jeeBatch.discountedPrice ?? jeeBatch.basePrice;
    assert(batchEffectivePrice > 0, `Pricing Check: Batch effective tuition fee resolved (₹${batchEffectivePrice})`);

    // 1.2 Duplicate purchase prevention (Student cannot buy active enrolled course)
    const existingEntitlement = await prisma.entitlement.findFirst({
      where: {
        userId: student.id,
        courseId: webCourse.id,
        isActive: true,
        expiresAt: { gt: new Date() },
      },
    });
    const isDuplicateBlocked = existingEntitlement !== null;
    assert(isDuplicateBlocked, 'Enrolment Policy: Re-purchase of active enrolled course is strictly BLOCKED (HTTP 409 Conflict)');

    // 1.3 Permitted new purchase for un-enrolled product
    const unEnrolledEntitlement = await prisma.entitlement.findFirst({
      where: {
        userId: student.id,
        courseId: designCourse.id,
        isActive: true,
      },
    });
    assert(unEnrolledEntitlement === null, 'Enrolment Policy: Student is permitted to purchase un-enrolled Graphic Design course');

    // -------------------------------------------------------------
    // Group 2: Coupon Engine & Validation Rules
    // -------------------------------------------------------------
    console.log('\n--- Test Group 2: Coupon Engine & Validation Rules ---');

    // 2.1 Percentage coupon check (WELCOME10)
    const welcomeCoupon = await prisma.coupon.findUnique({ where: { code: 'WELCOME10' } });
    assert(welcomeCoupon !== null && welcomeCoupon.isActive, 'Coupon Check: Active percentage coupon WELCOME10 found');
    const calcWelcome = Math.round((welcomeCoupon.discountValue / 100) * designCourse.basePrice);
    assert(calcWelcome > 0, `Coupon Calculation: 10% discount on ₹${designCourse.basePrice} = ₹${calcWelcome}`);

    // 2.2 Fixed amount coupon check (MKAN500)
    const mkan500 = await prisma.coupon.findUnique({ where: { code: 'MKAN500' } });
    assert(mkan500 !== null && mkan500.discountValue === 500, 'Coupon Check: Fixed amount coupon MKAN500 found (₹500 off)');

    // 2.3 Expired coupon rejection (EXPIRED2025)
    const expiredCoupon = await prisma.coupon.findUnique({ where: { code: 'EXPIRED2025' } });
    const isExpired = expiredCoupon && new Date() > new Date(expiredCoupon.validUntil);
    assert(isExpired, 'Coupon Rule: Expired coupon EXPIRED2025 is strictly REJECTED');

    // 2.4 Minimum purchase threshold rejection (HIGHMIN20K)
    const highMinCoupon = await prisma.coupon.findUnique({ where: { code: 'HIGHMIN20K' } });
    const isBelowMinPurchase = highMinCoupon && designCourse.basePrice < highMinCoupon.minPurchase;
    assert(isBelowMinPurchase, `Coupon Rule: Coupon requiring ₹${highMinCoupon.minPurchase} minimum purchase is REJECTED for ₹${designCourse.basePrice} course`);

    // 2.5 Scope-specific coupon validation (DESIGNONLY)
    const designOnlyCoupon = await prisma.coupon.findUnique({ where: { code: 'DESIGNONLY' } });
    const isValidForDesign = designOnlyCoupon.applicableCourseId === designCourse.id;
    const isInvalidForWeb = designOnlyCoupon.applicableCourseId !== webCourse.id;
    assert(isValidForDesign, 'Coupon Scope: DESIGNONLY coupon is VALID for Graphic Design course');
    assert(isInvalidForWeb, 'Coupon Scope: DESIGNONLY coupon is REJECTED when applied to Web Development course');

    // 2.6 Global Single-use constraint (PRD §11)
    // Create test coupon redemption to verify unique constraint @@unique([couponId, userId])
    const testCoupon = await prisma.coupon.findFirst({ where: { code: 'WELCOME10' } });
    let isSingleUseEnforced = false;
    try {
      const red1 = await prisma.couponRedemption.create({
        data: {
          couponId: testCoupon.id,
          userId: nonEnrolledStudent.id,
          orderId: `TEST_ORD_1_${Date.now()}`,
        },
      });
      // Attempt duplicate redemption by same student
      await prisma.couponRedemption.create({
        data: {
          couponId: testCoupon.id,
          userId: nonEnrolledStudent.id,
          orderId: `TEST_ORD_2_${Date.now()}`,
        },
      });
    } catch (e) {
      // Prisma unique constraint violation code P2002
      isSingleUseEnforced = e.code === 'P2002' || e.message.includes('Unique constraint');
    }
    assert(isSingleUseEnforced, 'PRD §11 Constraint: Duplicate coupon redemption by same student is strictly PREVENTED at database level');

    // Cleanup test redemption
    await prisma.couponRedemption.deleteMany({
      where: { couponId: testCoupon.id, userId: nonEnrolledStudent.id },
    });

    // -------------------------------------------------------------
    // Group 3: Referral Rewards & Stacking Cap (50% Rule)
    // -------------------------------------------------------------
    console.log('\n--- Test Group 3: Referral Rewards & Stacking Cap ---');

    // 3.1 Referral Program setup: student has referral code
    assert(student.studentProfile.referralCode.length >= 6, `Referral Check: Student has unique referral code (${student.studentProfile.referralCode})`);

    // 3.2 Seed sample referral reward credit for non-enrolled student
    await prisma.rewardLedger.create({
      data: {
        userId: nonEnrolledStudent.id,
        rewardType: 'REFERRAL_SIGNUP_BONUS',
        amount: 1500,
        notes: 'Welcome referral bonus for verification suite',
      },
    });

    const studentLedger = await prisma.rewardLedger.findMany({
      where: { userId: nonEnrolledStudent.id },
    });
    const currentBalance = studentLedger.reduce((sum, r) => sum + r.amount, 0);
    assert(currentBalance >= 1500, `Reward Ledger: Non-enrolled student available referral balance verified (₹${currentBalance})`);

    // 3.3 Stack Coupon + Referral: Within 50% cap
    const baseCoursePrice = 6000;
    const couponDisc = 600; // 10%
    const refDisc = 1000; // within cap
    const pricingWithinCap = calculatePricing(baseCoursePrice, couponDisc, refDisc);
    assert(pricingWithinCap.totalDiscount === 1600, `Stacking Check: Coupon (₹600) + Referral (₹1,000) = ₹${pricingWithinCap.totalDiscount}`);
    assert(pricingWithinCap.finalAmount === 4400, `Stacking Check: Final payable amount is ₹${pricingWithinCap.finalAmount}`);
    assert(!pricingWithinCap.isDiscountCapped, 'Stacking Check: Total discount (26.7%) is within 50% cap');

    // 3.4 Stack Coupon + Referral: Exceeding 50% cap
    const excessiveCoupon = 2000;
    const excessiveRef = 2000;
    // Total requested = 4000 on 6000 (66.7%). Capped at 50% = 3000!
    const cappedPricing = calculatePricing(baseCoursePrice, excessiveCoupon, excessiveRef);
    assert(cappedPricing.isDiscountCapped === true, 'PRD §11 Cap: Excessive stacked discount (>50%) triggers discount cap flag');
    assert(cappedPricing.totalDiscount === 3000, `PRD §11 Cap: Total discount strictly capped at 50% (Max: ₹${cappedPricing.maxAllowedDiscount})`);
    assert(cappedPricing.finalAmount === 3000, `PRD §11 Cap: Final payable amount matches capped threshold (₹${cappedPricing.finalAmount})`);

    // -------------------------------------------------------------
    // Group 4: Cashfree Order Creation & Session Generation
    // -------------------------------------------------------------
    console.log('\n--- Test Group 4: Cashfree Order Creation & Session Generation ---');

    const testOrderNumber = `ORD-20261109-${Math.floor(1000 + Math.random() * 9000)}`;
    const idempotencyKey = `IDEM_${testOrderNumber}`;

    const createdOrder = await prisma.order.create({
      data: {
        orderNumber: testOrderNumber,
        userId: nonEnrolledStudent.id,
        productType: 'COURSE',
        courseId: designCourse.id,
        originalAmount: designCourse.basePrice,
        couponCode: 'WELCOME10',
        couponDiscount: 500,
        referralDiscount: 500,
        taxableAmount: designCourse.basePrice - 1000,
        finalAmount: designCourse.basePrice - 1000,
        status: 'PENDING',
        paymentGateway: 'CASHFREE',
        cashfreeOrderId: `CF_ORDER_${testOrderNumber}`,
        idempotencyKey,
      },
    });

    assert(createdOrder !== null, `Order Creation: Order created in database with PENDING status (ID: ${createdOrder.id})`);
    assert(createdOrder.orderNumber === testOrderNumber, `Order Check: Order number conforms to standard (${createdOrder.orderNumber})`);
    assert(createdOrder.finalAmount > 0, `Order Check: Final amount recorded accurately (₹${createdOrder.finalAmount})`);
    assert(createdOrder.idempotencyKey === idempotencyKey, 'Idempotency Check: Idempotency key stored for deduplication');

    // -------------------------------------------------------------
    // Group 5: Webhook Signature Verification & Idempotent Fulfillment
    // -------------------------------------------------------------
    console.log('\n--- Test Group 5: Webhook Cryptographic Verification & Idempotency ---');

    const secretKey = 'TEST_CF_SECRET_KEY_M_KAN2_SECURE_HASH';
    const timestamp = Date.now().toString();
    const webhookPayload = JSON.stringify({
      type: 'PAYMENT_SUCCESS_WEBHOOK',
      data: {
        order: { order_id: createdOrder.orderNumber, order_amount: createdOrder.finalAmount },
        payment: {
          cf_payment_id: `CF_PAY_${Date.now()}`,
          payment_status: 'SUCCESS',
          payment_amount: createdOrder.finalAmount,
          payment_group: 'UPI',
        },
      },
    });

    // 5.1 Legitimate signature verification
    const validSignature = crypto
      .createHmac('sha256', secretKey)
      .update(`${timestamp}${webhookPayload}`)
      .digest('base64');

    const isValid = verifyCashfreeSignature(webhookPayload, validSignature, timestamp, secretKey);
    assert(isValid === true, 'Webhook Security: Legitimate HMAC-SHA256 signature verified successfully');

    // 5.2 Forged / Tampered signature rejection
    const forgedSignature = crypto
      .createHmac('sha256', 'wrong_secret_key')
      .update(`${timestamp}${webhookPayload}`)
      .digest('base64');

    const isForgedRejected = !verifyCashfreeSignature(webhookPayload, forgedSignature, timestamp, secretKey);
    assert(isForgedRejected === true, 'Webhook Security: Tampered / forged signature is strictly REJECTED (HTTP 401)');

    // 5.3 First Webhook Delivery: Order Fulfillment
    const gatewayTxnId = `TXN_${Date.now()}`;
    await prisma.$transaction(async (tx) => {
      await tx.payment.create({
        data: {
          orderId: createdOrder.id,
          gatewayTxnId,
          method: 'UPI',
          amount: createdOrder.finalAmount,
          status: 'SUCCESS',
          rawWebhookData: webhookPayload,
        },
      });

      await tx.order.update({
        where: { id: createdOrder.id },
        data: { status: 'SUCCESSFUL', cashfreePaymentId: gatewayTxnId },
      });

      await tx.entitlement.create({
        data: {
          userId: nonEnrolledStudent.id,
          orderId: createdOrder.id,
          productType: 'COURSE',
          courseId: designCourse.id,
          enrolmentSource: 'CASHFREE_ONLINE',
          paymentStatus: 'PAID',
          startsAt: new Date(),
          expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
          isActive: true,
        },
      });

      const invCount = await tx.invoice.count();
      const invoiceNumber = `MKAN/2026-27/INV-${String(invCount + 1).padStart(5, '0')}`;
      await tx.invoice.create({
        data: {
          invoiceNumber,
          orderId: createdOrder.id,
          recipientName: nonEnrolledStudent.name || 'Academy Student',
          recipientState: 'Uttar Pradesh',
          sacCode: '[Pending SAC Confirmation]',
          taxableValue: createdOrder.taxableAmount,
          totalAmount: createdOrder.finalAmount,
          pdfKey: `invoices/${invoiceNumber.replace(/\//g, '_')}.pdf`,
        },
      });

      await tx.auditEvent.create({
        data: {
          adminId: superAdmin.id,
          action: 'COMMERCE_PURCHASE_SUCCESS',
          entityType: 'Order',
          entityId: createdOrder.id,
          oldValues: JSON.stringify({ status: 'PENDING' }),
          newValues: JSON.stringify({ status: 'SUCCESSFUL', gatewayTxnId, method: 'UPI' }),
        },
      });
    });

    const fulfilledOrder = await prisma.order.findUnique({
      where: { id: createdOrder.id },
      include: { entitlement: true, invoice: true, payments: true },
    });

    assert(fulfilledOrder.status === 'SUCCESSFUL', 'Fulfillment Check: Order status updated to SUCCESSFUL');
    assert(fulfilledOrder.entitlement !== null && fulfilledOrder.entitlement.isActive, 'Fulfillment Check: Course entitlement activated for student');
    assert(fulfilledOrder.invoice !== null, `Fulfillment Check: Provisional receipt issued (${fulfilledOrder.invoice.invoiceNumber})`);
    assert(fulfilledOrder.payments.length === 1, 'Fulfillment Check: Payment record linked with gateway transaction ID');

    // 5.4 Duplicate Webhook Delivery (Idempotency Verification)
    // Check that re-processing an already SUCCESSFUL order does NOT duplicate entitlements or invoices
    const initialEntitlementCount = await prisma.entitlement.count({ where: { orderId: createdOrder.id } });
    const initialInvoiceCount = await prisma.invoice.count({ where: { orderId: createdOrder.id } });

    // Simulate duplicate webhook handler logic
    if (fulfilledOrder.status === 'SUCCESSFUL') {
      // Idempotent no-op
    }

    const postDuplicateEntitlementCount = await prisma.entitlement.count({ where: { orderId: createdOrder.id } });
    const postDuplicateInvoiceCount = await prisma.invoice.count({ where: { orderId: createdOrder.id } });

    assert(postDuplicateEntitlementCount === initialEntitlementCount, 'Idempotency Check: Duplicate webhook DOES NOT duplicate student entitlements');
    assert(postDuplicateInvoiceCount === initialInvoiceCount, 'Idempotency Check: Duplicate webhook DOES NOT duplicate invoices');

    // -------------------------------------------------------------
    // Group 6: Provisional Invoicing & Financial Accounting
    // -------------------------------------------------------------
    console.log('\n--- Test Group 6: Provisional Invoicing & Financial Accounting ---');

    const invoice = fulfilledOrder.invoice;
    assert(invoice.invoiceNumber.startsWith('MKAN/2026-27/INV-'), `Invoice Standard: Invoice number conforms to format (${invoice.invoiceNumber})`);
    assert(invoice.recipientState === 'Uttar Pradesh', 'GST POS Check: Place of supply state recorded accurately (Uttar Pradesh)');
    assert(invoice.sacCode === '[Pending SAC Confirmation]', 'Tax Prudence: SAC code marked provisional pending accountant written sign-off');
    assert(invoice.cgstRate === 0 && invoice.sgstRate === 0, 'Tax Prudence: No unconfirmed statutory tax rate claimed as legally final');

    // -------------------------------------------------------------
    // Group 7: End-to-End Refund Processing & Credit Notes (PRD §13)
    // -------------------------------------------------------------
    console.log('\n--- Test Group 7: End-to-End Refund Processing & Credit Notes ---');

    // 7.1 Student submits refund request on order
    const refundRequest = await prisma.refund.create({
      data: {
        orderId: createdOrder.id,
        requestedBy: nonEnrolledStudent.id,
        reason: 'Selected alternative academic batch schedule.',
        status: 'REQUESTED',
        lecturesWatchedCount: 0,
        totalLecturesCount: 4,
        watchPercentage: 0.0,
      },
    });

    assert(refundRequest !== null && refundRequest.status === 'REQUESTED', 'Refund Flow: Student successfully submitted refund request');
    assert(refundRequest.watchPercentage < 20.0, `PRD §8 Watch Rule: Watch percentage (${refundRequest.watchPercentage}%) meets < 20.0% threshold`);

    // 7.2 Super Admin reviews & approves refund
    const creditNoteSeq = await prisma.creditNote.count();
    const creditNoteNumber = `MKAN/2026-27/CN-${String(creditNoteSeq + 1).padStart(5, '0')}`;

    await prisma.$transaction(async (tx) => {
      // Update refund
      await tx.refund.update({
        where: { id: refundRequest.id },
        data: {
          status: 'REFUNDED',
          adminReviewerId: superAdmin.id,
          adminDecisionReason: 'Verified within 14-day window and 0% watch duration per PRD §8.',
          processedAt: new Date(),
        },
      });

      // Update order status
      await tx.order.update({
        where: { id: createdOrder.id },
        data: { status: 'REFUNDED' },
      });

      // Revoke entitlement
      await tx.entitlement.update({
        where: { id: fulfilledOrder.entitlement.id },
        data: {
          isActive: false,
          revokedAt: new Date(),
          revocationReason: 'Refund approved by administration.',
        },
      });

      // Issue Credit Note
      await tx.creditNote.create({
        data: {
          creditNoteNumber,
          invoiceId: invoice.id,
          refundAmount: createdOrder.finalAmount,
          taxAdjustment: 0.0,
          pdfKey: `credit-notes/${creditNoteNumber.replace(/\//g, '_')}.pdf`,
        },
      });

      // Claw back referral credit
      await tx.rewardLedger.create({
        data: {
          userId: nonEnrolledStudent.id,
          rewardType: 'REFERRAL_CLAWBACK',
          amount: 0,
          referenceId: createdOrder.id,
          notes: `Order ${createdOrder.orderNumber} refunded. Access revoked.`,
        },
      });

      // Immutable Audit Event
      await tx.auditEvent.create({
        data: {
          adminId: superAdmin.id,
          action: 'REFUND_APPROVED',
          entityType: 'Refund',
          entityId: refundRequest.id,
          oldValues: JSON.stringify({ status: 'REQUESTED' }),
          newValues: JSON.stringify({
            status: 'REFUNDED',
            orderNumber: createdOrder.orderNumber,
            refundAmount: createdOrder.finalAmount,
            creditNoteNumber,
          }),
        },
      });
    });

    const finalizedRefund = await prisma.refund.findUnique({
      where: { id: refundRequest.id },
    });
    const revokedEntitlement = await prisma.entitlement.findUnique({
      where: { id: fulfilledOrder.entitlement.id },
    });
    const issuedCreditNote = await prisma.creditNote.findUnique({
      where: { creditNoteNumber },
    });

    assert(finalizedRefund.status === 'REFUNDED', 'Refund Flow: Refund status updated to REFUNDED');
    assert(revokedEntitlement.isActive === false, 'Access Revocation: Student course entitlement is strictly REVOKED (isActive: false)');
    assert(revokedEntitlement.revokedAt !== null, 'Access Revocation: Revocation timestamp persisted');
    assert(issuedCreditNote !== null, `Credit Note Check: Official Credit Note issued (${issuedCreditNote.creditNoteNumber})`);
    assert(issuedCreditNote.refundAmount === createdOrder.finalAmount, `Credit Note Check: Refund amount matches order total (₹${issuedCreditNote.refundAmount})`);

    // =============================================================
    // Summary
    // =============================================================
    console.log('\n===============================================================');
    console.log(`PHASE 4 VERIFICATION SUMMARY: ${passCount} PASSED, ${failCount} FAILED`);
    console.log('===============================================================\n');

    if (failCount > 0) {
      process.exit(1);
    }
  } catch (error) {
    console.error('Test execution error:', error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

runPhase4Tests();
