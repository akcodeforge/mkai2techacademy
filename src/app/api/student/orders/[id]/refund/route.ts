import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';
import { EntitlementService } from '@/lib/services/entitlementService';

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireAuth(req, [UserRole.STUDENT]);
  if (auth instanceof NextResponse) return auth;

  try {
    const orderId = params.id;
    const body = await req.json();
    const { reason } = body;

    if (!reason || typeof reason !== 'string' || reason.trim().length < 5) {
      return NextResponse.json(
        { error: 'A valid explanation (minimum 5 characters) is required for refund processing.' },
        { status: 400 }
      );
    }

    // Verify order ownership
    const order = await prisma.order.findFirst({
      where: {
        id: orderId,
        userId: auth.user.id,
      },
    });

    if (!order) {
      return NextResponse.json(
        { error: 'Order not found or access forbidden.' },
        { status: 404 }
      );
    }

    // Check PRD §8 Refund Eligibility
    const eligibility = await EntitlementService.checkRefundEligibility(orderId);
    if (!eligibility.isEligible) {
      return NextResponse.json(
        {
          error: 'Refund Request Rejected: Ineligible per Academy Policy.',
          details: eligibility.reason,
          eligibility,
        },
        { status: 400 }
      );
    }

    // Create Refund Request
    const refund = await prisma.refund.create({
      data: {
        orderId,
        requestedBy: auth.user.id,
        reason: reason.trim(),
        status: 'REQUESTED',
        lecturesWatchedCount: eligibility.uniqueLecturesWatched,
        totalLecturesCount: eligibility.totalLectures,
        watchPercentage: eligibility.watchPercentage,
      },
    });

    return NextResponse.json({
      success: true,
      message: 'Refund request submitted successfully. Our finance desk will review within 3 business days.',
      refund,
    });
  } catch (error: any) {
    console.error('Refund submission error:', error);
    return NextResponse.json(
      { error: 'Failed to submit refund request', details: error.message },
      { status: 500 }
    );
  }
}
