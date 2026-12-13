import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';
import { logAuditEvent } from '@/lib/audit/auditLogger';
import { resolveClientIp } from '@/lib/auth/clientIp';

export const dynamic = 'force-dynamic';

const ALLOWED_KEYS = new Set([
  'home_hero',
  'about_page',
  'contact_page',
  'footer',
  'policy_privacy',
  'policy_refund',
  'policy_terms',
]);

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const sections = await prisma.siteContentSection.findMany({
      orderBy: { key: 'asc' },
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

    const key = typeof body.key === 'string' ? body.key.trim() : '';
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const isPublished = typeof body.isPublished === 'boolean' ? body.isPublished : true;
    const content = body.content && typeof body.content === 'object' ? body.content : null;

    if (!ALLOWED_KEYS.has(key)) {
      return NextResponse.json({ error: 'Unsupported site content section key.' }, { status: 400 });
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
