import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const { searchParams } = new URL(req.url);
    const range = searchParams.get('range') || 'all'; // today, 7d, 30d, all

    let dateFilter: any = undefined;
    const now = new Date();

    if (range === 'today') {
      const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      dateFilter = { gte: startOfDay };
    } else if (range === '7d') {
      const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      dateFilter = { gte: sevenDaysAgo };
    } else if (range === '30d') {
      const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      dateFilter = { gte: thirtyDaysAgo };
    }

    const wherePayment = {
      status: 'SUCCESS',
      ...(dateFilter ? { createdAt: dateFilter } : {}),
    };

    const whereRefund = {
      status: 'APPROVED' as const,
      ...(dateFilter ? { processedAt: dateFilter } : {}),
    };

    const whereOrder = {
      ...(dateFilter ? { createdAt: dateFilter } : {}),
    };

    // 1. Financial Aggregations
    const payments = await prisma.payment.findMany({
      where: wherePayment,
      select: { amount: true },
    });
    const grossRevenue = payments.reduce((acc, p) => acc + Number(p.amount || 0), 0);

    const refunds = await prisma.refund.findMany({
      where: whereRefund,
      include: { order: { select: { finalAmount: true } } },
    });
    const totalRefunds = refunds.reduce((acc, r) => acc + Number(r.order?.finalAmount || 0), 0);
    const netRevenue = Math.max(0, grossRevenue - totalRefunds);

    // 2. Order Metrics
    const totalOrders = await prisma.order.count({ where: whereOrder });
    const successfulOrders = await prisma.order.count({
      where: { ...whereOrder, status: 'SUCCESSFUL' },
    });
    const pendingOrders = await prisma.order.count({
      where: { ...whereOrder, status: 'PENDING' },
    });
    const refundedOrders = await prisma.order.count({
      where: { ...whereOrder, status: 'REFUNDED' },
    });

    // 3. Platform Growth & Entitlements
    const totalStudents = await prisma.user.count({
      where: { role: UserRole.STUDENT },
    });
    const totalEntitlements = await prisma.entitlement.count({
      where: { isActive: true },
    });
    const activeEntitlements = totalEntitlements;

    // 4. Course Performance Breakdown (non-deleted only)
    const courses = await prisma.course.findMany({
      where: { deletedAt: null },
      select: {
        id: true,
        title: true,
        slug: true,
        discountedPrice: true,
        basePrice: true,
        orders: {
          where: { status: 'SUCCESSFUL' },
          select: { finalAmount: true },
        },
        entitlements: {
          where: { isActive: true },
          select: { id: true },
        },
      },
    });
    const totalCourses = courses.length;
    const totalBatches = await prisma.batch.count({
      where: { deletedAt: null },
    });

    const coursePerformance = courses.map((c: any) => {
      const revenue = c.orders.reduce((acc: number, o: any) => acc + (o.finalAmount || 0), 0);
      return {
        id: c.id,
        title: c.title,
        slug: c.slug,
        activeStudents: c.entitlements.length,
        totalSales: c.orders.length,
        grossRevenue: revenue,
      };
    });

    // 5. Coupon Performance
    const totalCouponsUsed = await prisma.couponRedemption.count({
      where: dateFilter ? { appliedAt: dateFilter } : undefined,
    });
    const couponOrders = await prisma.order.findMany({
      where: {
        status: 'SUCCESSFUL',
        couponCode: { not: null },
        ...(dateFilter ? { createdAt: dateFilter } : {}),
      },
      select: { couponDiscount: true },
    });
    const totalDiscountGranted = couponOrders.reduce((acc: number, o: any) => acc + (o.couponDiscount || 0), 0);

    // 6. Referral Performance
    const referralLedgers = await prisma.rewardLedger.findMany({
      where: dateFilter ? { createdAt: dateFilter } : undefined,
      select: { amount: true, rewardType: true },
    });
    const referralConversions = referralLedgers.filter((l: any) => l.amount > 0).length;
    const totalReferralBonusPaid = referralLedgers
      .filter((l: any) => l.amount > 0)
      .reduce((acc: number, l: any) => acc + l.amount, 0);

    // 7. Support Desk Statistics
    const ticketStats = {
      total: await prisma.ticket.count(),
      open: await prisma.ticket.count({ where: { status: 'OPEN' } }),
      inProgress: await prisma.ticket.count({ where: { status: 'IN_PROGRESS' } }),
      resolved: await prisma.ticket.count({ where: { status: 'RESOLVED' } }),
      closed: await prisma.ticket.count({ where: { status: 'CLOSED' } }),
    };

    return NextResponse.json({
      success: true,
      timeframe: range,
      financials: {
        grossRevenue,
        totalRefunds,
        netRevenue,
        totalDiscountGranted,
        totalReferralBonusPaid,
      },
      orders: {
        totalOrders,
        successfulOrders,
        pendingOrders,
        refundedOrders,
      },
      platform: {
        totalStudents,
        totalCourses,
        totalBatches,
        activeEntitlements,
        totalCouponsUsed,
        referralConversions,
      },
      courses: coursePerformance,
      tickets: ticketStats,
    });
  } catch (error: any) {
    console.error('Super Admin analytics fetch error:', error);
    return NextResponse.json(
      { error: 'Failed to retrieve analytics', details: error.message },
      { status: 500 }
    );
  }
}
