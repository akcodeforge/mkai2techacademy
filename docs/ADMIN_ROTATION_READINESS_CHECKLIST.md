# M KAI² TECH ACADEMY — Admin Credential & 2FA Rotation Readiness Checklist

> **Strict Hygiene Rule:** This checklist is a manual operational tracking template only.
> **NEVER** enter passwords, password hashes, TOTP secrets, recovery codes, session tokens, encryption keys, or database credentials into this file or any ticket/chat thread.

See [ADMIN_CREDENTIAL_ROTATION_RUNBOOK.md](file:///c:/Users/ashut/OneDrive/Documents/Desktop/mkai2techacademy/docs/ADMIN_CREDENTIAL_ROTATION_RUNBOOK.md) for the full step-by-step transition procedure.

---

## 1. Per-Administrator Transition Tracker (Template)

Replace `<ADMIN-PLACEHOLDER-*>` identifiers offline or in your approved internal operations tracker at execution time. Proceed strictly one administrator at a time.

| Field | Row 1 (Template) | Row 2 (Template) | Row 3 (Template) |
| :--- | :--- | :--- | :--- |
| **Account Identifier** | `<ADMIN-PLACEHOLDER-01>` | `<ADMIN-PLACEHOLDER-02>` | `<ADMIN-PLACEHOLDER-03>` |
| **Account Role** | `<SUPER_ADMIN / BATCH_ADMIN>` | `<BATCH_ADMIN / SUPER_ADMIN>` | `<BATCH_ADMIN / SUPER_ADMIN>` |
| **Account Verified (Active & Identity Confirmed)** | `[ ]` Yes | `[ ]` Yes | `[ ]` Yes |
| **Other Healthy SUPER_ADMIN Confirmed (Oversight)** | `[ ]` Yes | `[ ]` Yes | `[ ]` Yes |
| **Password Change Completed (`change-password`)** | `[ ]` Yes | `[ ]` Yes | `[ ]` Yes |
| **Legacy 2FA Reset Completed (`reset-auth`, if needed)** | `[ ]` Yes / `[ ]` N/A | `[ ]` Yes / `[ ]` N/A | `[ ]` Yes / `[ ]` N/A |
| **Fresh TOTP Enrollment Completed (`2FA_SETUP`)** | `[ ]` Yes | `[ ]` Yes | `[ ]` Yes |
| **Encrypted `enc:v1:` Secret Verified (`2FA_CHALLENGE`)** | `[ ]` Yes | `[ ]` Yes | `[ ]` Yes |
| **Recovery Codes Regenerated (`regenerate`)** | `[ ]` Yes | `[ ]` Yes | `[ ]` Yes |
| **Recovery Codes Stored Securely by Account Holder** | `[ ]` Yes | `[ ]` Yes | `[ ]` Yes |
| **Fresh Login Verified (New Password + New TOTP)** | `[ ]` Yes | `[ ]` Yes | `[ ]` Yes |
| **Previous / Legacy Recovery Codes Invalidated** | `[ ]` Yes | `[ ]` Yes | `[ ]` Yes |
| **Operational Completion Confirmed** | `[ ]` Complete | `[ ]` Complete | `[ ]` Complete |
| **Completion Date (YYYY-MM-DD)** | `____-__-__` | `____-__-__` | `____-__-__` |
| **Responsible Reviewer** | `<Reviewer Name / Role>` | `<Reviewer Name / Role>` | `<Reviewer Name / Role>` |

---

## 2. Pre-Execution & Post-Execution Sign-Off Checklist (Per Account)

Use this checklist for each individual account transition before advancing to the next administrator:

- [ ] **Account Identifier Recorded (No Secrets):** Account email/ID confirmed without recording passwords or secrets.
- [ ] **Account Verified:** Target account confirmed `isActive === true` and `deletedAt === null`.
- [ ] **Oversight Confirmed:** At least one supervising `SUPER_ADMIN` with healthy `enc:v1:` 2FA confirmed available (`N/A` only if transitioning under explicit out-of-band bootstrap procedure).
- [ ] **Password Change Completed:** Account holder rotated password via `POST /api/admin/account/change-password`; `ADMIN_PASSWORD_CHANGED` audit entry confirmed.
- [ ] **Legacy 2FA Reset Completed:** Super Admin cleared legacy plaintext `twoFactorSecret` via `POST /api/admin/super/admins/[id]/reset-auth` (if applicable); `ADMIN_AUTH_RESET_BY_SUPER_ADMIN` audit entry confirmed; target password/role/active state preserved.
- [ ] **Fresh TOTP Enrollment Completed:** Target signed in with password, completed QR scan + 6-digit TOTP check on `/admin/login`; `TWO_FACTOR_ENABLED` audit entry confirmed.
- [ ] **Encrypted Secret Verified:** Account holder confirmed fresh login via TOTP challenge (`decryptTotpSecret` succeeded against `enc:v1:` secret).
- [ ] **Recovery Codes Regenerated:** Fresh batch of 8 single-use codes generated via `POST /api/admin/account/recovery-codes/regenerate`; `ADMIN_RECOVERY_CODES_REGENERATED` audit entry confirmed.
- [ ] **Recovery Codes Securely Stored:** Account holder confirmed offline storage outside the academy site and cleared the modal/screen.
- [ ] **New Login Verified:** Full logout + fresh sign-in succeeded with rotated password and newly enrolled authenticator app.
- [ ] **Previous Recovery Codes Invalidated:** Legacy/prior recovery codes confirmed unusable.
- [ ] **Operational Completion Confirmed:** Completion date and responsible reviewer recorded with zero secret material retained.
