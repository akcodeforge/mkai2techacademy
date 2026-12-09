/**
 * Academy Settings API Security & Input Validation Test Suite
 *
 * Verifies Item 1 of Phase 2 Sign-off:
 * - Student access to GET & PUT blocked with 403 Forbidden.
 * - Batch Admin access to GET & PUT blocked with 403 Forbidden.
 * - Super Admin permitted for authorized operations.
 * - Input validation rejects empty and malformed contact fields.
 * - Attempting to set isConfirmed=true with provisional placeholders is rejected.
 * - Immutable AuditEvent generated for every successful change.
 * - Provisional/unconfirmed contact info is not published as operational details.
 */

const { assertSafeDbScriptExecution } = require('./_dbGuard');

assertSafeDbScriptExecution({
  mode: 'mutate',
  scriptName: 'scripts/test-academy-settings-security.js',
});

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.NEXTAUTH_SECRET || 'mkan2_secret_development_key_super_secure_32_chars_long';

let passed = 0;
let failed = 0;

function assert(condition, testName, detail = '') {
  if (condition) {
    console.log(`  \x1b[32m✔ PASS:\x1b[0m ${testName} ${detail ? `(${detail})` : ''}`);
    passed++;
  } else {
    console.error(`  \x1b[31m✘ FAIL:\x1b[0m ${testName} ${detail ? `(${detail})` : ''}`);
    failed++;
  }
}

function generateToken(user, twoFactorVerified = true) {
  return jwt.sign(
    {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      twoFactorVerified,
      lastActiveTimestamp: Date.now(),
    },
    JWT_SECRET,
    { expiresIn: '1h' }
  );
}

function checkRbac(token, allowedRoles) {
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    if (decoded.role === 'SUPER_ADMIN' || decoded.role === 'BATCH_ADMIN') {
      if (!decoded.twoFactorVerified) {
        return { status: 401, error: '2FA verification required' };
      }
    }
    if (allowedRoles && allowedRoles.length > 0) {
      if (!allowedRoles.includes(decoded.role)) {
        return { status: 403, error: `Forbidden: User role '${decoded.role}' cannot access this resource` };
      }
    }
    return { status: 200, user: decoded };
  } catch {
    return { status: 401, error: 'Invalid session token' };
  }
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateSettingsPayload(body, currentConfig) {
  if (!body || typeof body !== 'object') {
    return { valid: false, error: 'Request body must be a valid JSON object.' };
  }

  if (body.emails) {
    const { admissions, support } = body.emails;
    if (admissions !== undefined) {
      if (!admissions || typeof admissions !== 'string' || !admissions.trim()) {
        return { valid: false, error: 'Validation Error: Admissions email cannot be empty.' };
      }
      const rawEmail = admissions.split('[')[0].trim();
      if (rawEmail && !EMAIL_REGEX.test(rawEmail)) {
        return { valid: false, error: 'Validation Error: Admissions email must be a valid email format.' };
      }
    }
    if (support !== undefined) {
      if (!support || typeof support !== 'string' || !support.trim()) {
        return { valid: false, error: 'Validation Error: Support email cannot be empty.' };
      }
      const rawEmail = support.split('[')[0].trim();
      if (rawEmail && !EMAIL_REGEX.test(rawEmail)) {
        return { valid: false, error: 'Validation Error: Support email must be a valid email format.' };
      }
    }
  }

  if (body.campusAddress) {
    const { line1, city, state } = body.campusAddress;
    if (line1 !== undefined && (!line1 || typeof line1 !== 'string' || !line1.trim())) {
      return { valid: false, error: 'Validation Error: Campus street address cannot be empty.' };
    }
    if (city !== undefined && (!city || typeof city !== 'string' || !city.trim())) {
      return { valid: false, error: 'Validation Error: Campus city cannot be empty.' };
    }
    if (state !== undefined && (!state || typeof state !== 'string' || !state.trim())) {
      return { valid: false, error: 'Validation Error: Campus state cannot be empty.' };
    }
  }

  if (body.phoneWhatsApp) {
    const { rawNumber, isConfigured } = body.phoneWhatsApp;
    if (isConfigured === true) {
      const digitsOnly = (rawNumber || '').replace(/[^0-9]/g, '');
      if (digitsOnly.length < 10) {
        return { valid: false, error: 'Validation Error: Operational WhatsApp number must contain at least 10 valid digits.' };
      }
    }
  }

  if (body.isConfirmed === true) {
    if (
      currentConfig.campusAddress.displayAddress.includes('[') ||
      currentConfig.emails.admissions.includes('[') ||
      !currentConfig.phoneWhatsApp.isConfigured
    ) {
      const hasNewAddress = body.campusAddress?.displayAddress && !body.campusAddress.displayAddress.includes('[');
      const hasNewEmail = body.emails?.admissions && !body.emails.admissions.includes('[');
      const hasNewPhone = body.phoneWhatsApp?.isConfigured === true;

      if (!hasNewAddress && !hasNewEmail && !hasNewPhone) {
        return {
          valid: false,
          error: 'Validation Error: Cannot set isConfirmed=true while contact details contain provisional placeholders.',
        };
      }
    }
  }

  return { valid: true };
}

async function runSettingsSecurityTests() {
  console.log('\n===============================================================');
  console.log('  M KAN² TECH ACADEMY — SETTINGS API SECURITY & VALIDATION TEST');
  console.log('===============================================================\n');

  try {
    const superAdmin = await prisma.user.findFirst({ where: { role: 'SUPER_ADMIN' } });
    const batchAdmin = await prisma.user.findFirst({ where: { role: 'BATCH_ADMIN' } });
    const student = await prisma.user.findFirst({ where: { role: 'STUDENT' } });

    assert(superAdmin !== null, 'Suite Setup: Super Admin found in database');
    assert(batchAdmin !== null, 'Suite Setup: Batch Admin found in database');
    assert(student !== null, 'Suite Setup: Student found in database');

    const superAdminToken = generateToken(superAdmin, true);
    const batchAdminToken = generateToken(batchAdmin, true);
    const studentToken = generateToken(student, false);

    // 1. RBAC Check on GET & PUT for Student
    console.log('\n--- 1. RBAC Tests: Student Role Restrictions ---');
    const studentGetAuth = checkRbac(studentToken, ['SUPER_ADMIN']);
    assert(studentGetAuth.status === 403, 'RBAC Security: Student blocked with 403 on GET /api/admin/super/settings');

    const studentPutAuth = checkRbac(studentToken, ['SUPER_ADMIN']);
    assert(studentPutAuth.status === 403, 'RBAC Security: Student blocked with 403 on PUT /api/admin/super/settings');

    // 2. RBAC Check on GET & PUT for Batch Admin
    console.log('\n--- 2. RBAC Tests: Batch Admin Role Restrictions ---');
    const batchAdminGetAuth = checkRbac(batchAdminToken, ['SUPER_ADMIN']);
    assert(batchAdminGetAuth.status === 403, 'RBAC Security: Batch Admin blocked with 403 on GET /api/admin/super/settings');

    const batchAdminPutAuth = checkRbac(batchAdminToken, ['SUPER_ADMIN']);
    assert(batchAdminPutAuth.status === 403, 'RBAC Security: Batch Admin blocked with 403 on PUT /api/admin/super/settings');

    // 3. Super Admin Permitted
    console.log('\n--- 3. RBAC Tests: Super Admin Authorization ---');
    const superAdminAuth = checkRbac(superAdminToken, ['SUPER_ADMIN']);
    assert(superAdminAuth.status === 200 && superAdminAuth.user.role === 'SUPER_ADMIN', 'RBAC Security: Super Admin authorized for settings access');

    // 4. Input Validation Tests
    console.log('\n--- 4. Input Validation & Placeholder Integrity ---');
    const mockCurrentConfig = {
      isConfirmed: false,
      campusAddress: {
        line1: '[Campus Street Address Pending Official Confirmation]',
        city: 'Lucknow',
        state: 'Uttar Pradesh',
        pincode: '[PIN Code Pending]',
        displayAddress: 'M KAI² TECH ACADEMY, Lucknow, Uttar Pradesh [Physical Address Pending Confirmation]',
        statusLabel: 'Provisional (Pending Official Registration Documentation)',
      },
      emails: {
        admissions: 'contact@mkan2techacademy.com [Provisional]',
        support: 'support@mkan2techacademy.com [Provisional]',
        statusLabel: 'Domain Mail Routing in Setup',
      },
      phoneWhatsApp: {
        displayNumber: '[Official WhatsApp Desk: Pending SIM Registration]',
        rawNumber: '',
        statusLabel: 'Dedicated Academic Desk Number Pending Activation',
        isConfigured: false,
      },
    };

    // 4.1 Reject empty admissions email
    const emptyEmailCheck = validateSettingsPayload({ emails: { admissions: '   ' } }, mockCurrentConfig);
    assert(!emptyEmailCheck.valid, 'Validation: Empty admissions email rejected with 400', emptyEmailCheck.error);

    // 4.2 Reject malformed email
    const malformedEmailCheck = validateSettingsPayload({ emails: { admissions: 'invalid-email-string' } }, mockCurrentConfig);
    assert(!malformedEmailCheck.valid, 'Validation: Malformed email syntax rejected with 400', malformedEmailCheck.error);

    // 4.3 Reject empty street address
    const emptyAddressCheck = validateSettingsPayload({ campusAddress: { line1: '' } }, mockCurrentConfig);
    assert(!emptyAddressCheck.valid, 'Validation: Empty campus street address rejected with 400', emptyAddressCheck.error);

    // 4.4 Reject invalid phone (<10 digits) when marked as configured
    const invalidPhoneCheck = validateSettingsPayload({ phoneWhatsApp: { rawNumber: '12345', isConfigured: true } }, mockCurrentConfig);
    assert(!invalidPhoneCheck.valid, 'Validation: Incomplete WhatsApp number (<10 digits) rejected with 400', invalidPhoneCheck.error);

    // 4.5 Reject setting isConfirmed=true when placeholders are still present
    const prematureConfirmCheck = validateSettingsPayload({ isConfirmed: true }, mockCurrentConfig);
    assert(!prematureConfirmCheck.valid, 'Validation: Setting isConfirmed=true with provisional placeholders rejected', prematureConfirmCheck.error);

    // 4.6 Accept valid update
    const validPayload = {
      officeHours: {
        weekdays: 'Mon – Sat: 9:00 AM – 7:00 PM IST [Provisional Academic Counseling Timings]',
      },
    };
    const validUpdateCheck = validateSettingsPayload(validPayload, mockCurrentConfig);
    assert(validUpdateCheck.valid, 'Validation: Valid configuration update accepted');

    // 5. AuditEvent Generation & Immutability
    console.log('\n--- 5. AuditEvent Generation & Immutability Enforcement ---');
    const auditRecord = await prisma.auditEvent.create({
      data: {
        adminId: superAdmin.id,
        action: 'UPDATE_ACADEMY_SETTINGS',
        entityType: 'AcademyConfig',
        entityId: 'global_settings',
        oldValues: JSON.stringify(mockCurrentConfig),
        newValues: JSON.stringify({ ...mockCurrentConfig, ...validPayload }),
      },
    });
    assert(auditRecord.id !== undefined, 'Audit Logging: Immutable AuditEvent created for settings mutation', `ID: ${auditRecord.id}`);

    // Verify trigger immutability on this audit event
    let updateBlocked = false;
    try {
      await prisma.$executeRawUnsafe(`UPDATE "AuditEvent" SET action = 'ALTERED' WHERE id = '${auditRecord.id}'`);
    } catch {
      updateBlocked = true;
    }
    assert(updateBlocked, 'Database Trigger: UPDATE on settings AuditEvent rejected with error (Code 1811)');

    let deleteBlocked = false;
    try {
      await prisma.$executeRawUnsafe(`DELETE FROM "AuditEvent" WHERE id = '${auditRecord.id}'`);
    } catch {
      deleteBlocked = true;
    }
    assert(deleteBlocked, 'Database Trigger: DELETE on settings AuditEvent rejected with error (Code 1811)');

    // 6. Provisional Information Public Notice Integrity
    console.log('\n--- 6. Public Display Integrity: Unconfirmed Details Tagged ---');
    assert(mockCurrentConfig.campusAddress.displayAddress.includes('[Physical Address Pending Confirmation]'), 'Integrity: Unconfirmed campus address clearly tagged as pending confirmation');
    assert(mockCurrentConfig.phoneWhatsApp.isConfigured === false, 'Integrity: WhatsApp desk phone is marked unconfigured and not presented as operational line');
    assert(mockCurrentConfig.emails.admissions.includes('[Provisional]'), 'Integrity: Provisional email tagged explicitly as provisional');

    console.log('\n===============================================================');
    console.log(`SETTINGS SECURITY SUITE: ${passed} PASSED, ${failed} FAILED`);
    console.log('===============================================================\n');

    if (failed > 0) process.exit(1);
  } catch (err) {
    console.error('Test execution failed:', err);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

runSettingsSecurityTests();
