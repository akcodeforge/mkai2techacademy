import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';
import { purgeRecycleBinItem } from '@/lib/services/recycleBinService';
import { resolveClientIp } from '@/lib/auth/clientIp';

export const dynamic = 'force-dynamic';

export async function DELETE(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const { searchParams } = new URL(req.url);
    const recycleBinId = searchParams.get('id');

    if (!recycleBinId) {
      return NextResponse.json(
        { error: 'id query parameter is required to permanently purge an item.' },
        { status: 400 }
      );
    }

    await purgeRecycleBinItem(
      recycleBinId,
      auth.user.id,
      resolveClientIp(req).auditIp,
      req.headers.get('user-agent') || 'AdminPortal'
    );

    return NextResponse.json({
      success: true,
      message: 'Item permanently purged from system records.',
    });
  } catch (error: any) {
    console.error('Purge error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to purge item' },
      { status: 400 }
    );
  }
}
