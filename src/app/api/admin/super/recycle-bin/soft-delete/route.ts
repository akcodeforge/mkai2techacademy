import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';
import { softDeleteEntity } from '@/lib/services/recycleBinService';
import { resolveClientIp } from '@/lib/auth/clientIp';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = await req.json();
    const { entityType, entityId } = body;

    if (!entityType || !entityId) {
      return NextResponse.json(
        { error: 'entityType and entityId are required.' },
        { status: 400 }
      );
    }

    const item = await softDeleteEntity({
      entityType,
      entityId,
      adminId: auth.user.id,
      ipAddress: resolveClientIp(req).auditIp,
      userAgent: req.headers.get('user-agent') || 'AdminPortal',
    });

    return NextResponse.json({
      success: true,
      message: `${entityType} moved to Recycle Bin with 30-day retention window.`,
      recycleBinItem: item,
    });
  } catch (error: any) {
    console.error('Soft delete error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to soft delete entity' },
      { status: 400 }
    );
  }
}
