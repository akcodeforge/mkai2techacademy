import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';
import { logAuditEvent } from '@/lib/audit/auditLogger';

export const dynamic = 'force-dynamic';

// GET: List testimonials
export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const testimonials = await prisma.testimonial.findMany({
      orderBy: { order: 'asc' },
    });

    return NextResponse.json({
      success: true,
      data: testimonials,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to fetch testimonials.' },
      { status: 500 }
    );
  }
}

// POST: Create testimonial
export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = await req.json();
    const { studentName, courseOrBatch, feedback, rating, photoUrl, order, isActive } = body;

    if (!studentName || !courseOrBatch || !feedback) {
      return NextResponse.json(
        { success: false, error: 'Student name, course/batch, and feedback are required.' },
        { status: 400 }
      );
    }

    const created = await prisma.testimonial.create({
      data: {
        studentName,
        courseOrBatch,
        feedback,
        rating: rating !== undefined ? parseInt(rating, 10) : 5,
        photoUrl: photoUrl || null,
        order: order || 0,
        isActive: isActive !== undefined ? isActive : true,
      },
    });

    await logAuditEvent({
      adminId: auth.user.id,
      action: 'CREATE_TESTIMONIAL',
      entityType: 'Testimonial',
      entityId: created.id,
      newValues: created,
    });

    return NextResponse.json({
      success: true,
      data: created,
    }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to create testimonial.' },
      { status: 500 }
    );
  }
}

// PUT: Update testimonial
export async function PUT(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = await req.json();
    const { id, studentName, courseOrBatch, feedback, rating, photoUrl, order, isActive } = body;

    if (!id) {
      return NextResponse.json(
        { success: false, error: 'Testimonial ID is required for update.' },
        { status: 400 }
      );
    }

    const existing = await prisma.testimonial.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { success: false, error: 'Testimonial not found.' },
        { status: 404 }
      );
    }

    const updated = await prisma.testimonial.update({
      where: { id },
      data: {
        ...(studentName && { studentName }),
        ...(courseOrBatch && { courseOrBatch }),
        ...(feedback && { feedback }),
        ...(rating !== undefined && { rating: parseInt(rating, 10) }),
        ...(photoUrl !== undefined && { photoUrl }),
        ...(order !== undefined && { order }),
        ...(isActive !== undefined && { isActive }),
      },
    });

    await logAuditEvent({
      adminId: auth.user.id,
      action: 'UPDATE_TESTIMONIAL',
      entityType: 'Testimonial',
      entityId: id,
      oldValues: existing,
      newValues: updated,
    });

    return NextResponse.json({
      success: true,
      data: updated,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to update testimonial.' },
      { status: 500 }
    );
  }
}

// DELETE: Delete testimonial
export async function DELETE(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json(
        { success: false, error: 'Testimonial ID query parameter is required.' },
        { status: 400 }
      );
    }

    const existing = await prisma.testimonial.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { success: false, error: 'Testimonial not found.' },
        { status: 404 }
      );
    }

    await prisma.testimonial.delete({ where: { id } });

    await logAuditEvent({
      adminId: auth.user.id,
      action: 'DELETE_TESTIMONIAL',
      entityType: 'Testimonial',
      entityId: id,
      oldValues: existing,
    });

    return NextResponse.json({
      success: true,
      message: 'Testimonial successfully removed.',
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to delete testimonial.' },
      { status: 500 }
    );
  }
}
