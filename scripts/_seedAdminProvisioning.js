const crypto = require('crypto');
const bcrypt = require('bcryptjs');

const MIN_PROVISIONED_PASSWORD_LENGTH = 12;
const MAX_BCRYPT_UTF8_BYTES = 72;
const BCRYPT_HASH_COST = 12;

/**
 * SHA-256 hex digests of known predictable / legacy default passwords (lowercased).
 * Stored exclusively as irreversible digests so legacy credentials never appear in source.
 */
const DISALLOWED_PASSWORD_SHA256 = new Set([
  '70a8b4f78d0ba22644e29df1389c18acb73a13734008729de1dcf612be92cbd2',
  '2b217fd26f0506d7cfe87e08483838fe8bf130ce6b3a987d94adfd3d043454a5',
  'aa717593310c25b5a7de2697e0c3e741436d6261e5aff05f04cfbebf07acf9bd',
  'b64db0650f1597cc524a7e44e9e21c17489cbdf59c9c15eb23d3310b8bb6ec3c',
  'c765cd2bdd06d89871e609bfeffb6df161da377a1e33281c23645751bf137869',
  'b57ab410bf77e85ae70183691aa837c9550c3046dad15577464b46945b333b5e',
]);

class SeedProvisioningError extends Error {
  constructor(reason, code = 'SEED_PROVISIONING_BLOCKED') {
    super(reason);
    this.name = 'SeedProvisioningError';
    this.code = code;
  }
}

function sha256Hex(value) {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

/**
 * Validates an externally supplied initial administrator password without logging or echoing its value.
 */
function validateProvisionedAdminPassword(rawValue, envKeyLabel) {
  if (typeof rawValue !== 'string' || rawValue.length === 0) {
    throw new SeedProvisioningError(
      `Blocked: ${envKeyLabel} is required for administrator seed provisioning. Hardcoded fallback credentials have been removed.`,
      'MISSING_PROVISIONING_CREDENTIAL'
    );
  }

  if (rawValue !== rawValue.trim() || !rawValue.trim()) {
    throw new SeedProvisioningError(
      `Blocked: ${envKeyLabel} cannot contain leading/trailing whitespace or be blank.`,
      'INVALID_PROVISIONING_CREDENTIAL'
    );
  }

  if (rawValue.length < MIN_PROVISIONED_PASSWORD_LENGTH) {
    throw new SeedProvisioningError(
      `Blocked: ${envKeyLabel} must be at least ${MIN_PROVISIONED_PASSWORD_LENGTH} characters long.`,
      'INVALID_PROVISIONING_CREDENTIAL'
    );
  }

  if (Buffer.byteLength(rawValue, 'utf8') > MAX_BCRYPT_UTF8_BYTES) {
    throw new SeedProvisioningError(
      `Blocked: ${envKeyLabel} must not exceed ${MAX_BCRYPT_UTF8_BYTES} UTF-8 bytes.`,
      'INVALID_PROVISIONING_CREDENTIAL'
    );
  }

  const hasUpper = /[A-Z]/.test(rawValue);
  const hasLower = /[a-z]/.test(rawValue);
  const hasDigit = /[0-9]/.test(rawValue);
  const hasSymbol = /[^A-Za-z0-9]/.test(rawValue);

  if (!hasUpper || !hasLower || !hasDigit || !hasSymbol) {
    throw new SeedProvisioningError(
      `Blocked: ${envKeyLabel} must include uppercase, lowercase, numeric, and symbol characters.`,
      'INVALID_PROVISIONING_CREDENTIAL'
    );
  }

  const lowerDigest = sha256Hex(rawValue.toLowerCase());
  const exactDigest = sha256Hex(rawValue);
  if (DISALLOWED_PASSWORD_SHA256.has(lowerDigest) || DISALLOWED_PASSWORD_SHA256.has(exactDigest)) {
    throw new SeedProvisioningError(
      `Blocked: ${envKeyLabel} matches a disallowed predictable or legacy seed credential.`,
      'PREDICTABLE_PROVISIONING_CREDENTIAL'
    );
  }

  return rawValue;
}

/**
 * Resolves and validates external seed admin provisioning configuration cleanly.
 * Fails closed before PrismaClient initialization when credentials are missing, weak, or shared.
 */
function resolveSeedAdminProvisioningConfig(env = process.env) {
  const superAdminPassword = validateProvisionedAdminPassword(
    env.SEED_SUPER_ADMIN_PASSWORD,
    'SEED_SUPER_ADMIN_PASSWORD'
  );
  const batchAdminPassword = validateProvisionedAdminPassword(
    env.SEED_BATCH_ADMIN_PASSWORD,
    'SEED_BATCH_ADMIN_PASSWORD'
  );

  if (superAdminPassword === batchAdminPassword) {
    throw new SeedProvisioningError(
      'Blocked: SEED_SUPER_ADMIN_PASSWORD and SEED_BATCH_ADMIN_PASSWORD must be distinct credentials.',
      'SHARED_ADMIN_CREDENTIALS_DISALLOWED'
    );
  }

  return {
    superAdminPassword,
    batchAdminPassword,
  };
}

/**
 * CLI enforcement wrapper executed prior to PrismaClient creation.
 */
function assertSeedAdminProvisioningReady(env = process.env) {
  try {
    const config = resolveSeedAdminProvisioningConfig(env);
    console.log(
      '[SEED-PROVISIONING] External admin provisioning configuration verified (2FA left un-enrolled for mandatory enc:v1 first-login setup).'
    );
    return config;
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : 'Seed administrator provisioning validation failed.';
    console.error(`[SEED-PROVISIONING BLOCKED] ${msg}`);
    process.exit(1);
  }
}

/**
 * Builds bcrypt-hashed admin creation payloads with zero plaintext TOTP secrets and zero hardcoded recovery codes.
 */
async function buildSeededAdminAccountPayloads(config, hashPassword = bcrypt.hash) {
  const superHash = await hashPassword(config.superAdminPassword, BCRYPT_HASH_COST);
  const sharmaHash = await hashPassword(config.batchAdminPassword, BCRYPT_HASH_COST);
  const vermaHash = await hashPassword(config.batchAdminPassword, BCRYPT_HASH_COST);

  return {
    superAdmin: {
      email: 'admin@mkai2techacademy.com',
      name: 'Super Administrator',
      role: 'SUPER_ADMIN',
      twoFactorEnabled: false,
      twoFactorSecret: null,
      twoFactorMethod: null,
      recoveryCodes: [],
      adminProfile: {
        create: {
          designation: 'Director of Academy Operations',
          phone: superHash,
          inactivityTimeoutMins: 30,
        },
      },
    },
    teacherSharma: {
      email: 'teacher.sharma@mkai2techacademy.com',
      name: 'Prof. Rajesh Sharma',
      role: 'BATCH_ADMIN',
      twoFactorEnabled: false,
      twoFactorSecret: null,
      twoFactorMethod: null,
      recoveryCodes: [],
      adminProfile: {
        create: {
          designation: 'Senior Faculty - Mathematics',
          phone: sharmaHash,
          inactivityTimeoutMins: 30,
        },
      },
    },
    teacherVerma: {
      email: 'teacher.verma@mkai2techacademy.com',
      name: 'Dr. Sunita Verma',
      role: 'BATCH_ADMIN',
      twoFactorEnabled: false,
      twoFactorSecret: null,
      twoFactorMethod: null,
      recoveryCodes: [],
      adminProfile: {
        create: {
          designation: 'Senior Faculty - Physics & NEET Lead',
          phone: vermaHash,
          inactivityTimeoutMins: 30,
        },
      },
    },
  };
}

module.exports = {
  MIN_PROVISIONED_PASSWORD_LENGTH,
  MAX_BCRYPT_UTF8_BYTES,
  BCRYPT_HASH_COST,
  SeedProvisioningError,
  validateProvisionedAdminPassword,
  resolveSeedAdminProvisioningConfig,
  assertSeedAdminProvisioningReady,
  buildSeededAdminAccountPayloads,
};
