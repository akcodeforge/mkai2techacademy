import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import prisma from '@/lib/prisma';
import { UserRole } from '@/lib/types';
import { validateNewAdminPassword } from '@/lib/auth/passwordPolicy';
import { logAuditEvent } from '@/lib/audit/auditLogger';
import {
  ADMIN_RESET_BCRYPT_COST,
  hashPasswordResetToken,
  isValidResetTokenFormat,
  NO_STORE_HEADERS,
} from '@/lib/auth/adminPasswordReset';
import { resolveClientIp } from '@/lib/auth/clientIp';
import {
  getSecurityStore,
  hashRateLimitIdentifier,
  RateLimitServiceUnavailableError,
  rateLimitExceededResponse,
  rateLimitServiceUnavailableResponse,
  readJsonBodyWithLimit,
  reportAuthSecurityEvent,
} from '@/lib/auth/rateLimit';

const REDEEM_IP_WINDOW_SECONDS = 15 * 60;
const REDEEM_IP_MAX_REQUESTS = 10;
const REDEEM_TOKEN_WINDOW_SECONDS = 20 * 60;
const REDEEM_TOKEN_MAX_FAILURES = 5;

export async function POST(req: NextRequest) {
  try {
    const clientIp = resolveClientIp(req);
    const store = getSecurityStore();

    // 1. IP rate limit (10 requests / 15m)
    const ipLimit = await store.limitSlidingWindow(
      'admin-reset-redeem-ip',
      clientIp.bucketId,
      REDEEM_IP_MAX_REQUESTS,
      REDEEM_IP_WINDOW_SECONDS
    );
    if (!ipLimit.allowed) {
      await reportAuthSecurityEvent({
        action: 'AUTH_RATE_LIMIT_TRIGGERED',
        endpoint: '/api/auth/admin/reset-password',
        dedupKey: `redeem-ip:${clientIp.bucketId}`,
        auditIp: clientIp.auditIp,
        userAgent: req.headers?.get?.('user-agent'),
        metadata: { scope: 'ip', limit: REDEEM_IP_MAX_REQUESTS },
        store,
      });
      return rateLimitExceededResponse({
        limit: ipLimit.limit,
        remaining: ipLimit.remaining,
        resetMs: ipLimit.resetMs,
        retryAfterSeconds: ipLimit.retryAfterSeconds,
      });
    }

    // 2. Body size limit before hashing/DB lookup
    const bodyRes = await readJsonBodyWithLimit(req, 8192);
    if (!bodyRes.ok) return bodyRes.response;

    const { token, newPassword, confirmNewPassword } = bodyRes.data || {};
    if (!isValidResetTokenFormat(token)) {
      return NextResponse.json(
        { error: 'Invalid or missing password reset token.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const cleanToken = token.trim();
    const tokenHash = hashPasswordResetToken(cleanToken);
    const tokenFailKey = hashRateLimitIdentifier('reset-redeem-token-fail', tokenHash);

    // 3. Token-specific failed-attempt bucket (5 attempts / 20m)
    const tokenFailState = await store.getFailureCounter(tokenFailKey, REDEEM_TOKEN_MAX_FAILURES);
    if (tokenFailState.blocked) {
      return rateLimitExceededResponse({
        limit: REDEEM_TOKEN_MAX_FAILURES,
        remaining: 0,
        retryAfterSeconds: tokenFailState.retryAfterSeconds,
        message: 'Too many invalid attempts for this reset token. Request a new token.',
      });
    }

    const policyCheck = validateNewAdminPassword({
      newPassword,
      confirmNewPassword,
    });

    if (!policyCheck.valid) {
      return NextResponse.json(
        { error: policyCheck.error || 'New password does not satisfy security policy.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const existingRecord = await prisma.adminPasswordResetToken.findUnique({
      where: { tokenHash },
      select: {
        id: true,
        userId: true,
        expiresAt: true,
        usedAt: true,
        user: {
          select: {
            id: true,
            email: true,
            role: true,
            isActive: true,
            deletedAt: true,
            adminProfile: {
              select: {
                id: true,
                phone: true,
              },
            },
          },
        },
      },
    });

    const now = new Date();
    if (!existingRecord || existingRecord.usedAt !== null || existingRecord.expiresAt <= now) {
      const fail = await store.incrementFailureCounter(tokenFailKey, REDEEM_TOKEN_WINDOW_SECONDS);
      if (fail.count >= REDEEM_TOKEN_MAX_FAILURES) {
        return rateLimitExceededResponse({
          limit: REDEEM_TOKEN_MAX_FAILURES,
          remaining: 0,
          retryAfterSeconds: fail.retryAfterSeconds,
          message: 'Too many invalid attempts for this reset token. Request a new token.',
        });
      }
      return NextResponse.json(
        { error: 'Password reset token is invalid, expired, or has already been used.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const target = existingRecord.user;
    if (
      !target ||
      !target.isActive ||
      target.deletedAt !== null ||
      target.role !== UserRole.BATCH_ADMIN ||
      !target.adminProfile
    ) {
      await store.incrementFailureCounter(tokenFailKey, REDEEM_TOKEN_WINDOW_SECONDS);
      return NextResponse.json(
        { error: 'Target administrator account is not eligible for password reset.' },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const existingHash = target.adminProfile.phone;
    if (existingHash && existingHash.startsWith('$2')) {
      const matchesOldPassword = await bcrypt.compare(newPassword, existingHash);
      if (matchesOldPassword) {
        return NextResponse.json(
          { error: 'New password must be different from your previous password.' },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }
    }

    const newPasswordHash = await bcrypt.hash(newPassword, ADMIN_RESET_BCRYPT_COST);

    await prisma.$transaction(async (tx) => {
      const txNow = new Date();
      const consumed = await tx.adminPasswordResetToken.updateMany({
        where: {
          id: existingRecord.id,
          tokenHash,
          usedAt: null,
          expiresAt: { gt: txNow },
        },
        data: {
          usedAt: txNow,
        },
      });

      if (consumed.count !== 1) {
        throw new Error('RESET_TOKEN_ALREADY_CONSUMED_OR_EXPIRED');
      }

      const txUser = await tx.user.findUnique({
        where: { id: target.id },
        select: {
          id: true,
          email: true,
          role: true,
          isActive: true,
          deletedAt: true,
          adminProfile: { select: { id: true } },
        },
      });

      if (
        !txUser ||
        !txUser.isActive ||
        txUser.deletedAt !== null ||
        txUser.role !== UserRole.BATCH_ADMIN ||
        !txUser.adminProfile
      ) {
        throw new Error('RESET_TARGET_NOT_ELIGIBLE');
      }

      await tx.adminProfile.update({
        where: { id: txUser.adminProfile.id },
        data: {
          phone: newPasswordHash,
        },
      });

      await tx.user.update({
        where: { id: txUser.id },
        data: {
          mustChangePassword: false,
          tokenVersion: { increment: 1 },
        },
      });

      await tx.adminPasswordResetToken.updateMany({
        where: {
          userId: txUser.id,
          usedAt: null,
          expiresAt: { gt: txNow },
        },
        data: {
          expiresAt: new Date(txNow.getTime() - 1000),
        },
      });

      await logAuditEvent({
        adminId: txUser.id,
        action: 'ADMIN_PASSWORD_RESET_COMPLETED',
        entityType: 'User',
        entityId: txUser.id,
        newValues: {
          targetAdminId: txUser.id,
          role: txUser.role,
          mustChangePassword: false,
          sessionsInvalidated: true,
          requiresFreshLoginAnd2FA: true,
        },
        ipAddress: clientIp.auditIp,
        userAgent: req.headers?.get?.('user-agent'),
        tx,
      });
    });

    await store.delKey(tokenFailKey);

    return NextResponse.json(
      {
        success: true,
        requiresLogin: true,
        message:
          'Administrator password has been reset. Please sign in at /admin/login with your new password and complete Two-Factor Authentication.',
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error: any) {
    if (error instanceof RateLimitServiceUnavailableError) {
      console.error('RATE_LIMIT_STORE_UNAVAILABLE');
      return rateLimitServiceUnavailableResponse();
    }
    if (error?.message === 'RESET_TOKEN_ALREADY_CONSUMED_OR_EXPIRED') {
      return NextResponse.json(
        { error: 'Password reset token is invalid, expired, or has already been used.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }
    if (error?.message === 'RESET_TARGET_NOT_ELIGIBLE') {
      return NextResponse.json(
        { error: 'Target administrator account is not eligible for password reset.' },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }
    console.error('Admin Password Reset Redemption Error');
    return NextResponse.json(
      { error: 'Failed to complete password reset.' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
