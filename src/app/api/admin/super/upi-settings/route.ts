import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';
import { logAuditEvent } from '@/lib/audit/auditLogger';
import { resolveClientIp } from '@/lib/auth/clientIp';

export const dynamic = 'force-dynamic';

const UPI_ID_REGEX = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,32}$/;

/**
 * GET: Retrieve Manual UPI QR payment settings (Super Admin only)
 */
export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  const setting = await prisma.paymentSetting.findUnique({
    where: { id: 'default' },
  });

  return NextResponse.json({
    success: true,
    data: setting || {
      id: 'default',
      isManualUpiEnabled: false,
      upiId: '',
      displayName: 'M KAI² TECH ACADEMY',
      qrImageUrl: null,
      studentInstructions:
        'Scan the QR code or pay via UPI ID for the exact payable amount, then enter your 12-digit UTR / transaction reference number below.',
      supportContact: null,
      updatedBy: null,
      updatedAt: null,
    },
  });
}

/**
 * PUT: Configure Manual UPI QR payment settings (Super Admin only)
 */
export async function PUT(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = await req.json();
    const {
      isManualUpiEnabled,
      upiId,
      displayName,
      qrImageUrl,
      studentInstructions,
      supportContact,
    } = body;

    const cleanUpiId = typeof upiId === 'string' ? upiId.trim() : '';
    const cleanDisplayName = typeof displayName === 'string' ? displayName.trim() : '';
    const cleanQrImageUrl = typeof qrImageUrl === 'string' && qrImageUrl.trim() ? qrImageUrl.trim() : null;
    const cleanInstructions =
      typeof studentInstructions === 'string' && studentInstructions.trim()
        ? studentInstructions.trim()
        : 'Scan the QR code or pay via UPI ID for the exact payable amount, then enter your 12-digit UTR / transaction reference number below.';
    const cleanSupportContact =
      typeof supportContact === 'string' && supportContact.trim() ? supportContact.trim() : null;

    if (isManualUpiEnabled) {
      if (!cleanUpiId || !UPI_ID_REGEX.test(cleanUpiId)) {
        return NextResponse.json(
          { error: 'A valid Academy UPI ID (e.g. academy@okicici) is required when Manual UPI is enabled.' },
          { status: 400 }
        );
      }
      if (!cleanDisplayName) {
        return NextResponse.json(
          { error: 'Academy payment display name is required.' },
          { status: 400 }
        );
      }
      if (!cleanQrImageUrl) {
        return NextResponse.json(
          { error: 'A UPI QR code image is required when Manual UPI is enabled.' },
          { status: 400 }
        );
      }
    }

    if (cleanUpiId && !UPI_ID_REGEX.test(cleanUpiId)) {
      return NextResponse.json(
        { error: 'Invalid UPI ID format. Expected format: handle@bank.' },
        { status: 400 }
      );
    }

    if (
      cleanQrImageUrl &&
      !cleanQrImageUrl.startsWith('data:image/') &&
      !cleanQrImageUrl.startsWith('https://') &&
      !cleanQrImageUrl.startsWith('/')
    ) {
      return NextResponse.json(
        { error: 'QR image must be a valid image data URL, relative path, or HTTPS URL.' },
        { status: 400 }
      );
    }

    const existing = await prisma.paymentSetting.findUnique({ where: { id: 'default' } });

    const updated = await prisma.paymentSetting.upsert({
      where: { id: 'default' },
      create: {
        id: 'default',
        isManualUpiEnabled: Boolean(isManualUpiEnabled),
        upiId: cleanUpiId,
        displayName: cleanDisplayName || 'M KAI² TECH ACADEMY',
        qrImageUrl: cleanQrImageUrl,
        studentInstructions: cleanInstructions,
        supportContact: cleanSupportContact,
        updatedBy: auth.user.id,
      },
      update: {
        isManualUpiEnabled: Boolean(isManualUpiEnabled),
        upiId: cleanUpiId,
        displayName: cleanDisplayName || 'M KAI² TECH ACADEMY',
        qrImageUrl: cleanQrImageUrl,
        studentInstructions: cleanInstructions,
        supportContact: cleanSupportContact,
        updatedBy: auth.user.id,
      },
    });

    await logAuditEvent({
      adminId: auth.user.id,
      action: 'CRITICAL_SETTING_CHANGE_UPI_CONFIG',
      entityType: 'PaymentSetting',
      entityId: updated.id,
      oldValues: existing
        ? {
            isManualUpiEnabled: existing.isManualUpiEnabled,
            upiId: existing.upiId,
            displayName: existing.displayName,
          }
        : null,
      newValues: {
        isManualUpiEnabled: updated.isManualUpiEnabled,
        upiId: updated.upiId,
        displayName: updated.displayName,
        hasQrImage: Boolean(updated.qrImageUrl),
      },
      ipAddress: resolveClientIp(req).auditIp,
      userAgent: req.headers.get('user-agent'),
    });

    return NextResponse.json({
      success: true,
      data: updated,
    });
  } catch (error: any) {
    console.error('Update UPI settings error:', error);
    return NextResponse.json(
      { error: 'Failed to update UPI settings', details: error.message },
      { status: 500 }
    );
  }
}
