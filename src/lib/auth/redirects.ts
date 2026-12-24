import { UserRole } from '@/lib/types';

export interface RedirectSessionShape {
  role: UserRole | string;
  twoFactorVerified?: boolean;
}

/**
 * Resolves the safe post-authentication workspace destination for a validated active session.
 * Never returns non-existent routes or bypasses mandatory admin 2FA verification.
 */
export function getPostAuthDestination(user: RedirectSessionShape | null | undefined): string | null {
  if (!user) return null;

  if (user.role === UserRole.SUPER_ADMIN) {
    return user.twoFactorVerified ? '/admin/analytics' : '/admin/login?requires2fa=true';
  }

  if (user.role === UserRole.BATCH_ADMIN) {
    return user.twoFactorVerified ? '/admin/my-batches' : '/admin/login?requires2fa=true';
  }

  if (user.role === UserRole.STUDENT) {
    return '/student/dashboard';
  }

  return null;
}
