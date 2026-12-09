import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';
import { logAuditEvent } from '@/lib/audit/auditLogger';

export const dynamic = 'force-dynamic';

// GET: List FAQs
export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const { searchParams } = new URL(req.url);
    const category = searchParams.get('category');
    const batchId = searchParams.get('batchId');

    const where: any = {};
    if (category) where.category = category;
    if (batchId) where.batchId = batchId;

    const faqs = await prisma.fAQ.findMany({
      where,
      orderBy: { order: 'asc' },
    });

    return NextResponse.json({
      success: true,
      data: faqs,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to fetch FAQs.' },
      { status: 500 }
    );
  }
}

// POST: Create FAQ
export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = await req.json();
    const { category, question, answer, order, batchId } = body;

    if (!category || !question || !answer) {
      return NextResponse.json(
        { success: false, error: 'Category, question, and answer are required.' },
        { status: 400 }
      );
    }

    const created = await prisma.fAQ.create({
      data: {
        category,
        question,
        answer,
        order: order || 0,
        batchId: batchId || null,
      },
    });

    await logAuditEvent({
      adminId: auth.user.id,
      action: 'CREATE_FAQ',
      entityType: 'FAQ',
      entityId: created.id,
      newValues: created,
    });

    return NextResponse.json({
      success: true,
      data: created,
    }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to create FAQ.' },
      { status: 500 }
    );
  }
}

// PUT: Update FAQ
export async function PUT(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = await req.json();
    const { id, category, question, answer, order, batchId } = body;

    if (!id) {
      return NextResponse.json(
        { success: false, error: 'FAQ ID is required for update.' },
        { status: 400 }
      );
    }

    const existing = await prisma.fAQ.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { success: false, error: 'FAQ entry not found.' },
        { status: 404 }
      );
    }

    const updated = await prisma.fAQ.update({
      where: { id },
      data: {
        ...(category && { category }),
        ...(question && { question }),
        ...(answer && { answer }),
        ...(order !== undefined && { order }),
        ...(batchId !== undefined && { batchId }),
      },
    });

    await logAuditEvent({
      adminId: auth.user.id,
      action: 'UPDATE_FAQ',
      entityType: 'FAQ',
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
      { success: false, error: error.message || 'Failed to update FAQ.' },
      { status: 500 }
    );
  }
}

// DELETE: Delete FAQ
export async function DELETE(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json(
        { success: false, error: 'FAQ ID query parameter is required.' },
        { status: 400 }
      );
    }

    const existing = await prisma.fAQ.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { success: false, error: 'FAQ entry not found.' },
        { status: 404 }
      );
    }

    await prisma.fAQ.delete({ where: { id } });

    await logAuditEvent({
      adminId: auth.user.id,
      action: 'DELETE_FAQ',
      entityType: 'FAQ',
      entityId: id,
      oldValues: existing,
    });

    return NextResponse.json({
      success: true,
      message: 'FAQ entry successfully removed.',
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to delete FAQ.' },
      { status: 500 }
    );
  }
}
