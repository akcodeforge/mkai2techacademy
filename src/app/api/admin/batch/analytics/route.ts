import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.BATCH_ADMIN, UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    // 1. Fetch assigned batches
    const assignments = await prisma.adminBatchAssignment.findMany({
      where: {
        adminProfile: {
          userId: auth.user.id,
        },
      },
      include: {
        batch: {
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
            entitlements: {
              where: { isActive: true },
              select: { userId: true },
            },
          },
        },
      },
    });

    const assignedBatchIds = assignments.map((a: any) => a.batchId);

    // If Batch Admin has no assigned batches, return empty metrics immediately
    if (assignedBatchIds.length === 0) {
      return NextResponse.json({
        success: true,
        assignedBatchesCount: 0,
        totalEnrolledStudents: 0,
        totalLecturesCount: 0,
        totalCompletedProgressCount: 0,
        tickets: { total: 0, open: 0, resolved: 0 },
        batchBreakdown: [],
      });
    }

    // 2. Aggregate academic progress metrics
    let totalEnrolledStudents = 0;
    let totalLecturesCount = 0;
    const batchBreakdown = [];

    for (const a of assignments as any[]) {
      const b = a.batch;
      const lectureIds = b.subjects.flatMap((s: any) =>
        s.chapters.flatMap((c: any) => c.topics.flatMap((t: any) => t.lectures.map((l: any) => l.id)))
      );
      const studentIds = b.entitlements.map((e: any) => e.userId);

      totalEnrolledStudents += studentIds.length;
      totalLecturesCount += lectureIds.length;

      // Completed lectures count for students in this batch
      const completionsCount = await prisma.lectureProgress.count({
        where: {
          userId: { in: studentIds },
          lectureId: { in: lectureIds },
          isCompleted: true,
        },
      });

      const ticketsCount = await prisma.ticket.count({
        where: { batchId: b.id },
      });

      batchBreakdown.push({
        batchId: b.id,
        batchName: b.name,
        courseTitle: b.name,
        enrolledStudentsCount: studentIds.length,
        lecturesCount: lectureIds.length,
        totalCompletions: completionsCount,
        ticketsCount,
      });
    }

    // Tickets metrics for assigned batches only
    const ticketStats = {
      total: await prisma.ticket.count({ where: { batchId: { in: assignedBatchIds } } }),
      open: await prisma.ticket.count({ where: { batchId: { in: assignedBatchIds }, status: 'OPEN' } }),
      resolved: await prisma.ticket.count({ where: { batchId: { in: assignedBatchIds }, status: 'RESOLVED' } }),
    };

    // NOTE: Explicitly return ONLY academic metrics. Strictly NO financial, revenue, order, payment, or coupon data!
    return NextResponse.json({
      success: true,
      assignedBatchesCount: assignments.length,
      totalEnrolledStudents,
      totalLecturesCount,
      tickets: ticketStats,
      batchBreakdown,
    });
  } catch (error: any) {
    console.error('Batch Admin analytics fetch error:', error);
    return NextResponse.json(
      { error: 'Failed to retrieve batch analytics', details: error.message },
      { status: 500 }
    );
  }
}
