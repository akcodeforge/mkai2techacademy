import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const items = await prisma.recycleBinItem.findMany({
      orderBy: { deletedAt: 'desc' },
    });

    const now = new Date();
    const itemsWithMeta = items.map((item) => {
      const msLeft = item.expiresAt.getTime() - now.getTime();
      const daysRemaining = Math.max(0, Math.ceil(msLeft / (1000 * 60 * 60 * 24)));
      let parsedSnapshot: Record<string, any> = {};
      try {
        parsedSnapshot =
          typeof item.snapshot === 'string'
            ? JSON.parse(item.snapshot)
            : ((item.snapshot as Record<string, any>) || {});
      } catch {
        parsedSnapshot = {};
      }

      return {
        id: item.id,
        entityType: item.entityType,
        entityId: item.entityId,
        title: parsedSnapshot.title || parsedSnapshot.name || parsedSnapshot.subject || item.entityId,
        deletedBy: item.deletedBy,
        deletedAt: item.deletedAt,
        expiresAt: item.expiresAt,
        daysRemaining,
        snapshot: parsedSnapshot,
      };
    });

    return NextResponse.json({
      success: true,
      count: itemsWithMeta.length,
      items: itemsWithMeta,
    });
  } catch (error: any) {
    console.error('Recycle bin list error:', error);
    return NextResponse.json(
      { error: 'Failed to retrieve recycle bin items', details: error.message },
      { status: 500 }
    );
  }
}
