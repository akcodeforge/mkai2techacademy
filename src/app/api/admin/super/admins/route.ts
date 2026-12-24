import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';
import { logAuditEvent } from '@/lib/audit/auditLogger';
import { resolveClientIp } from '@/lib/auth/clientIp';

export const dynamic = 'force-dynamic';

/**
 * GET: Minimal Super Admin directory of active non-deleted administrators
 * for controlled 2FA recovery reset selection. Never returns passwords, secrets, or recovery codes.
 */
export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  const admins = await prisma.user.findMany({
    where: {
      role: { in: [UserRole.SUPER_ADMIN, UserRole.BATCH_ADMIN] },
      isActive: true,
      deletedAt: null,
    },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      twoFactorEnabled: true,
      mustChangePassword: true,
    },
    orderBy: [{ role: 'asc' }, { email: 'asc' }],
  });

  return NextResponse.json({
    success: true,
    admins: admins.map((a) => ({
      ...a,
      isSelf: a.id === auth.user.id,
    })),
  });
}

/**
 * POST: Create a new BATCH_ADMIN or SUPER_ADMIN account with mandatory password change on first login.
 */
export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ success: false, error: 'Invalid JSON request body.' }, { status: 400 });
    }

    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const temporaryPassword = typeof body.temporaryPassword === 'string' ? body.temporaryPassword : '';
    const requestedRole = typeof body.role === 'string' ? body.role.trim().toUpperCase() : UserRole.BATCH_ADMIN;
    if (requestedRole !== UserRole.BATCH_ADMIN && requestedRole !== UserRole.SUPER_ADMIN) {
      return NextResponse.json({ success: false, error: 'role must be BATCH_ADMIN or SUPER_ADMIN.' }, { status: 400 });
    }
    const role = requestedRole as UserRole;
    const batchIds =
      role === UserRole.BATCH_ADMIN && Array.isArray(body.batchIds)
        ? Array.from(new Set(body.batchIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0).map((id) => id.trim())))
        : [];

    if (!name || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ success: false, error: 'Valid name and email are required.' }, { status: 400 });
    }
    if (temporaryPassword.length < 12) {
      return NextResponse.json(
        { success: false, error: 'temporaryPassword must be at least 12 characters.' },
        { status: 400 }
      );
    }

    const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (existing) {
      return NextResponse.json({ success: false, error: 'An account with this email already exists.' }, { status: 409 });
    }

    const passwordHash = await bcrypt.hash(temporaryPassword, 12);
    const clientIp = resolveClientIp(req);

    const created = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          name,
          email,
          role,
          isActive: true,
          mustChangePassword: true,
          twoFactorEnabled: false,
          adminProfile: {
            create: {
              phone: passwordHash,
              batchAssignments: batchIds.length > 0 ? { create: batchIds.map((batchId) => ({ batchId })) } : undefined,
            },
          },
        },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          isActive: true,
          mustChangePassword: true,
          twoFactorEnabled: true,
        },
      });

      await logAuditEvent({
        adminId: auth.user.id,
        action: role === UserRole.SUPER_ADMIN ? 'CREATE_SUPER_ADMIN' : 'CREATE_BATCH_ADMIN',
        entityType: 'User',
        entityId: user.id,
        newValues: { id: user.id, email: user.email, role: user.role, batchIds },
        ipAddress: clientIp.auditIp,
        userAgent: req.headers?.get?.('user-agent') ?? null,
        tx,
      });

      return user;
    });

    return NextResponse.json({ success: true, admin: created }, { status: 201 });
  } catch (error) {
    console.error('Create batch admin error:', error);
    return NextResponse.json({ success: false, error: 'Failed to create Batch Administrator.' }, { status: 500 });
  }
}
