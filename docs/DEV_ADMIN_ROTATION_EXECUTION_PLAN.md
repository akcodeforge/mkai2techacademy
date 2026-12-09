# M KAI² TECH ACADEMY — DEV Admin Rotation Execution Plan

> **Strict Confidentiality & Safety Rule:** This plan governs the controlled administrator credential and 2FA transition on **Neon DEV only**.
> **NEVER** record real passwords, bcrypt hashes, TOTP secrets, recovery codes, database connection URLs, encryption keys, bootstrap authorization tokens, or session cookies in this document.

Supporting Documents:
- [ADMIN_BOOTSTRAP_RECOVERY_RUNBOOK.md](file:///c:/Users/ashut/OneDrive/Documents/Desktop/mkai2techacademy/docs/ADMIN_BOOTSTRAP_RECOVERY_RUNBOOK.md)
- [ADMIN_CREDENTIAL_ROTATION_RUNBOOK.md](file:///c:/Users/ashut/OneDrive/Documents/Desktop/mkai2techacademy/docs/ADMIN_CREDENTIAL_ROTATION_RUNBOOK.md)
- [ADMIN_ROTATION_READINESS_CHECKLIST.md](file:///c:/Users/ashut/OneDrive/Documents/Desktop/mkai2techacademy/docs/ADMIN_ROTATION_READINESS_CHECKLIST.md)

---

## Phase 1 — Preconditions (Complete All Before Any Execution)

- [ ] **DEV Branch Confirmed:** Local runtime points strictly to the isolated Neon DEV branch; `ep-dry-king-` production endpoints are absent from local configuration.
- [ ] **Guard Review Completed:** Verified [scripts/_dbGuard.js](file:///c:/Users/ashut/OneDrive/Documents/Desktop/mkai2techacademy/scripts/_dbGuard.js) blocks `NODE_ENV=production`, unrecognized targets, and SQLite files, and requires explicit flags.
- [ ] **Account Inventory Reviewed:** Confirmed non-sensitive list of DEV administrator placeholders (`SUPER_ADMIN` + assigned `BATCH_ADMIN` accounts), roles, `isActive === true`, and `deletedAt === null`.
- [ ] **Designated Bootstrap Target Verified:** Confirmed which single `SUPER_ADMIN` account requires one-time legacy plaintext 2FA bootstrap reset.
- [ ] **Second Super Admin Oversight Strategy Established:** Planned either confirmation of an existing second healthy `SUPER_ADMIN` or orderly establishment/verification of a backup `SUPER_ADMIN` path so no future single-`SUPER_ADMIN` lockout recurs.
- [ ] **Neon DEV Recovery Point Created:** Verified Neon branch point-in-time/snapshot backup before running any mutation.
- [ ] **Operator Authorization Recorded:** Recorded written operator approval, execution window, and responsible reviewer without recording secret values.

---

## Phase 2 — Controlled Single-Use DEV Bootstrap Execution

For the sole legacy `SUPER_ADMIN` whose plaintext TOTP secret blocks login:

1. Review [ADMIN_BOOTSTRAP_RECOVERY_RUNBOOK.md](file:///c:/Users/ashut/OneDrive/Documents/Desktop/mkai2techacademy/docs/ADMIN_BOOTSTRAP_RECOVERY_RUNBOOK.md).
2. Confirm exact designated `SUPER_ADMIN` email and approved `<OPERATOR-PLACEHOLDER-ID>`.
3. Generate an ephemeral runtime `DEV_BOOTSTRAP_AUTH_SECRET` (`>= 32` chars, distinct from `NEXTAUTH_SECRET` and `ADMIN_2FA_ENCRYPTION_KEY`) and single-use signed authorization token (`TTL <= 15m`, `dbTarget: 'neon-dev'`).
4. Execute `scripts/dev-bootstrap-super-admin-reset.js` with `--confirm-destructive-dev`, `--confirm-dev-bootstrap-reset`, `--target-email=...`, `--operator=...`, and `--auth-token=...`.
5. Confirm:
   - Execution targeted Neon DEV only.
   - Output exposed zero secrets, hashes, codes, or raw tokens.
   - `DEV_SUPER_ADMIN_BOOTSTRAP_2FA_RESET` appears in `AuditEvent` with operator identifier and SHA-256 `nonceDigest`.
   - Re-running or replaying the token fails closed (`BOOTSTRAP_TOKEN_REPLAYED` / `BOOTSTRAP_ALREADY_CONSUMED`).
6. Immediately have the `SUPER_ADMIN` log in via `/admin/login`, complete mandatory `2FA_SETUP` (`enc:v1:` encrypted secret stored), rotate their password via **Change Password**, save fresh recovery codes offline, and confirm fresh TOTP login works.

---

## Phase 3 — Account-by-Account Rotation (Remaining Admins)

Once a healthy `SUPER_ADMIN` with verified `enc:v1:` 2FA is active, transition every remaining seeded administrator **one account at a time** per [ADMIN_CREDENTIAL_ROTATION_RUNBOOK.md](file:///c:/Users/ashut/OneDrive/Documents/Desktop/mkai2techacademy/docs/ADMIN_CREDENTIAL_ROTATION_RUNBOOK.md):

1. **Legacy 2FA Reset (when target holds plaintext `twoFactorSecret`):** Authorized `SUPER_ADMIN` calls `POST /api/admin/super/admins/[id]/reset-auth` via **2FA & Recovery → Super Admin: Reset Admin 2FA**.
2. **Fresh Password Auth & `enc:v1:` Enrollment:** Target signs in at `/admin/login` with existing password -> scans QR code -> verifies 6-digit TOTP (`TWO_FACTOR_ENABLED` audit logged, `enc:v1:` stored).
3. **Personal Password Rotation:** Target opens **Change Password** (`POST /api/admin/account/change-password`) and sets a unique strong personal password (`>= 12` chars, distinct from prior/other accounts).
4. **Recovery-Code Regeneration & Offline Storage:** Target opens **2FA & Recovery → My Recovery Codes** (`POST /api/admin/account/recovery-codes/regenerate`), confirms invalidation of prior codes, saves 8 unique codes in an external password manager, and clears the modal.
5. **Verification:** Target logs out and completes a clean sign-in with the rotated password and new authenticator app code (`2FA_CHALLENGE`). Verify one recovery path works/old codes fail before starting the next administrator.
6. **Checklist Completion:** Record completion date and reviewer in [ADMIN_ROTATION_READINESS_CHECKLIST.md](file:///c:/Users/ashut/OneDrive/Documents/Desktop/mkai2techacademy/docs/ADMIN_ROTATION_READINESS_CHECKLIST.md).

---

## Phase 4 — Rollback, Incident Response & Stop Conditions

- **If Bootstrap Fails:** Halt before re-issuing tokens. Inspect the blocked error code (`PROD_ENV_BLOCKED`, `UNAPPROVED_BOOTSTRAP_DB_TARGET`, `BOOTSTRAP_TOKEN_EXPIRED`, `UNAUTHORIZED_BOOTSTRAP_ACTOR`, etc.). If `AuditEvent` shows a prior `DEV_SUPER_ADMIN_BOOTSTRAP_2FA_RESET`, do **not** bypass replay locks; restore/promote oversight or diagnose the state cleanly.
- **If TOTP Enrollment Fails:** Confirm server time/NTP sync and `ADMIN_2FA_ENCRYPTION_KEY` presence, then restart `/admin/login` so a fresh pending secret/QR is generated.
- **If Recovery Codes Cannot Be Stored Securely:** Clear the modal without persisting codes in browser storage or notes; once encrypted 2FA is active, regenerate fresh codes only when an approved password manager/vault is ready.
- **If Any Account Becomes Inaccessible:** Use a verified backup recovery code or have an active healthy `SUPER_ADMIN` invoke `POST /api/admin/super/admins/[id]/reset-auth` (for non-self targets). For worst-case DEV recovery, restore the pre-execution Neon DEV branch snapshot.
- **Strict SQL / Prisma Manipulation Ban:** **Never** manually edit `User.twoFactorEnabled`, `User.twoFactorSecret`, `User.recoveryCodes`, `AdminProfile.phone`, or delete/modify `AuditEvent` records via raw SQL, Prisma Studio, or ad-hoc scripts.
- **Immediate Stop Triggers:** Stop immediately if any production database reference appears, if an unexpected user record/role changes, if audit logging fails silently, or if any credential/secret is printed to logs.
- **Audit Evidence Preservation:** Export/retain immutable `AuditEvent` references (`id`, `action`, `entityId`, `createdAt`, `operatorId`, `nonceDigest`) in the change record without storing sensitive payloads.

---

## Phase 5 — Execution Approval & Sign-Off (Non-Sensitive Placeholders Only)

| Role | Placeholder / Reviewer | Approval Date | Status |
| :--- | :--- | :--- | :--- |
| Authorizing Lead / Owner | `<AUTHORIZING-LEAD-PLACEHOLDER>` | `____-__-__` | `[ ]` Pending Approval |
| Authorized DEV Operator | `<DEV-OPERATOR-PLACEHOLDER>` | `____-__-__` | `[ ]` Pending Execution |
| Supervising Audit Reviewer | `<AUDIT-REVIEWER-PLACEHOLDER>` | `____-__-__` | `[ ]` Pending Verification |
