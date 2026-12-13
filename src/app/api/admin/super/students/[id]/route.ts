import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';
import { logAuditEvent } from '@/lib/audit/auditLogger';
import { resolveClientIp } from '@/lib/auth/clientIp';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const studentId = params.id;
    if (!studentId) {
      return NextResponse.json({ error: 'Student ID is required.' }, { status: 400 });
    }

    const student = await prisma.user.findFirst({
      where: {
        id: studentId,
        role: UserRole.STUDENT,
        deletedAt: null,
      },
      select: {
        id: true,
        name: true,
        email: true,
        avatarUrl: true,
        role: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
        studentProfile: {
          select: {
            mobile: true,
            dob: true,
            classOrQualification: true,
            city: true,
            state: true,
            pincode: true,
            addressLine: true,
            referralCode: true,
          },
        },
        entitlements: {
          orderBy: { startsAt: 'desc' },
          select: {
            id: true,
            isActive: true,
            startsAt: true,
            expiresAt: true,
            revokedAt: true,
            course: { select: { id: true, title: true, slug: true, validityType: true } },
            batch: { select: { id: true, name: true, slug: true, validityType: true } },
          },
        },
        orders: {
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            orderNumber: true,
            finalAmount: true,
            status: true,
            paymentGateway: true,
            createdAt: true,
            course: { select: { id: true, title: true } },
            batch: { select: { id: true, name: true } },
            payments: {
              select: {
                id: true,
                amount: true,
                status: true,
              },
            },
            invoice: {
              select: {
                id: true,
                invoiceNumber: true,
                totalAmount: true,
                issuedAt: true,
              },
            },
            refund: {
              select: {
                id: true,
                status: true,
                reason: true,
                createdAt: true,
              },
            },
          },
        },
        ticketsRaised: {
          orderBy: { updatedAt: 'desc' },
          select: {
            id: true,
            subject: true,
            status: true,
            createdAt: true,
            updatedAt: true,
          },
        },
      },
    });

    if (!student) {
      return NextResponse.json({ error: 'Student not found.' }, { status: 404 });
    }

    const [totalProgressCount, completedProgressCount, recentProgress] = await Promise.all([
      prisma.lectureProgress.count({ where: { userId: student.id } }),
      prisma.lectureProgress.count({ where: { userId: student.id, isCompleted: true } }),
      prisma.lectureProgress.findMany({
        where: { userId: student.id },
        orderBy: { updatedAt: 'desc' },
        take: 10,
        select: {
          id: true,
          isCompleted: true,
          lastPositionSec: true,
          updatedAt: true,
          lecture: {
            select: {
              id: true,
              title: true,
            },
          },
        },
      }),
    ]);

    return NextResponse.json({
      success: true,
      student,
      learningActivity: {
        totalTracked: totalProgressCount,
        completedLectures: completedProgressCount,
        recentProgress,
      },
    });
  } catch (error) {
    console.error('Super Admin student detail error:', error);
    return NextResponse.json({ error: 'Failed to load student profile.' }, { status: 500 });
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const studentId = params.id;
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name || name.length < 2) {
      return NextResponse.json({ error: 'Full name is required (at least 2 characters).' }, { status: 400 });
    }

    const mobile = typeof body.mobile === 'string' && body.mobile.trim() ? body.mobile.trim() : null;
    if (mobile && !/^\+?[0-9]{10,15}$/.test(mobile)) {
      return NextResponse.json({ error: 'Mobile number must be 10–15 digits.' }, { status: 400 });
    }

    const dobRaw = typeof body.dob === 'string' && body.dob.trim() ? body.dob.trim() : null;
    let dob: Date | null = null;
    if (dobRaw) {
      const parsed = new Date(dobRaw);
      if (Number.isNaN(parsed.getTime())) {
        return NextResponse.json({ error: 'Invalid date of birth.' }, { status: 400 });
      }
      dob = parsed;
    }

    const existing = await prisma.user.findFirst({
      where: { id: studentId, role: UserRole.STUDENT, deletedAt: null },
      select: { id: true, name: true, isActive: true },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Student not found.' }, { status: 404 });
    }

    const isActive = typeof body.isActive === 'boolean' ? body.isActive : existing.isActive;
    const classOrQualification = typeof body.classOrQualification === 'string' ? body.classOrQualification.trim() || null : null;
    const city = typeof body.city === 'string' ? body.city.trim() || null : null;
    const state = typeof body.state === 'string' ? body.state.trim() || null : null;
    const pincode = typeof body.pincode === 'string' ? body.pincode.trim() || null : null;
    const addressLine = typeof body.addressLine === 'string' ? body.addressLine.trim() || null : null;

    const ip = resolveClientIp(req);
    const updated = await prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: studentId },
        data: { name, isActive },
        select: { id: true, name: true, isActive: true },
      });

      const referralPrefix = name.replace(/[^a-zA-Z]/g, '').slice(0, 4).toUpperCase() || 'MKAN';
      const fallbackCode = `${referralPrefix}${Math.floor(1000 + Math.random() * 9000)}`;

      await tx.studentProfile.upsert({
        where: { userId: studentId },
        update: { mobile, dob, classOrQualification, city, state, pincode, addressLine },
        create: {
          userId: studentId,
          mobile,
          dob,
          classOrQualification,
          city,
          state,
          pincode,
          addressLine,
          referralCode: fallbackCode,
        },
      });

      await logAuditEvent({
        adminId: auth.user.id,
        action: 'STUDENT_PROFILE_UPDATED',
        entityType: 'User',
        entityId: studentId,
        oldValues: { name: existing.name, isActive: existing.isActive },
        newValues: { name, isActive, city, state },
        ipAddress: ip.auditIp,
        userAgent: req.headers.get('user-agent'),
        tx,
      });

      return user;
    });

    return NextResponse.json({ success: true, student: updated });
  } catch (error) {
    console.error('Super Admin student update error:', error);
    return NextResponse.json({ error: 'Failed to update student profile.' }, { status: 500 });
  }
}
