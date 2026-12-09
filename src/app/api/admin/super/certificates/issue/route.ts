import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';
import { issueCertificate } from '@/lib/services/certificateService';
import { resolveClientIp } from '@/lib/auth/clientIp';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = await req.json();
    const { studentId, entityType = 'COURSE', entityId, adminVerificationNotes } = body;

    if (!studentId || !entityId) {
      return NextResponse.json(
        { error: 'studentId and entityId are required for certificate issuance.' },
        { status: 400 }
      );
    }

    if (!['COURSE', 'BATCH'].includes(entityType)) {
      return NextResponse.json(
        { error: 'entityType must be either COURSE or BATCH.' },
        { status: 400 }
      );
    }

    const result = await issueCertificate({
      superAdminId: auth.user.id,
      studentId,
      entityType,
      entityId,
      adminVerificationNotes,
      ipAddress: resolveClientIp(req).auditIp,
      userAgent: req.headers.get('user-agent') || 'AdminPortal',
    });

    return NextResponse.json({
      success: true,
      message: result.alreadyIssued
        ? 'Certificate was already previously issued for this course.'
        : 'Certificate issued successfully.',
      certificate: result.certificate,
      alreadyIssued: result.alreadyIssued,
    });
  } catch (error: any) {
    console.error('Certificate issuance error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to issue certificate' },
      { status: 400 }
    );
  }
}
