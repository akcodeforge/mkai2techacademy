import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';
import { logAuditEvent } from '@/lib/audit/auditLogger';
import { resolveClientIp } from '@/lib/auth/clientIp';
import { CORE_SECTION_KEYS } from '@/lib/cms/sectionTypes';

export const dynamic = 'force-dynamic';

const SECTION_KEY_REGEX = /^[a-z0-9][a-z0-9_-]{1,63}$/;

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const sections = await prisma.siteContentSection.findMany({
      orderBy: { key: 'asc' },
    });

    sections.sort((a, b) => {
      const contentA = a.content && typeof a.content === 'object' ? (a.content as Record<string, any>) : {};
      const contentB = b.content && typeof b.content === 'object' ? (b.content as Record<string, any>) : {};
      const orderA = typeof contentA.order === 'number' ? contentA.order : 999;
      const orderB = typeof contentB.order === 'number' ? contentB.order : 999;
      if (orderA !== orderB) return orderA - orderB;
      return a.key.localeCompare(b.key);
    });

    return NextResponse.json({ success: true, sections });
  } catch (error) {
    console.error('Fetch site content sections error:', error);
    return NextResponse.json({ error: 'Failed to load site content sections.' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = (await req.json().catch(() => null)) as Record<string, any> | null;
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const key = typeof body.key === 'string' ? body.key.trim().toLowerCase() : '';
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const isPublished = typeof body.isPublished === 'boolean' ? body.isPublished : true;
    const content = body.content && typeof body.content === 'object' && !Array.isArray(body.content)
      ? body.content
      : null;

    if (!key || !SECTION_KEY_REGEX.test(key)) {
      return NextResponse.json(
        { error: 'Section key must be 2-64 chars using lowercase letters, numbers, hyphens, or underscores.' },
        { status: 400 }
      );
    }
    if (!title) {
      return NextResponse.json({ error: 'Section title is required.' }, { status: 400 });
    }
    if (!content) {
      return NextResponse.json({ error: 'Section content must be a JSON object.' }, { status: 400 });
    }

    const ip = resolveClientIp(req);
    const section = await prisma.$transaction(async (tx) => {
      const saved = await tx.siteContentSection.upsert({
        where: { key },
        update: { title, content, isPublished },
        create: { key, title, content, isPublished },
      });

      await logAuditEvent({
        adminId: auth.user.id,
        action: 'CMS_SECTION_UPDATED',
        entityType: 'SiteContentSection',
        entityId: saved.id,
        newValues: { key, title, isPublished },
        ipAddress: ip.auditIp,
        userAgent: req.headers.get('user-agent'),
        tx,
      });

      return saved;
    });

    return NextResponse.json({ success: true, section });
  } catch (error) {
    console.error('Update site content section error:', error);
    return NextResponse.json({ error: 'Failed to save site content section.' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const key = req.nextUrl.searchParams.get('key')?.trim().toLowerCase() || '';
    if (!key || !SECTION_KEY_REGEX.test(key)) {
      return NextResponse.json({ error: 'A valid section key is required.' }, { status: 400 });
    }

    if (CORE_SECTION_KEYS.has(key)) {
      return NextResponse.json(
        { error: 'Core system sections cannot be deleted. You may unpublish or edit them instead.' },
        { status: 400 }
      );
    }

    const existing = await prisma.siteContentSection.findUnique({ where: { key } });
    if (!existing) {
      return NextResponse.json({ error: 'Section not found.' }, { status: 404 });
    }

    const ip = resolveClientIp(req);
    await prisma.$transaction(async (tx) => {
      await tx.siteContentSection.delete({ where: { key } });

      await logAuditEvent({
        adminId: auth.user.id,
        action: 'CMS_SECTION_DELETED',
        entityType: 'SiteContentSection',
        entityId: existing.id,
        oldValues: { key: existing.key, title: existing.title },
        ipAddress: ip.auditIp,
        userAgent: req.headers.get('user-agent'),
        tx,
      });
    });

    return NextResponse.json({ success: true, deletedKey: key });
  } catch (error) {
    console.error('Delete site content section error:', error);
    return NextResponse.json({ error: 'Failed to delete site content section.' }, { status: 500 });
  }
}
