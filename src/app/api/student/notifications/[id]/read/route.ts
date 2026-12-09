import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';

export async function PUT(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireAuth(req, [UserRole.STUDENT]);
  if (auth instanceof NextResponse) return auth;

  try {
    const notifId = params.id;
    await prisma.notification.updateMany({
      where: {
        id: notifId,
        userId: auth.user.id,
      },
      data: { isRead: true },
    });

    return NextResponse.json({ success: true, message: 'Notification marked as read.' });
  } catch (error: any) {
    console.error('Mark read error:', error);
    return NextResponse.json({ error: 'Failed to update notification', details: error.message }, { status: 500 });
  }
}
