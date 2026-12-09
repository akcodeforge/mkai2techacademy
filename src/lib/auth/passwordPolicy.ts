export const ADMIN_PASSWORD_MIN_LENGTH = 12;
export const BCRYPT_MAX_UTF8_BYTES = 72;

export interface PasswordValidationResult {
  valid: boolean;
  error?: string;
}

/**
 * Validates new administrator password against minimum strength and bcrypt 72-byte safety limits
 * without silent truncation.
 */
export function validateNewAdminPassword(params: {
  currentPassword?: string;
  newPassword: string;
  confirmNewPassword: string;
}): PasswordValidationResult {
  const { currentPassword, newPassword, confirmNewPassword } = params;

  if (typeof newPassword !== 'string' || typeof confirmNewPassword !== 'string') {
    return { valid: false, error: 'New password and confirmation must be valid strings.' };
  }

  if (newPassword.length < ADMIN_PASSWORD_MIN_LENGTH) {
    return {
      valid: false,
      error: `New password must be at least ${ADMIN_PASSWORD_MIN_LENGTH} characters long.`,
    };
  }

  if (!newPassword.trim()) {
    return { valid: false, error: 'New password cannot consist solely of whitespace.' };
  }

  // Bcrypt silently ignores bytes after 72 UTF-8 bytes; reject longer passwords explicitly.
  const utf8ByteLength =
    typeof Buffer !== 'undefined'
      ? Buffer.byteLength(newPassword, 'utf8')
      : new TextEncoder().encode(newPassword).length;

  if (utf8ByteLength > BCRYPT_MAX_UTF8_BYTES) {
    return {
      valid: false,
      error: `New password must not exceed ${BCRYPT_MAX_UTF8_BYTES} UTF-8 bytes.`,
    };
  }

  if (newPassword !== confirmNewPassword) {
    return { valid: false, error: 'New password and confirmation do not match.' };
  }

  if (typeof currentPassword === 'string' && currentPassword === newPassword) {
    return { valid: false, error: 'New password must be different from your current password.' };
  }

  return { valid: true };
}
