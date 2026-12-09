import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';

export const dynamic = 'force-dynamic';

/**
 * GET: Public read-only Manual UPI QR checkout configuration.
 * Exposes only student-facing display fields (no admin audit metadata).
 */
export async function GET() {
  try {
    const setting = await prisma.paymentSetting.findUnique({
      where: { id: 'default' },
      select: {
        isManualUpiEnabled: true,
        upiId: true,
        displayName: true,
        qrImageUrl: true,
        studentInstructions: true,
        supportContact: true,
      },
    });

    if (!setting) {
      return NextResponse.json({
        success: true,
        data: {
          isManualUpiEnabled: false,
          upiId: '',
          displayName: 'M KAI² TECH ACADEMY',
          qrImageUrl: null,
          studentInstructions:
            'Manual UPI payment is currently being configured by Academy administration.',
          supportContact: null,
        },
      });
    }

    return NextResponse.json({
      success: true,
      data: setting,
    });
  } catch (error: any) {
    console.error('Public payment config error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to load payment configuration.' },
      { status: 500 }
    );
  }
}
