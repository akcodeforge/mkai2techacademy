import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';
import { acquireSessionLease, heartbeatSessionLease, releaseSessionLease } from '@/lib/lms/sessionLease';
import { resolveClientIp } from '@/lib/auth/clientIp';

/**
 * POST: Acquire or Heartbeat a video session lease
 */
export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.STUDENT]);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = await req.json();
    const { action, leaseId, deviceFingerprint } = body;

    const ipAddress = resolveClientIp(req).auditIp;
    const userAgent = req.headers.get('user-agent');

    if (action === 'ACQUIRE') {
      if (!deviceFingerprint) {
        return NextResponse.json({ error: 'Device fingerprint is required.' }, { status: 400 });
      }

      const result = await acquireSessionLease(auth.user.id, deviceFingerprint, ipAddress, userAgent);

      if (!result.success && result.conflict) {
        return NextResponse.json(
          {
            conflict: true,
            message: result.message,
          },
          { status: 409 } // 409 Conflict
        );
      }

      return NextResponse.json({ success: true, leaseId: result.leaseId });
    }

    if (action === 'HEARTBEAT') {
      if (!leaseId) {
        return NextResponse.json({ error: 'LeaseId is required for heartbeat.' }, { status: 400 });
      }

      const ok = await heartbeatSessionLease(leaseId, auth.user.id);
      if (!ok) {
        return NextResponse.json({ error: 'Lease expired or invalid.' }, { status: 410 });
      }

      return NextResponse.json({ success: true, message: 'Lease refreshed' });
    }

    if (action === 'RELEASE') {
      if (!leaseId) {
        return NextResponse.json({ error: 'LeaseId is required for release.' }, { status: 400 });
      }

      await releaseSessionLease(leaseId, auth.user.id);
      return NextResponse.json({ success: true, message: 'Lease released' });
    }

    return NextResponse.json({ error: 'Invalid action. Supported: ACQUIRE, HEARTBEAT, RELEASE' }, { status: 400 });
  } catch (error: any) {
    return NextResponse.json({ error: 'Session lease error', details: error.message }, { status: 500 });
  }
}
