import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';
import { restoreEntity } from '@/lib/services/recycleBinService';
import { resolveClientIp } from '@/lib/auth/clientIp';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = await req.json();
    const { recycleBinId } = body;

    if (!recycleBinId) {
      return NextResponse.json(
        { error: 'recycleBinId is required to restore an item.' },
        { status: 400 }
      );
    }

    const result = await restoreEntity(
      recycleBinId,
      auth.user.id,
      resolveClientIp(req).auditIp,
      req.headers.get('user-agent') || 'AdminPortal'
    );

    return NextResponse.json({
      success: true,
      message: 'Item restored successfully from Recycle Bin.',
      restoredEntity: result.restoredEntity,
    });
  } catch (error: any) {
    console.error('Restore error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to restore entity' },
      { status: 400 }
    );
  }
}
