import prisma from '@/lib/prisma';
import { checkBatchScope, checkSubjectScope } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';

export interface EntitlementCheckResult {
  hasAccess: boolean;
  isExpired: boolean;
  expiresAt: Date | null;
  entitlementId?: string;
  reason?: string;
}

export interface ProgressSummary {
  totalLectures: number;
  completedLectures: number;
  uniqueWatchedLectures: number;
  progressPercentage: number;
  watchPercentage: number;
}

export interface RefundEligibilityResult {
  isEligible: boolean;
  orderAgeDays: number;
  watchPercentage: number;
  uniqueLecturesWatched: number;
  totalLectures: number;
  reason?: string;
}

export class EntitlementService {
  /**
   * Check if a student has active, unexpired entitlement for a course or batch
   */
  static async checkEntitlement(
    userId: string,
    productType: 'COURSE' | 'BATCH',
    productId: string
  ): Promise<EntitlementCheckResult> {
    const whereClause: any = {
      userId,
      productType,
      isActive: true,
    };

    if (productType === 'COURSE') {
      whereClause.courseId = productId;
    } else {
      whereClause.batchId = productId;
    }

    const entitlement = await prisma.entitlement.findFirst({
      where: whereClause,
      orderBy: { expiresAt: 'desc' },
    });

    if (!entitlement) {
      return {
        hasAccess: false,
        isExpired: false,
        expiresAt: null,
        reason: 'No active enrollment found for this product.',
      };
    }

    const now = new Date();
    if (entitlement.expiresAt < now) {
      return {
        hasAccess: false,
        isExpired: true,
        expiresAt: entitlement.expiresAt,
        entitlementId: entitlement.id,
        reason: 'Enrollment validity period has expired.',
      };
    }

    return {
      hasAccess: true,
      isExpired: false,
      expiresAt: entitlement.expiresAt,
      entitlementId: entitlement.id,
    };
  }

  /**
   * Calculate student's progress and unique lectures watched
   *
   * PROPOSED PARTIALLY WATCHED LECTURE RULE:
   * A lecture is counted as an accessed/watched unique lecture if:
   *   maxPositionSec >= Math.min(60, 0.10 * duration) || isCompleted === true
   * (e.g., student has watched at least 60 seconds or at least 10% of duration).
   *
   * REFUND PERCENTAGE CALCULATION FORMULA:
   *   Refund Percentage = (Unique lectures counted as watched / Total published lectures in the purchased product) * 100
   *
   * CORE VERIFICATION INVARIANTS:
   * 1. Unique Counting: A lecture is counted ONLY ONCE due to @@unique([userId, lectureId]).
   * 2. Replay Invariance: Repeated playback sessions update lastPositionSec/maxPositionSec
   *    on the same row and DO NOT increase the unique lecture count.
   * 3. Denominator Stability: The denominator (Total published lectures in the purchased product)
   *    is fixed by the product curriculum and is NEVER altered by repeated playback.
   * 4. Strict < 20% Threshold: Exactly 20.0% watched is strictly INELIGIBLE for refund per PRD §8.
   */
  static async getProductProgress(
    userId: string,
    productType: 'COURSE' | 'BATCH',
    productId: string
  ): Promise<ProgressSummary> {
    // 1. Get all published lectures in the course or batch
    let lectures: { id: string; durationSec: number }[] = [];

    if (productType === 'COURSE') {
      lectures = await prisma.lecture.findMany({
        where: {
          isPublished: true,
          deletedAt: null,
          topic: {
            chapter: {
              subject: {
                courseId: productId,
              },
            },
          },
        },
        select: { id: true, durationSec: true },
      });
    } else {
      lectures = await prisma.lecture.findMany({
        where: {
          isPublished: true,
          deletedAt: null,
          topic: {
            chapter: {
              subject: {
                batchId: productId,
              },
            },
          },
        },
        select: { id: true, durationSec: true },
      });
    }

    const totalLectures = lectures.length;
    if (totalLectures === 0) {
      return {
        totalLectures: 0,
        completedLectures: 0,
        uniqueWatchedLectures: 0,
        progressPercentage: 0,
        watchPercentage: 0,
      };
    }

    const lectureIds = lectures.map((l) => l.id);
    const lectureMap = new Map(lectures.map((l) => [l.id, l.durationSec]));

    // 2. Fetch progress records for these lectures
    const progressRecords = await prisma.lectureProgress.findMany({
      where: {
        userId,
        lectureId: { in: lectureIds },
      },
    });

    let completedLectures = 0;
    let uniqueWatchedLectures = 0;

    for (const record of progressRecords) {
      const duration = lectureMap.get(record.lectureId) || 1;

      // Completion requires 100%
      if (record.isCompleted || record.lastPositionSec >= duration) {
        completedLectures++;
      }

      // Unique watched rule: at least 60 seconds OR >= 10% of duration OR marked completed
      const minThreshold = Math.min(60, Math.floor(0.1 * duration));
      if (record.isCompleted || record.maxPositionSec >= minThreshold) {
        uniqueWatchedLectures++;
      }
    }

    const progressPercentage = Math.round((completedLectures / totalLectures) * 100);
    // Exact floating-point watch percentage for strict < 20% calculation
    const watchPercentage = Number(((uniqueWatchedLectures / totalLectures) * 100).toFixed(2));

    return {
      totalLectures,
      completedLectures,
      uniqueWatchedLectures,
      progressPercentage,
      watchPercentage,
    };
  }

  /**
   * Determine refund eligibility per PRD §8:
   * 1. Request must be submitted within 14 calendar days of order creation.
   * 2. Watched strictly < 20.0% of total unique course lectures.
   * 3. 0% -> Eligible
   *    19% -> Eligible
   *    20.0% -> INELIGIBLE (strictly less than 20% required)
   *    >20% -> INELIGIBLE
   */
  static async checkRefundEligibility(orderId: string): Promise<RefundEligibilityResult> {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: {
        refund: true,
      },
    });

    if (!order) {
      return {
        isEligible: false,
        orderAgeDays: 0,
        watchPercentage: 0,
        uniqueLecturesWatched: 0,
        totalLectures: 0,
        reason: 'Order not found.',
      };
    }

    if (order.status === 'REFUNDED') {
      return {
        isEligible: false,
        orderAgeDays: 0,
        watchPercentage: 0,
        uniqueLecturesWatched: 0,
        totalLectures: 0,
        reason: 'Order has already been refunded.',
      };
    }

    if (order.refund && order.refund.status !== 'REJECTED') {
      return {
        isEligible: false,
        orderAgeDays: 0,
        watchPercentage: Number(order.refund.watchPercentage),
        uniqueLecturesWatched: order.refund.lecturesWatchedCount,
        totalLectures: order.refund.totalLecturesCount,
        reason: `Refund request already exists with status: ${order.refund.status}`,
      };
    }

    const now = new Date();
    const orderDate = new Date(order.createdAt);
    const diffTime = Math.abs(now.getTime() - orderDate.getTime());
    const orderAgeDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));

    if (orderAgeDays > 14) {
      return {
        isEligible: false,
        orderAgeDays,
        watchPercentage: 0,
        uniqueLecturesWatched: 0,
        totalLectures: 0,
        reason: `Refund window expired. Order was placed ${orderAgeDays} days ago (Maximum limit is 14 calendar days per PRD §8).`,
      };
    }

    const productId = order.courseId || order.batchId;
    if (!productId) {
      return {
        isEligible: false,
        orderAgeDays,
        watchPercentage: 0,
        uniqueLecturesWatched: 0,
        totalLectures: 0,
        reason: 'Invalid order entity: no associated course or batch.',
      };
    }

    const progress = await this.getProductProgress(
      order.userId,
      order.productType as 'COURSE' | 'BATCH',
      productId
    );

    const watchPercentage = progress.watchPercentage;

    // Strict < 20% rule: 20.0% is disqualified!
    if (watchPercentage >= 20.0) {
      return {
        isEligible: false,
        orderAgeDays,
        watchPercentage,
        uniqueLecturesWatched: progress.uniqueWatchedLectures,
        totalLectures: progress.totalLectures,
        reason: `Ineligible for refund: ${watchPercentage}% of unique lectures watched (${progress.uniqueWatchedLectures} of ${progress.totalLectures} unique lectures). Maximum threshold is strictly < 20% per PRD §8.`,
      };
    }

    return {
      isEligible: true,
      orderAgeDays,
      watchPercentage,
      uniqueLecturesWatched: progress.uniqueWatchedLectures,
      totalLectures: progress.totalLectures,
    };
  }

  /**
   * Shared lecture access helper (Policy B — Strict BATCH_ADMIN Scope + Fail-Closed Publication):
   * 1. STUDENT requires explicit `isPublished === true` (fail-closed if false/omitted/undefined),
   *    including for demo and free-learning lectures.
   * 2. SUPER_ADMIN retains academy-wide administrative access (including authorized draft previews).
   * 3. BATCH_ADMIN must ALWAYS pass batch/subject assignment scope validation (both published
   *    and unpublished, including paid, demo, and free-learning lectures — never via isPublic).
   * 4. Published demo/free-learning lectures preserve public authenticated access for STUDENT.
   * 5. Published paid lectures enforce active COURSE or BATCH entitlement for STUDENT.
   */
  static async checkLectureAccess(
    userId: string,
    userRole: string,
    lecture: {
      isDemo: boolean;
      isFreeLearning: boolean;
      isPublished: boolean;
      subjectId?: string | null;
      courseId?: string | null;
      batchId?: string | null;
    }
  ): Promise<{ hasAccess: boolean; isPublic: boolean }> {
    const isPublished = lecture.isPublished === true;
    const isPublic = Boolean(lecture.isDemo || lecture.isFreeLearning);

    if (userRole === UserRole.STUDENT && !isPublished) {
      return { hasAccess: false, isPublic: false };
    }

    if (userRole === UserRole.SUPER_ADMIN) {
      return { hasAccess: true, isPublic: isPublished && isPublic };
    }

    if (userRole === UserRole.BATCH_ADMIN) {
      if (lecture.subjectId) {
        const hasSubject = await checkSubjectScope(userId, UserRole.BATCH_ADMIN, lecture.subjectId);
        return { hasAccess: hasSubject, isPublic: false };
      }
      if (lecture.batchId) {
        const hasBatch = await checkBatchScope(userId, UserRole.BATCH_ADMIN, lecture.batchId);
        return { hasAccess: hasBatch, isPublic: false };
      }
      return { hasAccess: false, isPublic: false };
    }

    if (userRole !== UserRole.STUDENT) {
      return { hasAccess: false, isPublic: false };
    }

    if (isPublished && isPublic) {
      return { hasAccess: true, isPublic: true };
    }

    let hasAccess = false;
    if (lecture.courseId) {
      const courseEnt = await this.checkEntitlement(userId, 'COURSE', lecture.courseId);
      if (courseEnt.hasAccess) hasAccess = true;
    }
    if (!hasAccess && lecture.batchId) {
      const batchEnt = await this.checkEntitlement(userId, 'BATCH', lecture.batchId);
      if (batchEnt.hasAccess) hasAccess = true;
    }

    return { hasAccess, isPublic: false };
  }
}
