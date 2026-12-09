import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';
import { checkCertificateEligibility } from '@/lib/services/certificateService';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const { searchParams } = new URL(req.url);
    const studentId = searchParams.get('studentId');
    const entityType = (searchParams.get('entityType') as 'COURSE' | 'BATCH') || 'COURSE';
    const entityId = searchParams.get('entityId');

    if (studentId && entityId) {
      const eligibility = await checkCertificateEligibility(studentId, entityType, entityId);
      return NextResponse.json({
        success: true,
        eligibility,
      });
    }

    // Otherwise, find active entitlements and evaluate eligibility
    const entitlements = await prisma.entitlement.findMany({
      where: {
        isActive: true,
        courseId: { not: null },
      },
      include: {
        user: {
          select: { id: true, name: true, email: true },
        },
        course: {
          select: { id: true, title: true },
        },
      },
      take: 50,
      orderBy: { createdAt: 'desc' },
    });

    const candidates = [];
    for (const ent of entitlements) {
      if (!ent.courseId) continue;
      const result = await checkCertificateEligibility(ent.userId, 'COURSE', ent.courseId);

      // Check if certificate already issued
      const alreadyIssued = await prisma.certificate.findFirst({
        where: {
          userId: ent.userId,
          courseOrBatchTitle: ent.course?.title || '',
        },
      });

      candidates.push({
        student: ent.user,
        course: ent.course,
        eligibility: result,
        alreadyIssued: !!alreadyIssued,
        certificateNumber: alreadyIssued?.certificateNumber || null,
      });
    }

    return NextResponse.json({
      success: true,
      candidates,
    });
  } catch (error: any) {
    console.error('Certificate eligibility check error:', error);
    return NextResponse.json(
      { error: 'Failed to verify certificate eligibility', details: error.message },
      { status: 500 }
    );
  }
}
