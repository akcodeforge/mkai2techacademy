import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.STUDENT, UserRole.SUPER_ADMIN, UserRole.BATCH_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    let preference = await prisma.preference.findUnique({
      where: { userId: auth.user.id },
    });

    if (!preference) {
      preference = await prisma.preference.create({
        data: {
          userId: auth.user.id,
          notifyPurchases: true,
          notifyAccessExpiry: true,
          notifyAnnouncements: true,
          notifyOffers: false,
          notifyBatchUpdates: true,
        },
      });
    }

    // Check if push subscription is active
    const pushSub = await prisma.pushSubscription.findFirst({
      where: { userId: auth.user.id },
    });

    return NextResponse.json({
      success: true,
      preference,
      hasPushSubscription: !!pushSub,
    });
  } catch (error: any) {
    console.error('Preferences fetch error:', error);
    return NextResponse.json(
      { error: 'Failed to retrieve notification preferences', details: error.message },
      { status: 500 }
    );
  }
}

export async function PUT(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.STUDENT, UserRole.SUPER_ADMIN, UserRole.BATCH_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = await req.json();
    const {
      notifyPurchases,
      notifyAccessExpiry,
      notifyAnnouncements,
      notifyOffers,
      notifyBatchUpdates,
    } = body;

    const updated = await prisma.preference.upsert({
      where: { userId: auth.user.id },
      create: {
        userId: auth.user.id,
        notifyPurchases: notifyPurchases !== undefined ? !!notifyPurchases : true,
        notifyAccessExpiry: notifyAccessExpiry !== undefined ? !!notifyAccessExpiry : true,
        notifyAnnouncements: notifyAnnouncements !== undefined ? !!notifyAnnouncements : true,
        notifyOffers: notifyOffers !== undefined ? !!notifyOffers : false,
        notifyBatchUpdates: notifyBatchUpdates !== undefined ? !!notifyBatchUpdates : true,
      },
      update: {
        ...(notifyPurchases !== undefined ? { notifyPurchases: !!notifyPurchases } : {}),
        ...(notifyAccessExpiry !== undefined ? { notifyAccessExpiry: !!notifyAccessExpiry } : {}),
        ...(notifyAnnouncements !== undefined ? { notifyAnnouncements: !!notifyAnnouncements } : {}),
        ...(notifyOffers !== undefined ? { notifyOffers: !!notifyOffers } : {}),
        ...(notifyBatchUpdates !== undefined ? { notifyBatchUpdates: !!notifyBatchUpdates } : {}),
      },
    });

    return NextResponse.json({
      success: true,
      preference: updated,
    });
  } catch (error: any) {
    console.error('Preferences update error:', error);
    return NextResponse.json(
      { error: 'Failed to update preferences', details: error.message },
      { status: 500 }
    );
  }
}
