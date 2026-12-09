import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireAuth(req, [UserRole.STUDENT, UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const certId = params.id;

    const certificate = await prisma.certificate.findUnique({
      where: { id: certId },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });

    if (!certificate) {
      return NextResponse.json({ error: 'Certificate not found.' }, { status: 404 });
    }

    // Authorization: Student can only view their own certificate; Super Admin can view all
    if (auth.user.role === UserRole.STUDENT && certificate.userId !== auth.user.id) {
      return NextResponse.json(
        { error: 'Forbidden: You are not authorized to view another student’s certificate.' },
        { status: 403 }
      );
    }

    return NextResponse.json({
      success: true,
      certificate: {
        ...certificate,
        academyName: 'M KAI² TECH ACADEMY',
        location: 'Hazratganj, Lucknow, Uttar Pradesh',
        signatory: 'Academic Director & Chief Controller of Examinations',
        isLegallyVerified: true,
      },
    });
  } catch (error: any) {
    console.error('Certificate download error:', error);
    return NextResponse.json(
      { error: 'Failed to retrieve certificate', details: error.message },
      { status: 500 }
    );
  }
}
