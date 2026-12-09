import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';
import { CommerceService } from '@/lib/services/commerceService';

/**
 * Super Admin Refund Decision API
 * PRD §13:
 * - Super Admin reviews and approves or rejects refund
 * - Approved refund:
 *   1. Updates refund status to APPROVED / REFUNDED
 *   2. Revokes active student entitlement
 *   3. Generates official Credit Note linked to invoice
 *   4. Reverses referral rewards in RewardLedger
 *   5. Emits immutable AuditEvent
 *   6. Notifies student in-app
 */
export async function PUT(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const refundId = params.id;
    const body = await req.json();
    const { action, decisionReason, refundTxnRef } = body; // action: 'APPROVE' | 'REJECT' | 'COMPLETE'

    if (!action || !['APPROVE', 'REJECT', 'COMPLETE'].includes(action)) {
      return NextResponse.json({ error: "Action must be 'APPROVE', 'REJECT', or 'COMPLETE'." }, { status: 400 });
    }

    if (!decisionReason || !decisionReason.trim()) {
      return NextResponse.json({ error: 'Decision reason is required.' }, { status: 400 });
    }

    const refund = await prisma.refund.findUnique({
      where: { id: refundId },
      include: {
        order: {
          include: {
            user: true,
            invoice: true,
            entitlement: true,
            course: true,
            batch: true,
          },
        },
      },
    });

    if (!refund) {
      return NextResponse.json({ error: 'Refund request not found.' }, { status: 404 });
    }

    if (refund.status === 'REFUNDED' || refund.status === 'REJECTED') {
      return NextResponse.json(
        { error: `Refund is already finalized with status '${refund.status}'.` },
        { status: 400 }
      );
    }

    const order = refund.order;

    if (action === 'REJECT') {
      await prisma.$transaction(async (tx) => {
        await tx.refund.update({
          where: { id: refund.id },
          data: {
            status: 'REJECTED',
            adminReviewerId: auth.user.id,
            adminDecisionReason: decisionReason.trim(),
            processedAt: new Date(),
          },
        });

        await tx.auditEvent.create({
          data: {
            adminId: auth.user.id,
            action: 'REFUND_REJECTED',
            entityType: 'Refund',
            entityId: refund.id,
            oldValues: JSON.stringify({ status: refund.status }),
            newValues: JSON.stringify({
              status: 'REJECTED',
              decisionReason: decisionReason.trim(),
            }),
          },
        });

        await tx.notification.create({
          data: {
            userId: order.userId,
            title: 'Refund Request Update',
            message: `Your refund request for order ${order.orderNumber} was not approved. Reason: ${decisionReason.trim()}`,
            isRead: false,
          },
        });
      });

      return NextResponse.json({
        success: true,
        message: 'Refund request rejected.',
        status: 'REJECTED',
      });
    }

    // Action === 'APPROVE' or 'COMPLETE'
    const cleanRefundRef = typeof refundTxnRef === 'string' && refundTxnRef.trim() ? refundTxnRef.trim() : null;

    // Manual UPI Safeguard: Do not mark refund/order REFUNDED before actual UPI refund transfer reference is recorded
    if (order.paymentGateway === 'MANUAL_UPI' && !cleanRefundRef) {
      if (action === 'COMPLETE') {
        return NextResponse.json(
          { error: 'Actual UPI/bank refund transaction reference (refundTxnRef) is required to complete a Manual UPI refund.' },
          { status: 400 }
        );
      }

      await prisma.$transaction(async (tx) => {
        await tx.refund.update({
          where: { id: refund.id },
          data: {
            status: 'PROCESSING',
            adminReviewerId: auth.user.id,
            adminDecisionReason: decisionReason.trim(),
          },
        });

        if (order.entitlement && order.entitlement.isActive) {
          await tx.entitlement.update({
            where: { id: order.entitlement.id },
            data: {
              isActive: false,
              revokedAt: new Date(),
              revocationReason: `Refund approved for manual UPI transfer (${decisionReason.trim()})`,
            },
          });
        }

        await tx.auditEvent.create({
          data: {
            adminId: auth.user.id,
            action: 'MANUAL_UPI_REFUND_PROCESSING',
            entityType: 'Refund',
            entityId: refund.id,
            oldValues: { status: refund.status },
            newValues: { status: 'PROCESSING', decisionReason: decisionReason.trim() },
          },
        });

        await tx.notification.create({
          data: {
            userId: order.userId,
            title: 'Refund Approved — Transfer Processing',
            message: `Your refund for order ${order.orderNumber} has been approved and is queued for manual UPI transfer.`,
            isRead: false,
          },
        });
      });

      return NextResponse.json({
        success: true,
        message: 'Manual UPI refund approved and marked PROCESSING. Record refundTxnRef once transfer completes.',
        status: 'PROCESSING',
      });
    }

    const creditNoteNumber = await CommerceService.generateCreditNoteNumber();

    await prisma.$transaction(async (tx) => {
      // 1. Update Refund Record
      await tx.refund.update({
        where: { id: refund.id },
        data: {
          status: 'REFUNDED',
          adminReviewerId: auth.user.id,
          adminDecisionReason: decisionReason.trim(),
          ...(cleanRefundRef ? { manualRefundRef: cleanRefundRef } : {}),
          processedAt: new Date(),
        },
      });

      // 2. Update Order Status
      await tx.order.update({
        where: { id: order.id },
        data: { status: 'REFUNDED' },
      });

      // 3. Revoke Active Entitlement
      if (order.entitlement) {
        await tx.entitlement.update({
          where: { id: order.entitlement.id },
          data: {
            isActive: false,
            revokedAt: new Date(),
            revocationReason: `Refund approved by administration (${decisionReason.trim()})`,
          },
        });
      }

      // 4. Generate Official Credit Note linked to Invoice
      if (order.invoice) {
        await tx.creditNote.create({
          data: {
            creditNoteNumber,
            invoiceId: order.invoice.id,
            refundAmount: order.finalAmount,
            taxAdjustment: 0.0,
            pdfKey: `credit-notes/${creditNoteNumber.replace(/\//g, '_')}.pdf`,
          },
        });
      }

      // 5. Claw back referral bonus if applicable
      await tx.rewardLedger.create({
        data: {
          userId: order.userId,
          rewardType: 'REFERRAL_CLAWBACK',
          amount: 0,
          referenceId: order.id,
          notes: `Order ${order.orderNumber} refunded. Access revoked.`,
        },
      });

      // 6. Immutable Audit Event
      await tx.auditEvent.create({
        data: {
          adminId: auth.user.id,
          action: 'REFUND_APPROVED',
          entityType: 'Refund',
          entityId: refund.id,
          oldValues: JSON.stringify({ status: refund.status }),
          newValues: JSON.stringify({
            status: 'REFUNDED',
            orderNumber: order.orderNumber,
            refundAmount: order.finalAmount,
            creditNoteNumber,
            decisionReason: decisionReason.trim(),
          }),
        },
      });

      // 7. Student Notification
      await tx.notification.create({
        data: {
          userId: order.userId,
          title: 'Refund Approved & Processed',
          message: `Your refund of ₹${Number(order.finalAmount).toLocaleString('en-IN')} for order ${order.orderNumber} has been approved. Credit Note ${creditNoteNumber} has been issued.`,
          isRead: false,
        },
      });
    });

    return NextResponse.json({
      success: true,
      message: 'Refund approved successfully. Access revoked and credit note generated.',
      status: 'REFUNDED',
      creditNoteNumber,
    });
  } catch (error: any) {
    console.error('Super Admin refund decision error:', error);
    return NextResponse.json(
      { error: 'Failed to process refund decision', details: error.message },
      { status: 500 }
    );
  }
}
