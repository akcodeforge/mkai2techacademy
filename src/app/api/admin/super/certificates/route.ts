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
    const query = searchParams.get('query');

    const where: any = {};
    if (query && query.trim()) {
      where.OR = [
        { certificateNumber: { contains: query.trim() } },
        { courseOrBatchTitle: { contains: query.trim() } },
        { user: { name: { contains: query.trim() } } },
        { user: { email: { contains: query.trim() } } },
      ];
    }

    const certificates = await prisma.certificate.findMany({
      where,
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
      orderBy: { issuedAt: 'desc' },
    });

    return NextResponse.json({
      success: true,
      count: certificates.length,
      certificates,
    });
  } catch (error: any) {
    console.error('Super Admin certificates list error:', error);
    return NextResponse.json(
      { error: 'Failed to retrieve certificates', details: error.message },
      { status: 500 }
    );
  }
}
