import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';

export const dynamic = 'force-dynamic';

/**
 * GET: Minimal Super Admin directory of active non-deleted administrators
 * for controlled 2FA recovery reset selection. Never returns passwords, secrets, or recovery codes.
 */
export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  const admins = await prisma.user.findMany({
    where: {
      role: { in: [UserRole.SUPER_ADMIN, UserRole.BATCH_ADMIN] },
      isActive: true,
      deletedAt: null,
    },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      twoFactorEnabled: true,
      mustChangePassword: true,
    },
    orderBy: [{ role: 'asc' }, { email: 'asc' }],
  });

  return NextResponse.json({
    success: true,
    admins: admins.map((a) => ({
      ...a,
      isSelf: a.id === auth.user.id,
    })),
  });
}
