import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.STUDENT, UserRole.SUPER_ADMIN, UserRole.BATCH_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = await req.json();
    const { endpoint, keys } = body;

    if (!endpoint || typeof endpoint !== 'string' || !endpoint.startsWith('http')) {
      return NextResponse.json(
        { error: 'Valid browser push subscription endpoint URL is required.' },
        { status: 400 }
      );
    }

    if (!keys || !keys.p256dh || !keys.auth) {
      return NextResponse.json(
        { error: 'Valid p256dh and auth encryption keys are required for Web Push.' },
        { status: 400 }
      );
    }

    // Upsert the push subscription
    const subscription = await prisma.pushSubscription.upsert({
      where: { endpoint },
      create: {
        userId: auth.user.id,
        endpoint,
        p256dh: keys.p256dh,
        auth: keys.auth,
      },
      update: {
        userId: auth.user.id,
        p256dh: keys.p256dh,
        auth: keys.auth,
      },
    });

    return NextResponse.json({
      success: true,
      message: 'Browser push notification subscription registered successfully.',
      subscriptionId: subscription.id,
    });
  } catch (error: any) {
    console.error('Push subscription error:', error);
    return NextResponse.json(
      { error: 'Failed to register push subscription', details: error.message },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.STUDENT, UserRole.SUPER_ADMIN, UserRole.BATCH_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    await prisma.pushSubscription.deleteMany({
      where: { userId: auth.user.id },
    });

    return NextResponse.json({
      success: true,
      message: 'Browser push notification subscriptions unsubscribed and cleared.',
    });
  } catch (error: any) {
    console.error('Push unsubscription error:', error);
    return NextResponse.json(
      { error: 'Failed to delete push subscriptions', details: error.message },
      { status: 500 }
    );
  }
}
