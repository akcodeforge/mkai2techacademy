import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';
import { logAuditEvent } from '@/lib/audit/auditLogger';
import { ACADEMY_CONFIG } from '@/lib/config/academyConfig';

export const dynamic = 'force-dynamic';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// GET: Retrieve current academy configuration and verification status (Super Admin only)
export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  return NextResponse.json({
    success: true,
    data: ACADEMY_CONFIG,
  });
}

// PUT: Update academy configuration with strict input validation (Super Admin only)
export async function PUT(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = await req.json();

    if (!body || typeof body !== 'object') {
      return NextResponse.json(
        { success: false, error: 'Request body must be a valid JSON object.' },
        { status: 400 }
      );
    }

    // 1. Validation for Emails
    if (body.emails) {
      const { admissions, support } = body.emails;
      if (admissions !== undefined) {
        if (!admissions || typeof admissions !== 'string' || !admissions.trim()) {
          return NextResponse.json(
            { success: false, error: 'Validation Error: Admissions email cannot be empty.' },
            { status: 400 }
          );
        }
        // Extract plain email without bracketed status tags for syntax checking
        const rawEmail = admissions.split('[')[0].trim();
        if (rawEmail && !EMAIL_REGEX.test(rawEmail)) {
          return NextResponse.json(
            { success: false, error: 'Validation Error: Admissions email must be a valid email format.' },
            { status: 400 }
          );
        }
      }

      if (support !== undefined) {
        if (!support || typeof support !== 'string' || !support.trim()) {
          return NextResponse.json(
            { success: false, error: 'Validation Error: Support email cannot be empty.' },
            { status: 400 }
          );
        }
        const rawEmail = support.split('[')[0].trim();
        if (rawEmail && !EMAIL_REGEX.test(rawEmail)) {
          return NextResponse.json(
            { success: false, error: 'Validation Error: Support email must be a valid email format.' },
            { status: 400 }
          );
        }
      }
    }

    // 2. Validation for Campus Address
    if (body.campusAddress) {
      const { line1, city, state } = body.campusAddress;
      if (line1 !== undefined && (!line1 || typeof line1 !== 'string' || !line1.trim())) {
        return NextResponse.json(
          { success: false, error: 'Validation Error: Campus street address cannot be empty.' },
          { status: 400 }
        );
      }
      if (city !== undefined && (!city || typeof city !== 'string' || !city.trim())) {
        return NextResponse.json(
          { success: false, error: 'Validation Error: Campus city cannot be empty.' },
          { status: 400 }
        );
      }
      if (state !== undefined && (!state || typeof state !== 'string' || !state.trim())) {
        return NextResponse.json(
          { success: false, error: 'Validation Error: Campus state cannot be empty.' },
          { status: 400 }
        );
      }
    }

    // 3. Validation for WhatsApp/Phone
    if (body.phoneWhatsApp) {
      const { rawNumber, isConfigured } = body.phoneWhatsApp;
      if (isConfigured === true) {
        const digitsOnly = (rawNumber || '').replace(/[^0-9]/g, '');
        if (digitsOnly.length < 10) {
          return NextResponse.json(
            { success: false, error: 'Validation Error: Operational WhatsApp number must contain at least 10 valid digits.' },
            { status: 400 }
          );
        }
      }
    }

    // 4. Validation for Final Confirmation Flag
    if (body.isConfirmed === true) {
      // Require real values without placeholder tags
      if (
        ACADEMY_CONFIG.campusAddress.displayAddress.includes('[') ||
        ACADEMY_CONFIG.emails.admissions.includes('[') ||
        !ACADEMY_CONFIG.phoneWhatsApp.isConfigured
      ) {
        // If the update payload itself does not provide the confirmed details, block confirmation
        const hasNewAddress = body.campusAddress?.displayAddress && !body.campusAddress.displayAddress.includes('[');
        const hasNewEmail = body.emails?.admissions && !body.emails.admissions.includes('[');
        const hasNewPhone = body.phoneWhatsApp?.isConfigured === true;

        if (!hasNewAddress && !hasNewEmail && !hasNewPhone) {
          return NextResponse.json(
            {
              success: false,
              error: 'Validation Error: Cannot set isConfirmed=true while contact details contain provisional placeholders.',
            },
            { status: 400 }
          );
        }
      }
    }

    // Apply validated updates
    const oldConfig = JSON.parse(JSON.stringify(ACADEMY_CONFIG));

    if (body.campusAddress) {
      ACADEMY_CONFIG.campusAddress = { ...ACADEMY_CONFIG.campusAddress, ...body.campusAddress };
    }
    if (body.emails) {
      ACADEMY_CONFIG.emails = { ...ACADEMY_CONFIG.emails, ...body.emails };
    }
    if (body.phoneWhatsApp) {
      ACADEMY_CONFIG.phoneWhatsApp = { ...ACADEMY_CONFIG.phoneWhatsApp, ...body.phoneWhatsApp };
    }
    if (body.officeHours) {
      ACADEMY_CONFIG.officeHours = { ...ACADEMY_CONFIG.officeHours, ...body.officeHours };
    }
    if (body.isConfirmed !== undefined) {
      ACADEMY_CONFIG.isConfirmed = Boolean(body.isConfirmed);
    }

    // Record immutable audit event
    await logAuditEvent({
      adminId: auth.user.id,
      action: 'UPDATE_ACADEMY_SETTINGS',
      entityType: 'AcademyConfig',
      entityId: 'global_settings',
      oldValues: oldConfig,
      newValues: ACADEMY_CONFIG,
    });

    return NextResponse.json({
      success: true,
      data: ACADEMY_CONFIG,
      message: 'Academy institutional configuration validated and updated successfully.',
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to update academy settings.' },
      { status: 500 }
    );
  }
}
