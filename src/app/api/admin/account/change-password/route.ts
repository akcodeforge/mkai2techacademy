import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import bcrypt from 'bcryptjs';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';
import { validateNewAdminPassword } from '@/lib/auth/passwordPolicy';
import { logAuditEvent } from '@/lib/audit/auditLogger';
import { createSessionCookie, signSessionToken } from '@/lib/auth/session';
import { resolveClientIp } from '@/lib/auth/clientIp';
import {
  getSecurityStore,
  hashRateLimitIdentifier,
  NO_STORE_HEADERS,
  RateLimitServiceUnavailableError,
  rateLimitExceededResponse,
  rateLimitServiceUnavailableResponse,
  readJsonBodyWithLimit,
  reportAuthSecurityEvent,
} from '@/lib/auth/rateLimit';

const BCRYPT_HASH_COST = 12;
const CHANGE_PWD_WINDOW_SECONDS = 15 * 60;
const CHANGE_PWD_IP_MAX_REQUESTS = 15;
const CHANGE_PWD_ACTOR_MAX_FAILURES = 5;

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN, UserRole.BATCH_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const clientIp = resolveClientIp(req);
    const store = getSecurityStore();

    // 1. IP sliding-window limit (15 requests / 15m)
    const ipLimit = await store.limitSlidingWindow(
      'admin-change-pwd-ip',
      clientIp.bucketId,
      CHANGE_PWD_IP_MAX_REQUESTS,
      CHANGE_PWD_WINDOW_SECONDS
    );
    if (!ipLimit.allowed) {
      await reportAuthSecurityEvent({
        action: 'AUTH_RATE_LIMIT_TRIGGERED',
        endpoint: '/api/admin/account/change-password',
        dedupKey: `change-pwd-ip:${clientIp.bucketId}`,
        adminId: auth.user.id,
        entityType: 'User',
        entityId: auth.user.id,
        auditIp: clientIp.auditIp,
        userAgent: req.headers?.get?.('user-agent'),
        metadata: { scope: 'ip', limit: CHANGE_PWD_IP_MAX_REQUESTS },
        store,
      });
      return rateLimitExceededResponse({
        limit: ipLimit.limit,
        remaining: ipLimit.remaining,
        resetMs: ipLimit.resetMs,
        retryAfterSeconds: ipLimit.retryAfterSeconds,
      });
    }

    // 2. Check actor failed current-password cooldown (5 failed attempts / 15m)
    const actorFailKey = hashRateLimitIdentifier('change-pwd-actor-fail', auth.user.id);
    const actorState = await store.getFailureCounter(actorFailKey, CHANGE_PWD_ACTOR_MAX_FAILURES);
    if (actorState.blocked) {
      return rateLimitExceededResponse({
        limit: CHANGE_PWD_ACTOR_MAX_FAILURES,
        remaining: 0,
        retryAfterSeconds: actorState.retryAfterSeconds,
        message: 'Too many failed password verification attempts. Please try again later.',
      });
    }

    // 3. Body size guard
    const bodyRes = await readJsonBodyWithLimit(req, 4096);
    if (!bodyRes.ok) return bodyRes.response;

    const { currentPassword, newPassword, confirmNewPassword } = bodyRes.data || {};

    if (
      typeof currentPassword !== 'string' ||
      !currentPassword ||
      typeof newPassword !== 'string' ||
      !newPassword ||
      typeof confirmNewPassword !== 'string' ||
      !confirmNewPassword
    ) {
      return NextResponse.json(
        { error: 'Current password, new password, and confirmation are required.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    if (Buffer.byteLength(currentPassword, 'utf8') > 128) {
      return NextResponse.json(
        { error: 'Invalid current password.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const policyCheck = validateNewAdminPassword({
      currentPassword,
      newPassword,
      confirmNewPassword,
    });

    if (!policyCheck.valid) {
      return NextResponse.json(
        { error: policyCheck.error || 'New password does not satisfy security policy.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const user = await prisma.user.findUnique({
      where: { id: auth.user.id },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        avatarUrl: true,
        isActive: true,
        deletedAt: true,
        tokenVersion: true,
        adminProfile: {
          select: {
            id: true,
            phone: true,
          },
        },
      },
    });

    if (!user) {
      return NextResponse.json(
        { error: 'Administrator account not found.' },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    if (!user.isActive || user.deletedAt !== null) {
      return NextResponse.json(
        { error: 'Account is inactive or has been deactivated. Contact Super Administrator.' },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    if (user.role !== UserRole.SUPER_ADMIN && user.role !== UserRole.BATCH_ADMIN) {
      return NextResponse.json(
        { error: 'Account is not authorized for administrative access.' },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const storedPasswordHash = user.adminProfile?.phone;
    if (!user.adminProfile || !storedPasswordHash || !storedPasswordHash.startsWith('$2')) {
      return NextResponse.json(
        { error: 'Administrator password credentials are not configured.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const isCurrentPasswordValid = await bcrypt.compare(currentPassword, storedPasswordHash);
    if (!isCurrentPasswordValid) {
      const fail = await store.incrementFailureCounter(actorFailKey, CHANGE_PWD_WINDOW_SECONDS);
      if (fail.count >= CHANGE_PWD_ACTOR_MAX_FAILURES) {
        await reportAuthSecurityEvent({
          action: 'AUTH_RATE_LIMIT_TRIGGERED',
          endpoint: '/api/admin/account/change-password',
          dedupKey: `change-pwd-actor:${user.id}`,
          adminId: user.id,
          entityType: 'User',
          entityId: user.id,
          auditIp: clientIp.auditIp,
          userAgent: req.headers?.get?.('user-agent'),
          metadata: { scope: 'actor-current-password', failures: fail.count },
          store,
        });
        return rateLimitExceededResponse({
          limit: CHANGE_PWD_ACTOR_MAX_FAILURES,
          remaining: 0,
          retryAfterSeconds: fail.retryAfterSeconds,
          message: 'Too many failed password verification attempts. Please try again later.',
        });
      }
      return NextResponse.json(
        { error: 'Current password is incorrect.' },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    await store.delKey(actorFailKey);

    const newPasswordHash = await bcrypt.hash(newPassword, BCRYPT_HASH_COST);
    const adminProfileId = user.adminProfile.id;

    const updatedTokenVersion = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const updated = await tx.adminProfile.updateMany({
        where: {
          id: adminProfileId,
          userId: user.id,
          phone: storedPasswordHash,
        },
        data: {
          phone: newPasswordHash,
        },
      });

      if (updated.count !== 1) {
        throw new Error('PASSWORD_CHANGE_CONFLICT');
      }

      const updatedUser = await tx.user.update({
        where: { id: user.id },
        data: {
          tokenVersion: { increment: 1 },
          mustChangePassword: false,
        },
        select: { tokenVersion: true },
      });

      await logAuditEvent({
        adminId: user.id,
        action: 'ADMIN_PASSWORD_CHANGED',
        entityType: 'AdminProfile',
        entityId: adminProfileId,
        newValues: {
          rotatedBySelf: true,
          role: user.role,
          sessionsInvalidated: true,
        },
        ipAddress: clientIp.auditIp,
        userAgent: req.headers?.get?.('user-agent'),
        tx,
      });

      return updatedUser.tokenVersion;
    });

    const refreshedToken = signSessionToken({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role as UserRole,
      avatarUrl: user.avatarUrl,
      twoFactorVerified: true,
      tokenVersion: updatedTokenVersion,
    });
    const cookieData = createSessionCookie(refreshedToken);

    const response = NextResponse.json(
      {
        success: true,
        message: 'Administrator password changed successfully.',
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
    response.cookies.set(cookieData.name, cookieData.value, cookieData.options);
    return response;
  } catch (error: any) {
    if (error instanceof RateLimitServiceUnavailableError) {
      console.error('RATE_LIMIT_STORE_UNAVAILABLE');
      return rateLimitServiceUnavailableResponse();
    }
    if (error?.message === 'PASSWORD_CHANGE_CONFLICT') {
      return NextResponse.json(
        { error: 'Password update conflicted with another concurrent change. Please retry.' },
        { status: 409, headers: NO_STORE_HEADERS }
      );
    }
    console.error('Admin Change Password Error');
    return NextResponse.json(
      { error: 'Failed to update password.' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
