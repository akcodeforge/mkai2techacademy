import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.STUDENT, UserRole.SUPER_ADMIN, UserRole.BATCH_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const certificates = await prisma.certificate.findMany({
      where: { userId: auth.user.id },
      orderBy: { issuedAt: 'desc' },
    });

    return NextResponse.json({
      success: true,
      certificates,
    });
  } catch (error: any) {
    console.error('Student certificates fetch error:', error);
    return NextResponse.json(
      { error: 'Failed to retrieve certificates', details: error.message },
      { status: 500 }
    );
  }
}
