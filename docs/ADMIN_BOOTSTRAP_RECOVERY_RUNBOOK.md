# M KAI² TECH ACADEMY — DEV Admin Bootstrap Recovery Runbook

> **Strict Operational Notice:** This procedure applies **exclusively to the isolated Neon DEV branch** for recovering a sole legacy `SUPER_ADMIN` account blocked by a legacy plaintext TOTP secret without another healthy `SUPER_ADMIN` present.
> **NEVER** execute on production, **NEVER** commit authorization secrets or tokens to Git or `.env`, and **NEVER** include passwords, hashes, TOTP secrets, recovery codes, database URLs, encryption keys, or session tokens in this runbook or operational tickets.

---

## 1. Architecture Decision: Operator CLI vs. Web HTTP Route

Extending live web HTTP endpoints (such as relaxing RBAC or self-reset checks on `POST /api/admin/super/admins/[id]/reset-auth`) was intentionally rejected so the web API preserves unconditional fail-closed authentication, RBAC, `twoFactorVerified` gating, and self-lockout protection in all environments.

Instead, single-use DEV bootstrap recovery is isolated to an operator-only CLI engine ([_devBootstrapRecovery.js](file:///c:/Users/ashut/OneDrive/Documents/Desktop/mkai2techacademy/scripts/_devBootstrapRecovery.js)) and CLI entrypoint ([dev-bootstrap-super-admin-reset.js](file:///c:/Users/ashut/OneDrive/Documents/Desktop/mkai2techacademy/scripts/dev-bootstrap-super-admin-reset.js)) with **zero web endpoint exposure**.

---

## 2. Mandatory Safety Controls Enforced by Code

Before querying or modifying any record, `executeDevSuperAdminBootstrapReset` enforces:

1. **Production & Hosting Lockout:** Unconditionally rejects `NODE_ENV=production`, `VERCEL=1`, `VERCEL_ENV=production`, any production Neon host, unknown database hosts, mismatched `DATABASE_URL`/`DIRECT_URL`, or SQLite `file:` URLs via [_dbGuard.js](file:///c:/Users/ashut/OneDrive/Documents/Desktop/mkai2techacademy/scripts/_dbGuard.js). Requires `targetKind === 'neon-dev'`.
2. **Explicit Operator Flags:** Requires both `--confirm-destructive-dev` and `--confirm-dev-bootstrap-reset`, plus explicit single `--target-email=<email>` and `--operator=<operatorId>` arguments (wildcards and comma lists are rejected).
3. **Independent Short-Lived Authorization:** Requires an external runtime secret (`DEV_BOOTSTRAP_AUTH_SECRET`, minimum 32 chars, rejected if equal to `NEXTAUTH_SECRET` or `ADMIN_2FA_ENCRYPTION_KEY`) and a single-use HMAC-SHA256 signed authorization token (`dbTarget: 'neon-dev'`, `actorRole: 'DEV_OPERATOR'`, matched `actorId`, matched `targetEmail`, max 30-minute TTL, non-expired).
4. **Target Account Preconditions:** Inside an atomic `$transaction`, verifies exactly one user matches the target email, with `role === 'SUPER_ADMIN'`, `isActive === true`, `deletedAt === null`, `twoFactorEnabled === true`, and **no** existing `enc:v1:` secret.
5. **Single-Use Replay Prevention:** Queries the immutable `AuditEvent` ledger for `action === 'DEV_SUPER_ADMIN_BOOTSTRAP_2FA_RESET'` and rejects execution if either the authorization token's SHA-256 `nonceDigest` has ever been recorded OR bootstrap reset was previously consumed on that target `User.id`.
6. **Scoped State Reset & Atomic Audit:** Updates **only** `{ twoFactorEnabled: false, twoFactorSecret: null, recoveryCodes: [] }` while preserving password hash (`AdminProfile.phone`), `role`, `isActive`, and `deletedAt`. Writes `DEV_SUPER_ADMIN_BOOTSTRAP_2FA_RESET` in the same transaction; any audit write failure rolls back the 2FA reset atomically. Issues **no** authenticated session.

---

## 3. Single-Use Execution Steps (DEV Only)

1. Verify Neon DEV branch health and capture a Neon DEV branch snapshot/restore point before making changes.
2. Confirm explicit written operator authorization from the academy owner/technical lead and record `<OPERATOR-PLACEHOLDER-ID>`.
3. Verify local `.env` points solely to the approved Neon DEV endpoint (`DATABASE_URL` / `DIRECT_URL`) without altering repository `.env` or `.env.example` files.
4. Generate an ephemeral `DEV_BOOTSTRAP_AUTH_SECRET` (`>= 32` random characters) in shell memory only and mint a short-lived (`<= 15m`) single-use token scoped to `<SUPER-ADMIN-TARGET-EMAIL>`, `<OPERATOR-PLACEHOLDER-ID>`, and `neon-dev`.
5. Run `node scripts/dev-bootstrap-super-admin-reset.js --confirm-destructive-dev --confirm-dev-bootstrap-reset --target-email=<SUPER-ADMIN-TARGET-EMAIL> --operator=<OPERATOR-PLACEHOLDER-ID> --auth-token=<EPHEMERAL_TOKEN>` in an interactive terminal session, passing `DEV_BOOTSTRAP_AUTH_SECRET` exclusively via process environment.
6. Confirm redacted CLI confirmation output displays only target email, `neon-dev` descriptor, and `AuditEvent` ID — zero secrets or tokens.
7. Have the designated `SUPER_ADMIN` account holder immediately sign in at `/admin/login`:
   - Authenticate with their password (bootstrap never bypasses password checks).
   - Complete mandatory `2FA_SETUP` (QR scan + 6-digit TOTP verification) so the server writes a fresh `enc:v1:` secret and issues 8 single-use backup codes.
   - Rotate their initial password immediately via **Change Password** (`POST /api/admin/account/change-password`) if using a seeded password.
   - Optionally regenerate recovery codes via **2FA & Recovery → My Recovery Codes** (`POST /api/admin/account/recovery-codes/regenerate`), store externally, and clear screen.
   - Verify a clean logout and fresh sign-in using the rotated password and new authenticator app TOTP code.
8. Discard the ephemeral `DEV_BOOTSTRAP_AUTH_SECRET` and single-use authorization token immediately after completion.

---

## 4. Incident & Rollback Handling

- **Bootstrap script exits blocked or fails pre-check:** Do not remove or relax guard checks or flags. Verify `NODE_ENV`, Neon DEV config, target role/active status, and fresh expiry/nonce of the signed token, then re-verify operator authorization before issuing a single replacement token.
- **Audit write fails:** `$transaction` automatically rolls back the user record update; inspect database/audit constraints before retrying.
- **TOTP enrollment fails after reset:** Because `twoFactorEnabled` stays `false` until verified `2FA_SETUP` finishes, do **not** re-run bootstrap; retry `/admin/login` -> `2FA_SETUP` with device clock sync (NTP) verified.
- **Recovery codes cannot be saved safely offline:** Do not screenshot to insecure folders or paste in chat. Once authenticated with verified `enc:v1:` TOTP, open **2FA & Recovery → My Recovery Codes** once a secure password vault is ready.
- **Account becomes inaccessible after enrollment:** Use an unused single-use backup recovery code at `/admin/login` or coordinate `POST /api/admin/super/admins/[id]/reset-auth` via a supervising active `SUPER_ADMIN`.
- **Prohibited Direct Manual Edits:** **Never** manually edit `User.twoFactorSecret`, `User.twoFactorEnabled`, `User.recoveryCodes`, `AdminProfile.phone`, or delete/alter rows in `AuditEvent` via SQL or Prisma Studio.
- **Mandatory Stop Triggers:** Stop immediately and preserve logs if any production host marker appears, if an unexpected account role/count is observed, if replay prevention triggers unexpectedly, or if unauthorized session activity is detected.

---

## 5. Non-Sensitive Bootstrap Operator Checklist

| Check | Status | Notes / Date / Initials |
| :--- | :--- | :--- |
| Pre-execution Neon DEV branch snapshot verified | `[ ]` Pass | |
| Production endpoint exclusion & `_dbGuard.js` verified | `[ ]` Pass | |
| Operator authorization sign-off recorded (no secrets logged) | `[ ]` Pass | |
| Designated `SUPER_ADMIN` email, role, and active status verified | `[ ]` Pass | |
| Single-use bootstrap reset executed cleanly on Neon DEV | `[ ]` Pass | |
| `DEV_SUPER_ADMIN_BOOTSTRAP_2FA_RESET` audit record confirmed | `[ ]` Pass | |
| Ephemeral bootstrap secret & signed token discarded from memory | `[ ]` Pass | |
| Password auth + fresh `enc:v1:` `2FA_SETUP` completed by account holder | `[ ]` Pass | |
| Password rotated (`change-password`) & fresh recovery codes saved offline | `[ ]` Pass | |
| Clean logout + fresh TOTP login verified | `[ ]` Pass | |
