import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';
import { logAuditEvent } from '@/lib/audit/auditLogger';

export const dynamic = 'force-dynamic';

// GET: List all faculty (active & inactive)
export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const faculty = await prisma.faculty.findMany({
      orderBy: { order: 'asc' },
    });

    return NextResponse.json({
      success: true,
      data: faculty,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to fetch faculty list.' },
      { status: 500 }
    );
  }
}

// POST: Create faculty
export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = await req.json();
    const { name, qualifications, experienceYears, expertiseTags, photoUrl, order, isActive } = body;

    if (!name || !qualifications) {
      return NextResponse.json(
        { success: false, error: 'Name and qualifications are required.' },
        { status: 400 }
      );
    }

    const created = await prisma.faculty.create({
      data: {
        name,
        qualifications,
        experienceYears: experienceYears || 0,
        expertiseTags: Array.isArray(expertiseTags)
          ? expertiseTags
          : typeof expertiseTags === 'string' && expertiseTags
            ? JSON.parse(expertiseTags)
            : [],
        photoUrl: photoUrl || null,
        order: order || 0,
        isActive: isActive !== undefined ? isActive : true,
      },
    });

    await logAuditEvent({
      adminId: auth.user.id,
      action: 'CREATE_FACULTY',
      entityType: 'Faculty',
      entityId: created.id,
      newValues: created,
    });

    return NextResponse.json({
      success: true,
      data: created,
    }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to create faculty member.' },
      { status: 500 }
    );
  }
}

// PUT: Update faculty
export async function PUT(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = await req.json();
    const { id, name, qualifications, experienceYears, expertiseTags, photoUrl, order, isActive } = body;

    if (!id) {
      return NextResponse.json(
        { success: false, error: 'Faculty ID is required for update.' },
        { status: 400 }
      );
    }

    const existing = await prisma.faculty.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { success: false, error: 'Faculty member not found.' },
        { status: 404 }
      );
    }

    const updated = await prisma.faculty.update({
      where: { id },
      data: {
        ...(name && { name }),
        ...(qualifications && { qualifications }),
        ...(experienceYears !== undefined && { experienceYears }),
        ...(expertiseTags !== undefined && {
          expertiseTags: Array.isArray(expertiseTags)
            ? expertiseTags
            : typeof expertiseTags === 'string' && expertiseTags
              ? JSON.parse(expertiseTags)
              : [],
        }),
        ...(photoUrl !== undefined && { photoUrl }),
        ...(order !== undefined && { order }),
        ...(isActive !== undefined && { isActive }),
      },
    });

    await logAuditEvent({
      adminId: auth.user.id,
      action: 'UPDATE_FACULTY',
      entityType: 'Faculty',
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
      { success: false, error: error.message || 'Failed to update faculty member.' },
      { status: 500 }
    );
  }
}

// DELETE: Delete faculty
export async function DELETE(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json(
        { success: false, error: 'Faculty ID query parameter is required.' },
        { status: 400 }
      );
    }

    const existing = await prisma.faculty.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { success: false, error: 'Faculty member not found.' },
        { status: 404 }
      );
    }

    await prisma.faculty.delete({ where: { id } });

    await logAuditEvent({
      adminId: auth.user.id,
      action: 'DELETE_FACULTY',
      entityType: 'Faculty',
      entityId: id,
      oldValues: existing,
    });

    return NextResponse.json({
      success: true,
      message: 'Faculty member successfully removed.',
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to delete faculty member.' },
      { status: 500 }
    );
  }
}
