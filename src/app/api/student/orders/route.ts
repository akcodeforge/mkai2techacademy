import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';
import { EntitlementService } from '@/lib/services/entitlementService';

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.STUDENT]);
  if (auth instanceof NextResponse) return auth;

  try {
    const userId = auth.user.id;

    const orders = await prisma.order.findMany({
      where: { userId },
      include: {
        course: { select: { id: true, title: true, slug: true } },
        batch: { select: { id: true, name: true, slug: true } },
        invoice: {
          include: {
            creditNotes: true,
          },
        },
        refund: true,
        upiSubmissions: {
          orderBy: { submittedAt: 'desc' },
          include: {
            proofFile: {
              select: { id: true },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const enrichedOrders = await Promise.all(
      orders.map(async (order) => {
        const eligibility = await EntitlementService.checkRefundEligibility(order.id);
        return {
          id: order.id,
          orderNumber: order.orderNumber,
          productType: order.productType,
          itemTitle: order.course?.title || order.batch?.name || 'Academic Program',
          itemSlug: order.course?.slug || order.batch?.slug || '',
          originalAmount: order.originalAmount,
          couponDiscount: order.couponDiscount,
          referralDiscount: order.referralDiscount,
          taxableAmount: order.taxableAmount,
          cgstAmount: order.cgstAmount,
          sgstAmount: order.sgstAmount,
          igstAmount: order.igstAmount,
          finalAmount: order.finalAmount,
          status: order.status,
          paymentGateway: order.paymentGateway,
          createdAt: order.createdAt,
          invoice: order.invoice
            ? {
                id: order.invoice.id,
                invoiceNumber: order.invoice.invoiceNumber,
                recipientName: order.invoice.recipientName,
                recipientState: order.invoice.recipientState,
                sacCode: order.invoice.sacCode,
                cgstRate: order.invoice.cgstRate,
                cgstAmount: order.invoice.cgstAmount,
                sgstRate: order.invoice.sgstRate,
                sgstAmount: order.invoice.sgstAmount,
                igstRate: order.invoice.igstRate,
                igstAmount: order.invoice.igstAmount,
                totalAmount: order.invoice.totalAmount,
                issuedAt: order.invoice.issuedAt,
                creditNotes: order.invoice.creditNotes.map((cn) => ({
                  id: cn.id,
                  creditNoteNumber: cn.creditNoteNumber,
                  refundAmount: cn.refundAmount,
                  issuedAt: cn.issuedAt,
                })),
              }
            : null,
          refund: order.refund
            ? {
                id: order.refund.id,
                status: order.refund.status,
                reason: order.refund.reason,
                watchPercentage: order.refund.watchPercentage,
                lecturesWatched: order.refund.lecturesWatchedCount,
                totalLectures: order.refund.totalLecturesCount,
              }
            : null,
          upiSubmissions: order.upiSubmissions.map((s) => ({
            id: s.id,
            utrNumber: s.utrNumber,
            status: s.status,
            rejectionReason: s.rejectionReason,
            submittedAt: s.submittedAt,
            reviewedAt: s.reviewedAt,
            hasScreenshot: Boolean(s.proofFile),
          })),
          refundEligibility: eligibility,
        };
      })
    );

    return NextResponse.json({
      success: true,
      data: enrichedOrders,
    });
  } catch (error: any) {
    console.error('Error fetching student orders:', error);
    return NextResponse.json(
      { error: 'Failed to retrieve orders', details: error.message },
      { status: 500 }
    );
  }
}
