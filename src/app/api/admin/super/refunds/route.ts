import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';

/**
 * Super Admin Refunds Listing API
 * PRD §4, §13:
 * - Super Admin reviews refund requests
 * - Batch Admin is strictly FORBIDDEN
 */
export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const refunds = await prisma.refund.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        order: {
          include: {
            user: {
              select: { id: true, name: true, email: true },
            },
            course: { select: { id: true, title: true } },
            batch: { select: { id: true, name: true } },
            invoice: true,
          },
        },
      },
    });

    return NextResponse.json({
      success: true,
      refunds: refunds.map((r) => ({
        id: r.id,
        orderId: r.orderId,
        orderNumber: r.order.orderNumber,
        studentName: r.order.user.name,
        studentEmail: r.order.user.email,
        productTitle: r.order.course?.title || r.order.batch?.name,
        orderAmount: r.order.finalAmount,
        reason: r.reason,
        status: r.status,
        lecturesWatchedCount: r.lecturesWatchedCount,
        totalLecturesCount: r.totalLecturesCount,
        watchPercentage: r.watchPercentage,
        adminDecisionReason: r.adminDecisionReason,
        requestedAt: r.createdAt.toISOString(),
      })),
    });
  } catch (error: any) {
    console.error('Super Admin refunds list error:', error);
    return NextResponse.json(
      { error: 'Failed to retrieve refunds', details: error.message },
      { status: 500 }
    );
  }
}
