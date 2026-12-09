import prisma from '@/lib/prisma';

const LEASE_INACTIVITY_TIMEOUT_MS = 15 * 60 * 1000; // 15 minutes

export interface LeaseResult {
  success: boolean;
  leaseId?: string;
  conflict?: boolean;
  message?: string;
}

/**
 * Attempts to acquire an exclusive video session lease for a student
 */
export async function acquireSessionLease(
  userId: string,
  deviceFingerprint: string,
  ipAddress?: string | null,
  userAgent?: string | null
): Promise<LeaseResult> {
  const now = new Date();

  // Find any currently active lease for this student
  const activeLease = await prisma.sessionLease.findFirst({
    where: {
      userId,
      isActive: true,
    },
    orderBy: { lastHeartbeat: 'desc' },
  });

  if (activeLease) {
    const timeSinceLastHeartbeat = now.getTime() - activeLease.lastHeartbeat.getTime();

    // Check if the existing lease has gone stale (> 15 minutes)
    if (timeSinceLastHeartbeat > LEASE_INACTIVITY_TIMEOUT_MS) {
      // Deactivate stale lease
      await prisma.sessionLease.update({
        where: { id: activeLease.id },
        data: { isActive: false },
      });
    } else {
      // The lease is active. Is it the SAME device/browser?
      if (activeLease.deviceFingerprint === deviceFingerprint) {
        // Refresh same device lease
        const updated = await prisma.sessionLease.update({
          where: { id: activeLease.id },
          data: {
            lastHeartbeat: now,
            expiresAt: new Date(now.getTime() + LEASE_INACTIVITY_TIMEOUT_MS),
          },
        });
        return { success: true, leaseId: updated.id };
      }

      // Conflict: Different device is attempting to play video simultaneously!
      return {
        success: false,
        conflict: true,
        message: 'Active video session detected on another device. Only one active stream is permitted per student account. Please close the other session or wait 15 minutes for it to expire.',
      };
    }
  }

  // Create new active lease
  const newLease = await prisma.sessionLease.create({
    data: {
      userId,
      deviceFingerprint,
      ipAddress: ipAddress || null,
      userAgent: userAgent || null,
      lastHeartbeat: now,
      expiresAt: new Date(now.getTime() + LEASE_INACTIVITY_TIMEOUT_MS),
      isActive: true,
    },
  });

  return { success: true, leaseId: newLease.id };
}

/**
 * Updates a session lease heartbeat, keeping it alive while student watches
 */
export async function heartbeatSessionLease(leaseId: string, userId: string): Promise<boolean> {
  const now = new Date();
  const lease = await prisma.sessionLease.findUnique({
    where: { id: leaseId },
  });

  if (!lease || !lease.isActive || lease.userId !== userId) {
    return false;
  }

  await prisma.sessionLease.update({
    where: { id: leaseId },
    data: {
      lastHeartbeat: now,
      expiresAt: new Date(now.getTime() + LEASE_INACTIVITY_TIMEOUT_MS),
    },
  });

  return true;
}

/**
 * Releases a video session lease on player close or navigation
 */
export async function releaseSessionLease(leaseId: string, userId: string): Promise<boolean> {
  const lease = await prisma.sessionLease.findUnique({
    where: { id: leaseId },
  });

  if (!lease || lease.userId !== userId) {
    return false;
  }

  await prisma.sessionLease.update({
    where: { id: leaseId },
    data: { isActive: false },
  });

  return true;
}
