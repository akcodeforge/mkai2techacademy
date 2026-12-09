import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';
import { getAuditLogs } from '@/lib/audit/auditLogger';

/**
 * GET: Retrieve audit logs (Super Admin exclusive)
 */
export async function GET(req: NextRequest) {
  // Enforces that ONLY Super Admins can access audit logs
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const url = new URL(req.url);
    const limit = parseInt(url.searchParams.get('limit') || '50', 10);
    const offset = parseInt(url.searchParams.get('offset') || '0', 10);

    const logs = await getAuditLogs(auth.user.role, limit, offset);

    return NextResponse.json({
      success: true,
      logs,
      count: logs.length,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 403 });
  }
}
