import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';
import { CommerceService } from '@/lib/services/commerceService';

/**
 * Student Referral Program Dashboard API
 * PRD §11:
 * - Student sees referral code, total referrals, successful referrals, total earned, and reward balance.
 * - Non-transferable, never expires, applies to all courses/batches.
 */
export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.STUDENT, UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const userId = auth.user.id;

    const studentProfile = await prisma.studentProfile.findUnique({
      where: { userId },
    });

    if (!studentProfile) {
      return NextResponse.json({ error: 'Student profile not found.' }, { status: 404 });
    }

    // Fetch Reward Ledger records
    const ledger = await prisma.rewardLedger.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });

    const totalEarned = ledger
      .filter((r) => Number(r.amount) > 0)
      .reduce((sum, r) => sum + Number(r.amount), 0);

    const availableBalance = await CommerceService.getReferralBalance(userId);

    // Count students who were referred by this student
    const totalReferredStudents = await prisma.studentProfile.count({
      where: { referredById: userId },
    });

    // Count successful purchase rewards
    const successfulReferrals = ledger.filter(
      (r) => r.rewardType === 'REFERRAL_PURCHASE_REWARD'
    ).length;

    return NextResponse.json({
      success: true,
      referralCode: studentProfile.referralCode,
      stats: {
        totalReferredStudents,
        successfulReferrals,
        totalEarned,
        availableBalance,
      },
      ledger: ledger.map((r) => ({
        id: r.id,
        rewardType: r.rewardType,
        amount: r.amount,
        notes: r.notes,
        createdAt: r.createdAt.toISOString(),
      })),
    });
  } catch (error: any) {
    console.error('Referrals API error:', error);
    return NextResponse.json(
      { error: 'Failed to retrieve referral details', details: error.message },
      { status: 500 }
    );
  }
}
