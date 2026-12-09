import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';
import { logAuditEvent } from '@/lib/audit/auditLogger';

export const dynamic = 'force-dynamic';

// GET: List announcement popups
export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const popups = await prisma.announcementPopup.findMany({
      orderBy: { startDate: 'desc' },
    });

    return NextResponse.json({
      success: true,
      data: popups,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to fetch announcement popups.' },
      { status: 500 }
    );
  }
}

// POST: Create announcement popup
export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = await req.json();
    const {
      title,
      content,
      imageUrl,
      ctaText,
      ctaLink,
      placement,
      targetAudience,
      startDate,
      endDate,
      isActive,
    } = body;

    if (!title || !content || !startDate || !endDate) {
      return NextResponse.json(
        { success: false, error: 'Title, content, startDate, and endDate are required.' },
        { status: 400 }
      );
    }

    const created = await prisma.announcementPopup.create({
      data: {
        title,
        content,
        imageUrl: imageUrl || null,
        ctaText: ctaText || null,
        ctaLink: ctaLink || null,
        placement: placement || 'SITEWIDE',
        targetAudience: targetAudience || 'ALL',
        startDate: new Date(startDate),
        endDate: new Date(endDate),
        isActive: isActive !== undefined ? isActive : true,
      },
    });

    await logAuditEvent({
      adminId: auth.user.id,
      action: 'CREATE_ANNOUNCEMENT_POPUP',
      entityType: 'AnnouncementPopup',
      entityId: created.id,
      newValues: created,
    });

    return NextResponse.json({
      success: true,
      data: created,
    }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to create announcement popup.' },
      { status: 500 }
    );
  }
}

// PUT: Update announcement popup
export async function PUT(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = await req.json();
    const {
      id,
      title,
      content,
      imageUrl,
      ctaText,
      ctaLink,
      placement,
      targetAudience,
      startDate,
      endDate,
      isActive,
    } = body;

    if (!id) {
      return NextResponse.json(
        { success: false, error: 'Popup ID is required for update.' },
        { status: 400 }
      );
    }

    const existing = await prisma.announcementPopup.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { success: false, error: 'Announcement popup not found.' },
        { status: 404 }
      );
    }

    const updated = await prisma.announcementPopup.update({
      where: { id },
      data: {
        ...(title && { title }),
        ...(content && { content }),
        ...(imageUrl !== undefined && { imageUrl }),
        ...(ctaText !== undefined && { ctaText }),
        ...(ctaLink !== undefined && { ctaLink }),
        ...(placement && { placement }),
        ...(targetAudience && { targetAudience }),
        ...(startDate && { startDate: new Date(startDate) }),
        ...(endDate && { endDate: new Date(endDate) }),
        ...(isActive !== undefined && { isActive }),
      },
    });

    await logAuditEvent({
      adminId: auth.user.id,
      action: 'UPDATE_ANNOUNCEMENT_POPUP',
      entityType: 'AnnouncementPopup',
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
      { success: false, error: error.message || 'Failed to update announcement popup.' },
      { status: 500 }
    );
  }
}

// DELETE: Delete announcement popup
export async function DELETE(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json(
        { success: false, error: 'Popup ID query parameter is required.' },
        { status: 400 }
      );
    }

    const existing = await prisma.announcementPopup.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { success: false, error: 'Announcement popup not found.' },
        { status: 404 }
      );
    }

    await prisma.announcementPopup.delete({ where: { id } });

    await logAuditEvent({
      adminId: auth.user.id,
      action: 'DELETE_ANNOUNCEMENT_POPUP',
      entityType: 'AnnouncementPopup',
      entityId: id,
      oldValues: existing,
    });

    return NextResponse.json({
      success: true,
      message: 'Announcement popup successfully removed.',
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to delete announcement popup.' },
      { status: 500 }
    );
  }
}
