const fs = require('fs');
const path = require('path');

/**
 * Shared Fail-Closed Database Script Safety Guard
 *
 * Ensures database scripts cannot accidentally target production Neon,
 * refuse execution in NODE_ENV=production, reject unrecognized database hosts,
 * require explicit CLI flags for mutations/wipes, and never leak credentials.
 */

const KNOWN_PROD_ENDPOINT_PREFIXES = ['ep-dry-king-'];
const APPROVED_DEV_NEON_ENDPOINT_IDS = ['ep-orange-mud-bit0c0l2'];
const LOCAL_POSTGRES_HOSTS = new Set(['localhost', '127.0.0.1']);

class DbSafetyGuardError extends Error {
  constructor(reason, code = 'DB_GUARD_BLOCKED') {
    super(reason);
    this.name = 'DbSafetyGuardError';
    this.code = code;
  }
}

function readEnvFileVars(envFilePath) {
  const targetPath = envFilePath || path.resolve(process.cwd(), '.env');
  if (!fs.existsSync(targetPath)) {
    return {};
  }

  const parsed = {};
  const lines = fs.readFileSync(targetPath, 'utf8').split(/\r?\n/);
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    const val = trimmed
      .slice(eqIndex + 1)
      .trim()
      .replace(/^["']|["']$/g, '');
    parsed[key] = val;
  }
  return parsed;
}

function redactHostDescriptor(hostname) {
  const lower = String(hostname || '').toLowerCase();
  if (LOCAL_POSTGRES_HOSTS.has(lower)) return `local-postgres (${lower})`;
  const matchedDev = APPROVED_DEV_NEON_ENDPOINT_IDS.find((id) => lower.startsWith(id));
  if (matchedDev) {
    const isPooler = lower.includes('-pooler.');
    return `neon-dev (${matchedDev}${isPooler ? '-pooler' : ''})`;
  }
  if (KNOWN_PROD_ENDPOINT_PREFIXES.some((prefix) => lower.startsWith(prefix))) {
    return 'neon-production (blocked)';
  }
  return 'unrecognized-host';
}

function extractNeonEndpointId(hostname) {
  const lower = String(hostname || '').toLowerCase();
  const firstLabel = lower.split('.')[0] || '';
  return firstLabel.replace(/-pooler$/, '');
}

function validatePostgresTarget(urlString, label) {
  let parsed;
  try {
    parsed = new URL(urlString);
  } catch {
    throw new DbSafetyGuardError(`${label} is malformed and cannot be safely verified.`, 'MALFORMED_DB_URL');
  }

  if (parsed.protocol !== 'postgresql:' && parsed.protocol !== 'postgres:') {
    throw new DbSafetyGuardError(
      `${label} uses unsupported protocol '${parsed.protocol}' for PostgreSQL target.`,
      'UNSUPPORTED_PROTOCOL'
    );
  }

  const host = (parsed.hostname || '').toLowerCase();
  const dbName = parsed.pathname.replace(/^\//, '').toLowerCase();
  const endpointId = extractNeonEndpointId(host);

  if (KNOWN_PROD_ENDPOINT_PREFIXES.some((prefix) => host.startsWith(prefix))) {
    throw new DbSafetyGuardError(
      `Blocked: ${label} targets a known production Neon endpoint. Production access via scripts is strictly forbidden.`,
      'PROD_ENDPOINT_BLOCKED'
    );
  }

  if (/(^|[.-])(prod|production)([.-]|$)/i.test(host) || /(^|[_-])(prod|production)$/i.test(dbName)) {
    throw new DbSafetyGuardError(
      `Blocked: ${label} hostname or database name indicates a production target.`,
      'PROD_MARKER_BLOCKED'
    );
  }

  const isApprovedDevNeon = APPROVED_DEV_NEON_ENDPOINT_IDS.some(
    (devId) => endpointId === devId && host.endsWith('.neon.tech') && dbName === 'neondb'
  );
  const isApprovedLocalPg = LOCAL_POSTGRES_HOSTS.has(host) && Boolean(dbName);

  if (!isApprovedDevNeon && !isApprovedLocalPg) {
    throw new DbSafetyGuardError(
      `Blocked (fail-closed): ${label} target (${redactHostDescriptor(host)}) is not an approved development database.`,
      'UNVERIFIED_DB_TARGET'
    );
  }

  return {
    endpointId,
    host,
    dbName,
    redactedEndpoint: redactHostDescriptor(host),
    isApprovedDevNeon,
    isApprovedLocalPg,
  };
}

/**
 * Validates whether a database script may execute safely.
 * Never logs or includes raw URLs, usernames, passwords, or secrets in errors/output.
 */
function validateDatabaseScriptSafety(options = {}) {
  const {
    mode = 'mutate',
    scriptName = 'database-script',
    argv = process.argv.slice(2),
    env = process.env,
    envFilePath,
  } = options;

  if (!['readonly', 'mutate', 'wipe-seed', 'sqlite-legacy'].includes(mode)) {
    throw new DbSafetyGuardError(`Invalid guard mode '${mode}' for ${scriptName}.`, 'INVALID_GUARD_MODE');
  }

  // 1. Unconditional NODE_ENV=production block (cannot be bypassed by flags)
  if (String(env.NODE_ENV || '').trim().toLowerCase() === 'production') {
    throw new DbSafetyGuardError(
      `Blocked [${scriptName}]: NODE_ENV=production is strictly forbidden for database scripts.`,
      'NODE_ENV_PRODUCTION_BLOCKED'
    );
  }

  // 2. Resolve DB variables (process env first, else .env file from disk)
  const fileVars = Object.prototype.hasOwnProperty.call(env, 'DATABASE_URL')
    ? {}
    : readEnvFileVars(envFilePath);

  const databaseUrl = String(env.DATABASE_URL ?? fileVars.DATABASE_URL ?? '').trim();
  const directUrl = String(env.DIRECT_URL ?? fileVars.DIRECT_URL ?? '').trim();

  if (!databaseUrl) {
    throw new DbSafetyGuardError(
      `Blocked [${scriptName}]: DATABASE_URL is missing; cannot verify non-production target.`,
      'MISSING_DATABASE_URL'
    );
  }

  // 3. Legacy SQLite-only script enforcement (prevents SQLite DDL execution against Neon/PostgreSQL)
  if (mode === 'sqlite-legacy') {
    if (!databaseUrl.startsWith('file:')) {
      throw new DbSafetyGuardError(
        `Blocked [${scriptName}]: Legacy SQLite DDL script is incompatible with PostgreSQL/Neon targets.`,
        'SQLITE_LEGACY_INCOMPATIBLE'
      );
    }

    if (!argv.includes('--confirm-destructive-dev')) {
      throw new DbSafetyGuardError(
        `Blocked [${scriptName}]: Legacy SQLite trigger script requires --confirm-destructive-dev flag.`,
        'MISSING_CONFIRM_DEV_FLAG'
      );
    }

    return {
      safe: true,
      mode,
      targetKind: 'sqlite-legacy-file',
      redactedEndpoint: 'sqlite (file:)',
    };
  }

  // 4. Reject non-PostgreSQL URLs for PostgreSQL runtime scripts
  if (databaseUrl.startsWith('file:')) {
    throw new DbSafetyGuardError(
      `Blocked [${scriptName}]: Local SQLite file target cannot be used as a PostgreSQL dev endpoint.`,
      'SQLITE_TARGET_BLOCKED'
    );
  }

  // 5. Verify DATABASE_URL and DIRECT_URL strictly point to approved DEV (non-prod) targets
  const dbCheck = validatePostgresTarget(databaseUrl, 'DATABASE_URL');
  if (directUrl) {
    const directCheck = validatePostgresTarget(directUrl, 'DIRECT_URL');
    if (dbCheck.endpointId !== directCheck.endpointId || dbCheck.dbName !== directCheck.dbName) {
      throw new DbSafetyGuardError(
        `Blocked [${scriptName}]: DATABASE_URL and DIRECT_URL point to mismatched endpoints or databases.`,
        'MISMATCHED_DEV_ENDPOINTS'
      );
    }
  }

  // 6. Confirmation flags checked AFTER target verification (never bypass target checks)
  const hasDevFlag = argv.includes('--confirm-destructive-dev');
  const hasWipeFlag = argv.includes('--confirm-wipe');

  if ((mode === 'mutate' || mode === 'wipe-seed') && !hasDevFlag) {
    throw new DbSafetyGuardError(
      `Blocked [${scriptName}]: Mutating script requires explicit --confirm-destructive-dev flag.`,
      'MISSING_CONFIRM_DEV_FLAG'
    );
  }

  if (mode === 'wipe-seed' && !hasWipeFlag) {
    throw new DbSafetyGuardError(
      `Blocked [${scriptName}]: Destructive wipe/seed script requires explicit --confirm-wipe flag in addition to --confirm-destructive-dev.`,
      'MISSING_CONFIRM_WIPE_FLAG'
    );
  }

  return {
    safe: true,
    mode,
    targetKind: dbCheck.isApprovedDevNeon ? 'neon-dev' : 'local-postgres',
    redactedEndpoint: dbCheck.redactedEndpoint,
  };
}

/**
 * CLI enforcement wrapper: exits non-zero immediately before PrismaClient initialization.
 */
function assertSafeDbScriptExecution(options = {}) {
  try {
    const verification = validateDatabaseScriptSafety(options);
    console.log(`[DB-GUARD] Verified target=${verification.redactedEndpoint} mode=${verification.mode}`);
    return verification;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Database safety guard rejected execution.';
    console.error(`[DB-GUARD BLOCKED] ${msg}`);
    process.exit(1);
  }
}

module.exports = {
  DbSafetyGuardError,
  validateDatabaseScriptSafety,
  assertSafeDbScriptExecution,
  redactHostDescriptor,
};
