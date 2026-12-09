import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.STUDENT]);
  if (auth instanceof NextResponse) return auth;

  try {
    await prisma.notification.updateMany({
      where: {
        userId: auth.user.id,
        isRead: false,
      },
      data: { isRead: true },
    });

    return NextResponse.json({ success: true, message: 'All notifications marked as read.' });
  } catch (error: any) {
    console.error('Mark all read error:', error);
    return NextResponse.json({ error: 'Failed to update notifications', details: error.message }, { status: 500 });
  }
}
