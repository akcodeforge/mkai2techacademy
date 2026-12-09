export type LeaseAcquireResult =
  | { status: 'active'; leaseId: string }
  | { status: 'conflict'; message: string }
  | { status: 'error'; error: string };

export interface LeaseHeartbeatResult {
  ok: boolean;
  expired?: boolean;
  error?: string;
}

/**
 * Acquires a single-device video playback session lease using the uppercase API contract.
 */
export async function requestAcquireLease(
  deviceFingerprint: string,
  fetchImpl: typeof fetch = fetch
): Promise<LeaseAcquireResult> {
  try {
    const res = await fetchImpl('/api/lms/session-lease', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'ACQUIRE',
        deviceFingerprint,
      }),
    });

    const json = await res.json().catch(() => ({}));

    if (res.status === 409) {
      return {
        status: 'conflict',
        message:
          json.message ||
          json.error ||
          'Single-Device Playback Active: Another device is streaming on your account.',
      };
    }

    if (!res.ok || !json.leaseId) {
      return {
        status: 'error',
        error:
          json.error ||
          json.message ||
          `Unable to establish secure playback session (HTTP ${res.status}).`,
      };
    }

    return { status: 'active', leaseId: json.leaseId };
  } catch (err: any) {
    return {
      status: 'error',
      error: err?.message || 'Network error while verifying playback session lease.',
    };
  }
}

/**
 * Extends an active video playback session lease; fails closed if expired or rejected.
 */
export async function requestHeartbeatLease(
  leaseId: string,
  fetchImpl: typeof fetch = fetch
): Promise<LeaseHeartbeatResult> {
  try {
    const res = await fetchImpl('/api/lms/session-lease', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'HEARTBEAT',
        leaseId,
      }),
    });

    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      return {
        ok: false,
        expired: res.status === 410,
        error: json.error || json.message || 'Playback session lease is no longer active.',
      };
    }

    return { ok: true };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.message || 'Lost connection while renewing playback session lease.',
    };
  }
}

/**
 * Releases an active video playback session lease on exit.
 */
export async function requestReleaseLease(
  leaseId: string,
  fetchImpl: typeof fetch = fetch
): Promise<void> {
  try {
    await fetchImpl('/api/lms/session-lease', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({
        action: 'RELEASE',
        leaseId,
      }),
    });
  } catch {
    // Best-effort cleanup on unmount
  }
}
