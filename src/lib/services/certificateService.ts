import prisma from '@/lib/prisma';
import { logAuditEvent } from '@/lib/audit/auditLogger';

/**
 * CERTIFICATE ELIGIBILITY POLICY CONFIGURATION
 * Note: Master PRD v1.0 leaves exact certificate completion thresholds as an
 * unresolved business decision pending formal Academy Executive determination.
 * Issuance is configurable and strictly governed by Super Admin manual verification.
 */
export const CERTIFICATE_CONFIG = {
  isPolicyFinalized: false, // Unresolved business decision pending formal academy approval
  provisionalThresholdPercent: 100, // Proposed default guideline
  requiresSuperAdminVerification: true, // Issuance subject to Super Admin verification
  allowAdminDiscretionaryIssuance: true, // Super Admin verification is authoritative
};

export interface CertificateEligibilityResult {
  isEligible: boolean;
  isPolicyFinalized: boolean;
  totalLectures: number;
  completedLectures: number;
  completionPercentage: number;
  courseOrBatchTitle: string;
  reason?: string;
  adminVerificationRequired: boolean;
}

/**
 * Evaluates student progress against proposed certificate guidelines.
 * Does NOT impose an unapproved rigid policy; returns configurable eligibility
 * and flags that final issuance is subject to Super Admin manual verification.
 */
export async function checkCertificateEligibility(
  userId: string,
  entityType: 'COURSE' | 'BATCH',
  entityId: string
): Promise<CertificateEligibilityResult> {
  let lectureIds: string[] = [];
  let title = '';

  if (entityType === 'COURSE') {
    const course = await prisma.course.findUnique({
      where: { id: entityId },
      include: {
        subjects: {
          include: {
            chapters: {
              include: {
                topics: {
                  include: {
                    lectures: {
                      where: { isPublished: true, deletedAt: null },
                      select: { id: true },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!course) {
      return {
        isEligible: false,
        isPolicyFinalized: CERTIFICATE_CONFIG.isPolicyFinalized,
        totalLectures: 0,
        completedLectures: 0,
        completionPercentage: 0,
        courseOrBatchTitle: 'Unknown Course',
        reason: 'Course not found.',
        adminVerificationRequired: true,
      };
    }

    title = course.title;
    lectureIds = course.subjects.flatMap((s: any) =>
      s.chapters.flatMap((c: any) => c.topics.flatMap((t: any) => t.lectures.map((l: any) => l.id)))
    );
  } else {
    const batch = await prisma.batch.findUnique({
      where: { id: entityId },
      include: {
        subjects: {
          include: {
            chapters: {
              include: {
                topics: {
                  include: {
                    lectures: {
                      where: { isPublished: true, deletedAt: null },
                      select: { id: true },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!batch) {
      return {
        isEligible: false,
        isPolicyFinalized: CERTIFICATE_CONFIG.isPolicyFinalized,
        totalLectures: 0,
        completedLectures: 0,
        completionPercentage: 0,
        courseOrBatchTitle: 'Unknown Batch',
        reason: 'Batch not found.',
        adminVerificationRequired: true,
      };
    }

    title = batch.name;
    lectureIds = batch.subjects.flatMap((s: any) =>
      s.chapters.flatMap((c: any) => c.topics.flatMap((t: any) => t.lectures.map((l: any) => l.id)))
    );
  }

  const totalLectures = lectureIds.length;
  if (totalLectures === 0) {
    return {
      isEligible: false,
      isPolicyFinalized: CERTIFICATE_CONFIG.isPolicyFinalized,
      totalLectures: 0,
      completedLectures: 0,
      completionPercentage: 0,
      courseOrBatchTitle: title,
      reason: 'Curriculum contains no published lectures.',
      adminVerificationRequired: true,
    };
  }

  // Count student's completed lectures
  const completedCount = await prisma.lectureProgress.count({
    where: {
      userId,
      lectureId: { in: lectureIds },
      isCompleted: true,
    },
  });

  const completionPercentage = Math.round((completedCount / totalLectures) * 100);

  // Policy check: Configurable threshold check OR Super Admin verification permitted
  const meetsProvisionalThreshold = completionPercentage >= CERTIFICATE_CONFIG.provisionalThresholdPercent;
  const isEligible = meetsProvisionalThreshold || CERTIFICATE_CONFIG.allowAdminDiscretionaryIssuance;

  const reason = meetsProvisionalThreshold
    ? `Student reached proposed ${completionPercentage}% syllabus milestone. Subject to Super Admin verification.`
    : `Student has completed ${completedCount}/${totalLectures} lectures (${completionPercentage}%). Subject to Super Admin verification & discretion.`;

  return {
    isEligible,
    isPolicyFinalized: CERTIFICATE_CONFIG.isPolicyFinalized,
    totalLectures,
    completedLectures: completedCount,
    completionPercentage,
    courseOrBatchTitle: title,
    reason,
    adminVerificationRequired: CERTIFICATE_CONFIG.requiresSuperAdminVerification,
  };
}

/**
 * Generates next sequential Certificate Number: MKAN-CERT-YYYY-XXXXX
 */
export async function generateCertificateNumber(): Promise<string> {
  const currentYear = new Date().getFullYear();
  const count = await prisma.certificate.count();
  const nextSeq = String(count + 1).padStart(5, '0');
  return `MKAN-CERT-${currentYear}-${nextSeq}`;
}

/**
 * Issues a completion certificate (Super Admin action only)
 * Governed by Super Admin verification rather than unconfirmed automated policy.
 */
export async function issueCertificate(params: {
  superAdminId: string;
  studentId: string;
  entityType: 'COURSE' | 'BATCH';
  entityId: string;
  adminVerificationNotes?: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}) {
  const eligibility = await checkCertificateEligibility(
    params.studentId,
    params.entityType,
    params.entityId
  );

  // Verify that student has active entitlement for this course/batch
  const entitlement = await prisma.entitlement.findFirst({
    where: {
      userId: params.studentId,
      ...(params.entityType === 'COURSE' ? { courseId: params.entityId } : { batchId: params.entityId }),
      isActive: true,
    },
  });

  if (!entitlement) {
    throw new Error('Student does not possess an active enrollment for this curriculum.');
  }

  // Check if certificate already issued for this student & course title
  const existing = await prisma.certificate.findFirst({
    where: {
      userId: params.studentId,
      courseOrBatchTitle: eligibility.courseOrBatchTitle,
    },
  });

  if (existing) {
    return {
      certificate: existing,
      alreadyIssued: true,
    };
  }

  const certificateNumber = await generateCertificateNumber();
  const pdfKey = `${certificateNumber}.pdf`;

  const certificate = await prisma.certificate.create({
    data: {
      certificateNumber,
      userId: params.studentId,
      courseOrBatchTitle: eligibility.courseOrBatchTitle,
      completionDate: new Date(),
      pdfKey,
    },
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

  // Emit immutable AuditEvent documenting Super Admin verification
  await logAuditEvent({
    adminId: params.superAdminId,
    action: 'CERTIFICATE_ISSUED',
    entityType: 'Certificate',
    entityId: certificate.id,
    newValues: {
      certificateNumber,
      studentId: params.studentId,
      courseOrBatchTitle: eligibility.courseOrBatchTitle,
      completionPercentage: eligibility.completionPercentage,
      verifiedBySuperAdmin: true,
      policyStatus: 'PENDING_FINAL_ACADEMY_APPROVAL',
      adminVerificationNotes: params.adminVerificationNotes || 'Super Admin manual verification and issuance approval.',
      pdfKey,
    },
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  // Notify student
  await prisma.notification.create({
    data: {
      userId: params.studentId,
      title: 'Course Certificate Issued! 🎉',
      message: `Congratulations! Your certificate of completion for "${eligibility.courseOrBatchTitle}" has been officially awarded after academic verification.`,
      link: '/student/certificates',
    },
  });

  return {
    certificate,
    alreadyIssued: false,
  };
}
