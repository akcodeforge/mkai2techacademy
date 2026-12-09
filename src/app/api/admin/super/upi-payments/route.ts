import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';

export const dynamic = 'force-dynamic';

/**
 * GET: Super Admin Manual UPI payment verification queue
 */
export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const statusFilter = req.nextUrl.searchParams.get('status');

    const orders = await prisma.order.findMany({
      where: {
        paymentGateway: 'MANUAL_UPI',
        ...(statusFilter && statusFilter !== 'ALL' ? { status: statusFilter as any } : {}),
      },
      include: {
        user: { select: { id: true, name: true, email: true } },
        course: { select: { id: true, title: true } },
        batch: { select: { id: true, name: true } },
        invoice: { select: { invoiceNumber: true } },
        upiSubmissions: {
          orderBy: { submittedAt: 'desc' },
          include: {
            proofFile: {
              select: { id: true },
            },
          },
        },
      },
      orderBy: { updatedAt: 'desc' },
    });

    const items = orders.map((o) => ({
      id: o.id,
      orderNumber: o.orderNumber,
      status: o.status,
      productType: o.productType,
      productTitle: o.course?.title || o.batch?.name || 'Academic Program',
      finalAmount: Number(o.finalAmount),
      couponCode: o.couponCode,
      invoiceNumber: o.invoice?.invoiceNumber || null,
      createdAt: o.createdAt,
      updatedAt: o.updatedAt,
      student: o.user,
      submissions: o.upiSubmissions.map((s) => ({
        id: s.id,
        utrNumber: s.utrNumber,
        hasScreenshot: Boolean(s.proofFile),
        status: s.status,
        rejectionReason: s.rejectionReason,
        submittedAt: s.submittedAt,
        reviewedAt: s.reviewedAt,
      })),
    }));

    return NextResponse.json({ success: true, data: items });
  } catch (error: any) {
    console.error('Fetch UPI payments queue error:', error);
    return NextResponse.json({ error: 'Failed to load UPI payment queue.' }, { status: 500 });
  }
}
