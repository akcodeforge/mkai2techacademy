import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';
import { logAuditEvent } from '@/lib/audit/auditLogger';
import { resolveClientIp } from '@/lib/auth/clientIp';
import { ACADEMY_CONFIG } from '@/lib/config/academyConfig';

export const dynamic = 'force-dynamic';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const row = await prisma.platformSetting.findUnique({ where: { id: 'default' } });
    const data = row
      ? {
          academyName: row.academyName,
          logoUrl: row.logoUrl || '',
          emails: {
            admissions: row.admissionsEmail || ACADEMY_CONFIG.emails.admissions,
            support: row.supportEmail || ACADEMY_CONFIG.emails.support,
          },
          campusAddress: row.campusAddress || ACADEMY_CONFIG.campusAddress,
          phoneWhatsApp: row.phoneWhatsApp || ACADEMY_CONFIG.phoneWhatsApp,
          officeHours: row.officeHours || ACADEMY_CONFIG.officeHours,
          socialLinks: row.socialLinks || {},
          featureFlags: row.featureFlags || {},
          isPersistent: true,
        }
      : {
          academyName: 'M KAI² TECH ACADEMY',
          logoUrl: '',
          ...ACADEMY_CONFIG,
          socialLinks: {},
          featureFlags: {},
          isPersistent: false,
        };

    return NextResponse.json({ success: true, data });
  } catch (error) {
    console.error('Load platform settings error:', error);
    return NextResponse.json({ success: false, error: 'Failed to load platform settings.' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = (await req.json().catch(() => null)) as Record<string, any> | null;
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ success: false, error: 'Invalid request body.' }, { status: 400 });
    }

    const academyName = typeof body.academyName === 'string' && body.academyName.trim()
      ? body.academyName.trim()
      : 'M KAI² TECH ACADEMY';
    const logoUrl = typeof body.logoUrl === 'string' && body.logoUrl.trim() ? body.logoUrl.trim() : null;
    const admissionsEmail = typeof body.emails?.admissions === 'string' ? body.emails.admissions.trim() : '';
    const supportEmail = typeof body.emails?.support === 'string' ? body.emails.support.trim() : '';
    const phoneWhatsApp = typeof body.phoneWhatsApp === 'string' ? body.phoneWhatsApp.trim() : '';
    const officeHours = typeof body.officeHours === 'string' ? body.officeHours.trim() : '';

    if (admissionsEmail && !EMAIL_REGEX.test(admissionsEmail.split('[')[0].trim())) {
      return NextResponse.json({ success: false, error: 'Admissions email must be valid.' }, { status: 400 });
    }
    if (supportEmail && !EMAIL_REGEX.test(supportEmail.split('[')[0].trim())) {
      return NextResponse.json({ success: false, error: 'Support email must be valid.' }, { status: 400 });
    }

    const ip = resolveClientIp(req);
    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.platformSetting.upsert({
        where: { id: 'default' },
        update: {
          academyName,
          logoUrl,
          admissionsEmail,
          supportEmail,
          phoneWhatsApp,
          campusAddress: body.campusAddress ?? undefined,
          officeHours,
          socialLinks: body.socialLinks ?? undefined,
          featureFlags: body.featureFlags ?? undefined,
        },
        create: {
          id: 'default',
          academyName,
          logoUrl,
          admissionsEmail,
          supportEmail,
          phoneWhatsApp,
          campusAddress: body.campusAddress ?? ACADEMY_CONFIG.campusAddress,
          officeHours,
          socialLinks: body.socialLinks ?? {},
          featureFlags: body.featureFlags ?? {},
        },
      });

      await logAuditEvent({
        adminId: auth.user.id,
        action: 'PLATFORM_SETTINGS_UPDATED',
        entityType: 'PlatformSetting',
        entityId: 'default',
        newValues: { academyName, admissionsEmail, supportEmail, phoneWhatsApp },
        ipAddress: ip.auditIp,
        userAgent: req.headers.get('user-agent'),
        tx,
      });

      return row;
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    console.error('Update platform settings error:', error);
    return NextResponse.json({ success: false, error: 'Failed to update platform settings.' }, { status: 500 });
  }
}
