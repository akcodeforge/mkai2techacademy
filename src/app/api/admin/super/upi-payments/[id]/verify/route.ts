import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';
import { CommerceService, FulfillmentValidationError } from '@/lib/services/commerceService';

/**
 * POST: Super Admin verifies (APPROVE / REJECT) a Manual UPI payment submission.
 * - APPROVE triggers atomic fulfillment (Payment + Order + Entitlement + Invoice + Coupon + Audit + Notification)
 * - REJECT marks order FAILED with rejectionReason so student can resubmit a new UTR on the same order
 */
export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const orderId = params.id;
    const body = await req.json();
    const { action, submissionId, rejectionReason } = body;

    if (!action || !['APPROVE', 'REJECT'].includes(action)) {
      return NextResponse.json({ error: "Action must be 'APPROVE' or 'REJECT'." }, { status: 400 });
    }

    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: {
        course: { select: { title: true } },
        batch: { select: { name: true } },
        upiSubmissions: {
          orderBy: { submittedAt: 'desc' },
        },
      },
    });

    if (!order) {
      return NextResponse.json({ error: 'Order not found.' }, { status: 404 });
    }

    if (order.paymentGateway !== 'MANUAL_UPI') {
      return NextResponse.json({ error: 'Order is not a Manual UPI order.' }, { status: 400 });
    }

    if (order.status === 'SUCCESSFUL') {
      return NextResponse.json({
        success: true,
        isAlreadyFulfilled: true,
        status: 'SUCCESSFUL',
        message: 'Order has already been verified and fulfilled.',
      });
    }

    if (order.status !== 'VERIFICATION_PENDING') {
      return NextResponse.json(
        { error: `Order cannot be verified from status '${order.status}'.` },
        { status: 400 }
      );
    }

    const targetSubmission = submissionId
      ? order.upiSubmissions.find((s) => s.id === submissionId)
      : order.upiSubmissions.find((s) => s.status === 'PENDING_VERIFICATION');

    if (!targetSubmission || targetSubmission.status !== 'PENDING_VERIFICATION') {
      return NextResponse.json(
        { error: 'No pending UPI submission found for this order.' },
        { status: 400 }
      );
    }

    if (action === 'APPROVE') {
      const result = await CommerceService.fulfillOrder(order.id, {
        gatewayTxnId: targetSubmission.utrNumber,
        method: 'MANUAL_UPI',
        amount: Number(order.finalAmount),
        enrolmentSource: 'MANUAL_UPI',
        adminId: auth.user.id,
        submissionId: targetSubmission.id,
      });

      const updated = await prisma.order.findUnique({
        where: { id: order.id },
        include: { invoice: true, entitlement: true },
      });

      return NextResponse.json({
        success: true,
        isAlreadyFulfilled: result.isAlreadyFulfilled,
        status: 'SUCCESSFUL',
        invoiceNumber: updated?.invoice?.invoiceNumber || null,
        entitlementId: updated?.entitlement?.id || null,
      });
    }

    // action === 'REJECT'
    const cleanReason = typeof rejectionReason === 'string' ? rejectionReason.trim() : '';
    if (!cleanReason) {
      return NextResponse.json(
        { error: 'A clear rejection reason is required so the student can correct and resubmit.' },
        { status: 400 }
      );
    }

    await prisma.$transaction(async (tx) => {
      const claimed = await tx.order.updateMany({
        where: { id: order.id, status: 'VERIFICATION_PENDING' },
        data: { status: 'FAILED' },
      });

      if (claimed.count === 0) {
        throw new Error('ORDER_STATE_CONFLICT');
      }

      await tx.manualUpiSubmission.update({
        where: { id: targetSubmission.id },
        data: {
          status: 'REJECTED',
          rejectionReason: cleanReason,
          reviewedByAdminId: auth.user.id,
          reviewedAt: new Date(),
        },
      });

      await tx.auditEvent.create({
        data: {
          adminId: auth.user.id,
          action: 'MANUAL_UPI_PAYMENT_REJECTED',
          entityType: 'Order',
          entityId: order.id,
          oldValues: { status: 'VERIFICATION_PENDING', utrNumber: targetSubmission.utrNumber },
          newValues: { status: 'FAILED', rejectionReason: cleanReason },
        },
      });

      const productTitle = order.course?.title || order.batch?.name || 'Academic Program';
      await tx.notification.create({
        data: {
          userId: order.userId,
          title: 'UPI Payment Verification Rejected',
          message: `Your UPI reference (${targetSubmission.utrNumber}) for "${productTitle}" (${order.orderNumber}) could not be verified. Reason: ${cleanReason}. You may resubmit a valid UTR under My Orders.`,
          isRead: false,
        },
      });
    });

    return NextResponse.json({
      success: true,
      status: 'FAILED',
      message: 'Payment submission rejected. Student has been notified and can resubmit.',
    });
  } catch (error: any) {
    if (error instanceof FulfillmentValidationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: 409 }
      );
    }
    if (error?.code === 'P2002') {
      return NextResponse.json(
        { error: 'Duplicate coupon redemption or payment reference detected.', code: 'DUPLICATE_CONFLICT' },
        { status: 409 }
      );
    }
    if (error?.message === 'ORDER_STATE_CONFLICT') {
      return NextResponse.json(
        { error: 'Order state changed concurrently. Please refresh the queue.' },
        { status: 409 }
      );
    }
    console.error('Verify UPI payment error:', error);
    return NextResponse.json(
      { error: 'Failed to verify UPI payment.' },
      { status: 500 }
    );
  }
}
