# M KAI² TECH ACADEMY — Controlled Seeded Admin Credential Rotation & Legacy 2FA Transition Runbook

> **Scope & Safety Notice:** This runbook documents the manual, administrator-by-administrator procedure for transitioning legacy seeded administrator accounts from initial seeded passwords, legacy plaintext TOTP secrets, and legacy recovery codes to personally rotated passwords, AES-256-GCM encrypted (`enc:v1:`) TOTP secrets, and freshly regenerated bcrypt-hashed backup recovery codes.
> **Never execute bulk rotations automatically, and never record real passwords, hashes, TOTP secrets, recovery codes, encryption keys, or session tokens in this document or in logs.**

---

## 1. Operational Guardrails (Read Before Starting)

- **No Shared Credentials:** Administrators must never share passwords, TOTP secrets, or backup recovery codes with any other administrator (including a `SUPER_ADMIN`).
- **Separate Operations:** Password rotation (`POST /api/admin/account/change-password`) and 2FA reset (`POST /api/admin/super/admins/[id]/reset-auth`) are separate, independent operations.
- **Reset Scope:** The Super Admin reset endpoint clears **only** `twoFactorEnabled` (`false`), `twoFactorSecret` (`null`), and `recoveryCodes` (`[]`). It does **not** change the target administrator's password, `role`, `isActive` status, or `deletedAt` state.
- **No Auto-Login on Reset:** A Super Admin 2FA reset does **not** issue an authenticated session cookie or token for the target administrator. The target must sign in independently with their own password.
- **Legacy Plaintext TOTP Rejection:** Legacy plaintext base32 values in `User.twoFactorSecret` cannot verify on `/admin/login` (`POST /api/auth/admin/2fa/verify`) or `/api/admin/account/recovery-codes/regenerate`. Both endpoints call `decryptTotpSecret(...)`, which fails closed when the value lacks the `enc:v1:` AES-256-GCM format.
- **Mandatory Re-Enrollment:** After any Super Admin 2FA reset, the target administrator must complete fresh first-time `2FA_SETUP` on next login before any admin API/page session is granted.
- **One Account at a Time:** Complete and verify all steps (including fresh login verification) for one administrator before moving to the next. Never perform bulk rotation.

---

## 2. Pre-Transition Access Paths (Legacy Account Scenarios)

Because `authenticateRequest` and `requireAuth` require a completed `twoFactorVerified: true` admin session, how an administrator with a legacy plaintext `twoFactorSecret` enters the workflow depends on their recovery state:

1. **Scenario A — Account can still complete `2FA_CHALLENGE` (e.g., possesses an unused valid recovery code or Email OTP):**
   - Administrator signs in via `/admin/login` using their password and completes `2FA_CHALLENGE` (via single-use recovery code if legacy plaintext TOTP fails).
   - Once inside `/admin`, they change their password first via **Change Password** (`POST /api/admin/account/change-password`).
   - Note: They still cannot regenerate recovery codes until their legacy plaintext `twoFactorSecret` is reset and re-enrolled in `enc:v1:` format, because `POST /api/admin/account/recovery-codes/regenerate` requires verifying a live TOTP against a decrypted `enc:v1:` secret.
2. **Scenario B — Account is blocked at `2FA_CHALLENGE` (legacy plaintext TOTP secret fails decryption and no usable recovery code exists):**
   - Because `requireAuth` blocks access to `POST /api/admin/account/change-password` without `twoFactorVerified: true`, another healthy, active `SUPER_ADMIN` must first run `POST /api/admin/super/admins/[id]/reset-auth` (via **2FA & Recovery → Super Admin: Reset Admin 2FA**).
   - Target then signs in via `/admin/login` using their existing password, enters `2FA_SETUP`, completes fresh `enc:v1:` TOTP enrollment, receives their `twoFactorVerified: true` session, and **immediately** rotates their password via **Change Password** (`POST /api/admin/account/change-password`).
3. **Bootstrap / Single-`SUPER_ADMIN` Constraint:**
   - `POST /api/admin/super/admins/[id]/reset-auth` strictly forbids self-reset (`403`) and blocks resetting the last active `SUPER_ADMIN` (`409`).
   - If the environment currently has only **one** active `SUPER_ADMIN` whose `twoFactorSecret` is still legacy plaintext, **do not** attempt to reset that account directly. Ensure a second healthy active `SUPER_ADMIN` exists with verified `enc:v1:` 2FA (or plan a dedicated, explicitly approved out-of-band remediation milestone) before resetting the primary `SUPER_ADMIN`.

---

## 3. Step-by-Step Rotation Sequence (Per Administrator)

Follow steps 1–15 sequentially for each administrator account:

1. **Confirm Identity & Target Account:** Verify the target administrator's identity out-of-band and confirm the exact account email and intended role (`SUPER_ADMIN` or `BATCH_ADMIN`).
2. **Confirm Oversight Availability:** Verify that at least one other healthy, active `SUPER_ADMIN` with working encrypted 2FA is online and available for recovery/oversight (mandatory before resetting any `SUPER_ADMIN`).
3. **Verify Authentication Resources:** Confirm the administrator has access to their registered academy email address, an authenticator app (e.g., Google Authenticator / Authy), and a personal password manager for storing secrets/recovery codes offline.
4. **Authenticate via Supported Path:** Have the administrator sign in at `/admin/login` using the existing credential + 2FA path (or proceed directly to Step 6 oversight reset first if Scenario B applies).
5. **Change Password (Self-Service):** While authenticated, open **Change Password** in the `/admin` header (`POST /api/admin/account/change-password`). Enter the existing password and a strong, unique personal password satisfying the administrator password policy (`>= 12` chars, upper/lower/digit/symbol, distinct from current password).
6. **Reset Legacy 2FA State (Super Admin Action):** Where legacy plaintext 2FA or old recovery state must be cleared, an authorized **other** `SUPER_ADMIN` opens **2FA & Recovery → Super Admin: Reset Admin 2FA**, selects the target administrator, reviews the confirmation warning, and executes `POST /api/admin/super/admins/[id]/reset-auth`.
7. **Sign In with Newly Rotated Password:** Have the target administrator navigate to `/admin/login` and sign in with their email and newly changed password (if Scenario B required Step 6 before Step 5, sign in with the existing password here and perform Step 5 immediately after Step 8).
8. **Complete Fresh 2FA Enrollment (`2FA_SETUP`):** On the `Mandatory First-Time 2FA Setup` screen, scan the newly displayed QR code in the authenticator app and submit the current 6-digit TOTP code to `POST /api/auth/admin/2fa/verify`.
9. **Confirm Encrypted Secret Verification:** Confirm enrollment succeeds cleanly (the server stores `twoFactorSecret` strictly in AES-256-GCM `enc:v1:` format and transitions to `RECOVERY_CODES_DISPLAY`).
10. **Regenerate Fresh Recovery Codes:** Either capture the newly issued 8 single-use codes from enrollment or open **2FA & Recovery → My Recovery Codes** (`POST /api/admin/account/recovery-codes/regenerate`), enter a fresh 6-digit TOTP code, confirm invalidation of prior codes, and generate 8 fresh unique `XXXX-XXXX` backup codes.
11. **Store Recovery Codes Externally:** Have the account holder save the 8 new recovery codes immediately in a secure vault outside the academy website, then click **Clear & Close**.
12. **Verify Fresh End-to-End Login:** Have the administrator log out cleanly and sign back in on `/admin/login` using their new password and a newly generated 6-digit TOTP code from their authenticator app to confirm uninterrupted access.
13. **Confirm Old Recovery Codes Invalidated:** Verify operationally (and via audit trail timestamp confirmation) that all pre-rotation/legacy recovery codes are no longer valid.
14. **Record Operational Completion:** Complete the corresponding row in [ADMIN_ROTATION_READINESS_CHECKLIST.md](file:///c:/Users/ashut/OneDrive/Documents/Desktop/mkai2techacademy/docs/ADMIN_ROTATION_READINESS_CHECKLIST.md) using dates, statuses, and reviewer initials only — **never** passwords, hashes, TOTP secrets, recovery codes, or session tokens.
15. **Advance Sequentially:** Only after the administrator confirms both new password login and new 2FA login work cleanly, proceed to Step 1 for the next administrator account.

---

## 4. Expected Audit Trail Events (`AuditEvent`)

During a completed single-account transition, the audit log should reflect non-secret event entries in order:
- `ADMIN_PASSWORD_CHANGED` (actor: target admin on own `AdminProfile`)
- `ADMIN_AUTH_RESET_BY_SUPER_ADMIN` (actor: supervising `SUPER_ADMIN` on target `User`, if reset was required)
- `TWO_FACTOR_ENABLED` (actor: target admin on own `User` upon `2FA_SETUP` completion)
- `ADMIN_RECOVERY_CODES_REGENERATED` (actor: target admin on own `User`, if regenerated post-enrollment)

None of these audit events record plaintext passwords, bcrypt hashes, TOTP secrets, or plaintext recovery codes.
