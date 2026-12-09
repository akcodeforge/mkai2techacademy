import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';

export const dynamic = 'force-dynamic';

/**
 * GET: Private retrieval of student payment proof screenshot from Neon PostgreSQL.
 * Accessible ONLY to SUPER_ADMIN (with mandatory 2FA) or the owning STUDENT.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: { submissionId: string } }
) {
  const auth = await requireAuth(req, [UserRole.STUDENT, UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const proofFile = await prisma.manualUpiProofFile.findUnique({
      where: { submissionId: params.submissionId },
      include: {
        submission: {
          include: {
            order: {
              select: { userId: true },
            },
          },
        },
      },
    });

    if (!proofFile) {
      return NextResponse.json({ error: 'Payment proof not found.' }, { status: 404 });
    }

    if (auth.user.role === UserRole.STUDENT && proofFile.submission.order.userId !== auth.user.id) {
      return NextResponse.json({ error: 'Forbidden: You do not have permission to view this proof.' }, { status: 403 });
    }

    return new NextResponse(new Uint8Array(proofFile.data), {
      status: 200,
      headers: {
        'Content-Type': proofFile.mimeType || 'application/octet-stream',
        'Cache-Control': 'private, no-store, max-age=0',
        'X-Content-Type-Options': 'nosniff',
        'Content-Disposition': 'inline',
      },
    });
  } catch (error: any) {
    console.error('Private proof retrieval error:', error);
    return NextResponse.json({ error: 'Failed to retrieve payment proof.' }, { status: 500 });
  }
}
