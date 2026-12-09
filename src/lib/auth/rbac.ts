import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifySessionToken, SESSION_COOKIE_NAME } from '@/lib/auth/session';
import { SessionUser, UserRole } from '@/lib/types';
import prisma from '@/lib/prisma';

export interface AuthContext {
  user: SessionUser;
}

/**
 * Validates a decoded session token user against the database:
 * requires existing record, isActive === true, deletedAt === null, and matching role.
 */
async function validateSessionUserInDb(user: SessionUser | null): Promise<SessionUser | null> {
  if (!user) return null;

  const dbUser = await prisma.user.findUnique({
    where: { id: user.id },
    select: {
      id: true,
      role: true,
      isActive: true,
      deletedAt: true,
      tokenVersion: true,
      mustChangePassword: true,
    },
  });

  if (!dbUser || !dbUser.isActive || dbUser.deletedAt !== null) {
    return null;
  }

  if (dbUser.role !== user.role) {
    return null;
  }

  if (typeof user.tokenVersion !== 'number' || user.tokenVersion !== dbUser.tokenVersion) {
    return null;
  }

  if (
    (dbUser.role === UserRole.SUPER_ADMIN || dbUser.role === UserRole.BATCH_ADMIN) &&
    dbUser.mustChangePassword
  ) {
    return null;
  }

  return user;
}

/**
 * Extracts and verifies the active session user from a NextRequest,
 * enforcing admin 2FA completion and live DB account status.
 */
export async function authenticateRequest(req: NextRequest): Promise<SessionUser | null> {
  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  const user = verifySessionToken(token);
  if (!user) return null;

  if (user.role === UserRole.SUPER_ADMIN || user.role === UserRole.BATCH_ADMIN) {
    // If admin, verify that 2FA was verified in this session
    if (!user.twoFactorVerified) {
      return null;
    }
  }

  return validateSessionUserInDb(user);
}

/**
 * Resolves the active session user from Next.js Server Component cookies,
 * validating signature/expiry and live DB active/deleted/role state so
 * deactivated or stale sessions cannot trigger auth-page redirect loops.
 */
export async function getActiveSessionUser(options?: {
  allowUnverifiedAdmin?: boolean;
}): Promise<SessionUser | null> {
  const cookieStore = cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  const user = verifySessionToken(token);
  if (!user) return null;

  const isAdmin = user.role === UserRole.SUPER_ADMIN || user.role === UserRole.BATCH_ADMIN;
  if (isAdmin && !options?.allowUnverifiedAdmin && !user.twoFactorVerified) {
    return null;
  }

  return validateSessionUserInDb(user);
}

/**
 * Ensures user is authenticated and matches required roles
 */
export async function requireAuth(
  req: NextRequest,
  allowedRoles?: UserRole[]
): Promise<{ user: SessionUser } | NextResponse> {
  const user = await authenticateRequest(req);

  if (!user) {
    return NextResponse.json(
      { error: 'Unauthorized: Valid authentication session required or session timed out.' },
      { status: 401 }
    );
  }

  if (allowedRoles && allowedRoles.length > 0) {
    if (!allowedRoles.includes(user.role)) {
      return NextResponse.json(
        { error: `Forbidden: User role '${user.role}' is not permitted to access this resource.` },
        { status: 403 }
      );
    }
  }

  return { user };
}

/**
 * Checks if an admin has authorization for a specific batch.
 * Super Admins have academy-wide access.
 * Batch Admins must be explicitly assigned via AdminBatchAssignment.
 */
export async function checkBatchScope(userId: string, userRole: UserRole, batchId: string): Promise<boolean> {
  if (userRole === UserRole.SUPER_ADMIN) {
    return true;
  }

  if (userRole !== UserRole.BATCH_ADMIN) {
    return false;
  }

  const assignment = await prisma.adminBatchAssignment.findFirst({
    where: {
      batchId,
      adminProfile: {
        userId,
      },
    },
  });

  return !!assignment;
}

/**
 * Evaluates whether a subject is accessible to an admin who has already passed
 * batch scope verification for `subject.batchId`.
 * If explicit SubjectTeacherAssignment rows exist for this subject, the teacher must
 * be assigned to the subject; otherwise batch assignment suffices.
 */
function matchesSubjectTeacherPolicy(
  userId: string,
  teacherAssignments: Array<{ adminProfile?: { userId?: string } | null }>
): boolean {
  if (!Array.isArray(teacherAssignments) || teacherAssignments.length === 0) {
    return true;
  }
  return teacherAssignments.some((a) => a.adminProfile?.userId === userId);
}

/**
 * Checks if an admin has authorization for a specific subject.
 * Super Admins have academy-wide access.
 * Batch Admins MUST hold a valid AdminBatchAssignment on the subject's batch
 * (subject-level assignments can never bypass batch boundaries or unlock
 * standalone courses without a batch), and must satisfy any SubjectTeacherAssignment.
 */
export async function checkSubjectScope(userId: string, userRole: UserRole, subjectId: string): Promise<boolean> {
  if (userRole === UserRole.SUPER_ADMIN) {
    return true;
  }

  if (userRole !== UserRole.BATCH_ADMIN || !subjectId) {
    return false;
  }

  const subject = await prisma.subject.findUnique({
    where: { id: subjectId },
    select: {
      id: true,
      batchId: true,
      teacherAssignments: {
        select: {
          adminProfile: {
            select: { userId: true },
          },
        },
      },
    },
  });

  if (!subject || !subject.batchId) {
    return false;
  }

  const hasBatchScope = await checkBatchScope(userId, userRole, subject.batchId);
  if (!hasBatchScope) {
    return false;
  }

  return matchesSubjectTeacherPolicy(userId, subject.teacherAssignments || []);
}

/**
 * Checks whether a Batch Admin has access to a course via at least one subject
 * belonging to a batch assigned to that Batch Admin (and permitted by subject assignments).
 * Standalone courses without an assigned batch relationship are strictly denied.
 */
export async function checkCourseScope(userId: string, userRole: UserRole, courseId: string): Promise<boolean> {
  if (userRole === UserRole.SUPER_ADMIN) {
    return true;
  }

  if (userRole !== UserRole.BATCH_ADMIN || !courseId) {
    return false;
  }

  const batchLinkedSubjects = await prisma.subject.findMany({
    where: {
      courseId,
      batchId: { not: null },
      batch: {
        adminAssignments: {
          some: {
            adminProfile: { userId },
          },
        },
      },
    },
    select: {
      id: true,
      teacherAssignments: {
        select: {
          adminProfile: {
            select: { userId: true },
          },
        },
      },
    },
  });

  return batchLinkedSubjects.some((s) => matchesSubjectTeacherPolicy(userId, s.teacherAssignments || []));
}

/**
 * Returns the subset of subject IDs inside a batch or course that a Batch Admin
 * is authorized to view, enforcing both batch assignment and subject assignments.
 */
export async function getAuthorizedSubjectIds(
  userId: string,
  userRole: UserRole,
  scope: { batchId?: string; courseId?: string }
): Promise<Set<string> | null> {
  if (userRole === UserRole.SUPER_ADMIN || userRole === UserRole.STUDENT) {
    return null; // Enrolled students (after entitlement check) and Super Admins see all subjects in scope
  }

  if (userRole !== UserRole.BATCH_ADMIN) {
    return new Set();
  }

  const subjects = await prisma.subject.findMany({
    where: {
      ...(scope.batchId ? { batchId: scope.batchId } : {}),
      ...(scope.courseId ? { courseId: scope.courseId } : {}),
      batchId: scope.batchId ? scope.batchId : { not: null },
      batch: {
        adminAssignments: {
          some: {
            adminProfile: { userId },
          },
        },
      },
    },
    select: {
      id: true,
      teacherAssignments: {
        select: {
          adminProfile: {
            select: { userId: true },
          },
        },
      },
    },
  });

  return new Set(
    subjects
      .filter((s) => matchesSubjectTeacherPolicy(userId, s.teacherAssignments || []))
      .map((s) => s.id)
  );
}

/**
 * Enforces Batch scope in API route handlers
 */
export async function requireBatchAccess(req: NextRequest, batchId: string): Promise<{ user: SessionUser } | NextResponse> {
  const authResult = await requireAuth(req, [UserRole.SUPER_ADMIN, UserRole.BATCH_ADMIN]);
  if (authResult instanceof NextResponse) return authResult;

  const hasAccess = await checkBatchScope(authResult.user.id, authResult.user.role, batchId);
  if (!hasAccess) {
    return NextResponse.json(
      { error: 'Forbidden: You do not have academic assignment permissions for this batch.' },
      { status: 403 }
    );
  }

  return authResult;
}
