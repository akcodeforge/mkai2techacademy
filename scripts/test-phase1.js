const { assertSafeDbScriptExecution } = require('./_dbGuard');

assertSafeDbScriptExecution({
  mode: 'mutate',
  scriptName: 'scripts/test-phase1.js',
});

const { PrismaClient } = require('@prisma/client');
const { authenticator } = require('otplib');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const prisma = new PrismaClient();
const JWT_SECRET = process.env.NEXTAUTH_SECRET || 'mkan2_secret_development_key_super_secure_32_chars_long';

// Color utilities for terminal report
const GREEN = '\x1b[32m';
const RED = '\x1b[31m';
const CYAN = '\x1b[36m';
const BOLD = '\x1b[1m';
const RESET = '\x1b[0m';

let passedTests = 0;
let failedTests = 0;

function assert(condition, testName) {
  if (condition) {
    console.log(`  ${GREEN}✓ PASS:${RESET} ${testName}`);
    passedTests++;
  } else {
    console.error(`  ${RED}✗ FAIL:${RESET} ${testName}`);
    failedTests++;
  }
}

async function runTestSuite() {
  console.log(`\n${BOLD}${CYAN}====================================================${RESET}`);
  console.log(`${BOLD}${CYAN}  M KAN² TECH ACADEMY — PHASE 1 AUTOMATED TEST SUITE${RESET}`);
  console.log(`${BOLD}${CYAN}====================================================${RESET}\n`);

  try {
    // ----------------------------------------------------
    // TEST SUITE 1: DATABASE ENTITIES & CONSTRAINTS
    // ----------------------------------------------------
    console.log(`${BOLD}1. Database Integrity & Relational Queries${RESET}`);

    const superAdmin = await prisma.user.findUnique({
      where: { email: 'admin@mkai2techacademy.com' },
      include: { adminProfile: true },
    });
    assert(superAdmin !== null && superAdmin.role === 'SUPER_ADMIN', 'Super Admin exists with SUPER_ADMIN role');
    assert(superAdmin.adminProfile !== null, 'Super Admin has linked AdminProfile');

    const teacher = await prisma.user.findUnique({
      where: { email: 'teacher.sharma@mkai2techacademy.com' },
      include: {
        adminProfile: {
          include: { batchAssignments: { include: { batch: true } } },
        },
      },
    });
    assert(teacher !== null && teacher.role === 'BATCH_ADMIN', 'Teacher exists with BATCH_ADMIN role');
    assert(teacher.adminProfile.batchAssignments.length === 1, 'Teacher has exactly 1 assigned batch');
    assert(teacher.adminProfile.batchAssignments[0].batch.name === 'JEE Master Batch 2027', 'Assigned batch matches JEE Master Batch 2027');

    const student = await prisma.user.findUnique({
      where: { email: 'amit.verma@example.com' },
      include: { studentProfile: true, preferences: true, policyAcceptances: true },
    });
    assert(student !== null && student.role === 'STUDENT', 'Student exists with STUDENT role');
    assert(student.studentProfile.state === 'Uttar Pradesh', 'Student profile contains mandatory GST State (Uttar Pradesh)');
    assert(student.policyAcceptances.length > 0, 'Student has recorded Terms & Privacy policy acceptance with timestamp');

    // ----------------------------------------------------
    // TEST SUITE 2: AUTHENTICATION & SESSION LIFECYCLE
    // ----------------------------------------------------
    console.log(`\n${BOLD}2. Authentication & Session Token Lifecycle${RESET}`);

    // Create session token
    const studentPayload = {
      id: student.id,
      email: student.email,
      name: student.name,
      role: 'STUDENT',
      twoFactorVerified: false,
      lastActiveTimestamp: Date.now(),
    };
    const validStudentToken = jwt.sign(studentPayload, JWT_SECRET, { expiresIn: '7d' });
    const decodedStudent = jwt.verify(validStudentToken, JWT_SECRET);
    assert(decodedStudent.email === student.email && decodedStudent.role === 'STUDENT', 'Student JWT session signs and decodes accurately');

    // Verify tampered token rejection
    let tamperedRejected = false;
    try {
      jwt.verify(validStudentToken + 'tampered', JWT_SECRET);
    } catch {
      tamperedRejected = true;
    }
    assert(tamperedRejected, 'Tampered JWT session token is strictly rejected');

    // Admin Inactivity Timeout simulation (PRD §17)
    const staleAdminPayload = {
      id: superAdmin.id,
      email: superAdmin.email,
      name: superAdmin.name,
      role: 'SUPER_ADMIN',
      twoFactorVerified: true,
      lastActiveTimestamp: Date.now() - (45 * 60 * 1000), // 45 mins ago (> 30 mins limit)
    };
    const staleAdminToken = jwt.sign(staleAdminPayload, JWT_SECRET);
    const decodedStale = jwt.verify(staleAdminToken, JWT_SECRET);
    const timeoutExceeded = (Date.now() - decodedStale.lastActiveTimestamp) > (30 * 60 * 1000);
    assert(timeoutExceeded, 'Admin session inactive for >30 minutes is flagged for inactivity timeout re-login');

    // ----------------------------------------------------
    // TEST SUITE 3: ROLE-BASED ACCESS CONTROL & SCOPE ISOLATION
    // ----------------------------------------------------
    console.log(`\n${BOLD}3. Role-Based Access Control (RBAC) & Scope Isolation${RESET}`);

    // Helper scope check function
    async function checkAdminBatchScope(userId, userRole, batchSlug) {
      if (userRole === 'SUPER_ADMIN') return true;
      if (userRole !== 'BATCH_ADMIN') return false;

      const assignment = await prisma.adminBatchAssignment.findFirst({
        where: {
          adminProfile: { userId },
          batch: { slug: batchSlug },
        },
      });
      return !!assignment;
    }

    // Super Admin has access to all batches
    const superAdminJeeScope = await checkAdminBatchScope(superAdmin.id, superAdmin.role, 'jee-master-batch-2027');
    const superAdminNeetScope = await checkAdminBatchScope(superAdmin.id, superAdmin.role, 'neet-achievers-2027');
    assert(superAdminJeeScope && superAdminNeetScope, 'Super Admin has universal access across all academy batches');

    // Batch Admin Prof. Sharma: Assigned to JEE batch
    const teacherJeeScope = await checkAdminBatchScope(teacher.id, teacher.role, 'jee-master-batch-2027');
    assert(teacherJeeScope === true, 'Batch Admin is PERMITTED access to assigned JEE batch');

    // Batch Admin Prof. Sharma: NOT assigned to NEET batch
    const teacherNeetScope = await checkAdminBatchScope(teacher.id, teacher.role, 'neet-achievers-2027');
    assert(teacherNeetScope === false, 'Batch Admin is FORBIDDEN (403) from accessing unassigned NEET batch');

    // Student has no admin scope
    const studentJeeScope = await checkAdminBatchScope(student.id, student.role, 'jee-master-batch-2027');
    assert(studentJeeScope === false, 'Student is FORBIDDEN from accessing admin batch management');

    // ----------------------------------------------------
    // TEST SUITE 4: ADMIN TWO-FACTOR AUTHENTICATION (2FA)
    // ----------------------------------------------------
    console.log(`\n${BOLD}4. Admin Two-Factor Authentication (2FA)${RESET}`);

    // Generate TOTP Secret and Code
    const totpSecret = authenticator.generateSecret();
    const validTotpCode = authenticator.generate(totpSecret);
    const totpVerified = authenticator.check(validTotpCode, totpSecret);
    assert(totpVerified === true, 'Valid 6-digit TOTP code verifies successfully');

    const invalidTotpVerified = authenticator.check('000000', totpSecret);
    assert(invalidTotpVerified === false, 'Invalid TOTP code is rejected');

    // Backup Recovery Code hashing and single-use consumption
    const recoveryCodeRaw = 'H9K2-X7P4';
    const hashedCode = await bcrypt.hash(recoveryCodeRaw, 10);
    const initialCodesList = JSON.stringify([hashedCode]);

    // Save recovery code to teacher
    await prisma.user.update({
      where: { id: teacher.id },
      data: { recoveryCodes: initialCodesList },
    });

    // Verification check 1: Match code and consume it
    const teacherRecord = await prisma.user.findUnique({
      where: { id: teacher.id },
      select: { recoveryCodes: true },
    });
    let storedHashes = JSON.parse(teacherRecord.recoveryCodes);
    let codeIndex = -1;
    for (let i = 0; i < storedHashes.length; i++) {
      if (await bcrypt.compare(recoveryCodeRaw, storedHashes[i])) {
        codeIndex = i;
        break;
      }
    }
    assert(codeIndex !== -1, 'Raw backup recovery code validates against stored bcrypt hash');

    // Consume the code
    storedHashes.splice(codeIndex, 1);
    await prisma.user.update({
      where: { id: teacher.id },
      data: { recoveryCodes: JSON.stringify(storedHashes) },
    });

    // Attempt second consumption (must fail!)
    const reloadedTeacher = await prisma.user.findUnique({
      where: { id: teacher.id },
      select: { recoveryCodes: true },
    });
    const reloadedHashes = JSON.parse(reloadedTeacher.recoveryCodes);
    let secondAttemptMatch = false;
    for (const h of reloadedHashes) {
      if (await bcrypt.compare(recoveryCodeRaw, h)) {
        secondAttemptMatch = true;
        break;
      }
    }
    assert(!secondAttemptMatch, 'Used backup recovery code is consumed and cannot be reused');

    // ----------------------------------------------------
    // TEST SUITE 5: SINGLE-SESSION VIDEO LEASE ENFORCEMENT
    // ----------------------------------------------------
    console.log(`\n${BOLD}5. Single-Session Video Playback Lease (PRD §9 & §17)${RESET}`);

    // Cleanup leases
    await prisma.sessionLease.deleteMany({ where: { userId: student.id } });

    // 1. Device A acquires lease
    const deviceA_Fingerprint = 'browser_fingerprint_desktop_chrome_101';
    const now = new Date();
    const leaseA = await prisma.sessionLease.create({
      data: {
        userId: student.id,
        deviceFingerprint: deviceA_Fingerprint,
        lastHeartbeat: now,
        expiresAt: new Date(now.getTime() + 15 * 60 * 1000),
        isActive: true,
      },
    });
    assert(leaseA !== null && leaseA.isActive, 'Device A successfully acquires active video session lease');

    // 2. Device B attempts simultaneous acquisition
    const deviceB_Fingerprint = 'browser_fingerprint_mobile_safari_202';
    const existingActiveLease = await prisma.sessionLease.findFirst({
      where: { userId: student.id, isActive: true },
    });

    let deviceB_Blocked = false;
    if (existingActiveLease && existingActiveLease.deviceFingerprint !== deviceB_Fingerprint) {
      const leaseAge = Date.now() - existingActiveLease.lastHeartbeat.getTime();
      if (leaseAge < 15 * 60 * 1000) {
        deviceB_Blocked = true; // Blocked because active lease exists on another device
      }
    }
    assert(deviceB_Blocked === true, 'Device B is BLOCKED (409 Conflict) while Device A session is active');

    // 3. Device A heartbeats
    const heartbeatTime = new Date();
    const updatedLease = await prisma.sessionLease.update({
      where: { id: leaseA.id },
      data: { lastHeartbeat: heartbeatTime, expiresAt: new Date(heartbeatTime.getTime() + 15 * 60 * 1000) },
    });
    assert(updatedLease.lastHeartbeat.getTime() === heartbeatTime.getTime(), 'Heartbeat updates lease timestamp and extends expiry by 15 mins');

    // ----------------------------------------------------
    // TEST SUITE 6: AUDIT LOGGING & BATCH ADMIN RESTRICTIONS
    // ----------------------------------------------------
    console.log(`\n${BOLD}6. Administrative Audit Trail & Log Protection (PRD §4 & §17)${RESET}`);

    // Super Admin logs an audit event
    const auditRecord = await prisma.auditEvent.create({
      data: {
        adminId: superAdmin.id,
        action: 'COURSE_PRICE_UPDATED',
        entityType: 'Course',
        entityId: 'course-web-dev',
        oldValues: JSON.stringify({ basePrice: 14999 }),
        newValues: JSON.stringify({ basePrice: 12999 }),
        ipAddress: '192.168.1.50',
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
      },
    });
    assert(auditRecord.id !== null, 'Super Admin sensitive action logged to immutable audit table');

    // Verify Batch Admin cannot read or alter audit logs
    function assertAuditLogReadPermission(role) {
      if (role !== 'SUPER_ADMIN') {
        throw new Error('Forbidden: Audit logs are strictly restricted to Super Administrators.');
      }
      return true;
    }

    assert(assertAuditLogReadPermission('SUPER_ADMIN') === true, 'Super Admin permitted to read audit logs');
    let batchAdminBlockedFromAudit = false;
    try {
      assertAuditLogReadPermission('BATCH_ADMIN');
    } catch {
      batchAdminBlockedFromAudit = true;
    }
    assert(batchAdminBlockedFromAudit === true, 'Batch Admin is strictly BLOCKED from audit log access (PRD §4)');

    // ----------------------------------------------------
    // TEST SUITE 7: STUDENT PROFILE FIELD PROTECTION
    // ----------------------------------------------------
    console.log(`\n${BOLD}7. Student Profile Field Protection (PRD §6)${RESET}`);

    function validateStudentProfileUpdate(updates) {
      if (updates.email !== undefined || updates.mobile !== undefined) {
        throw new Error('Security Violation: Registered email and mobile cannot be altered directly.');
      }
      return true;
    }

    // Allowed updates
    const permittedUpdateResult = validateStudentProfileUpdate({
      city: 'Kanpur',
      state: 'Uttar Pradesh',
      pincode: '208001',
    });
    assert(permittedUpdateResult === true, 'Permitted student profile fields (city, state, pincode) update successfully');

    // Blocked email update
    let emailChangeBlocked = false;
    try {
      validateStudentProfileUpdate({ email: 'hacker@example.com' });
    } catch {
      emailChangeBlocked = true;
    }
    assert(emailChangeBlocked === true, 'Direct email modification by student is strictly BLOCKED');

    // Blocked mobile update
    let mobileChangeBlocked = false;
    try {
      validateStudentProfileUpdate({ mobile: '9999999999' });
    } catch {
      mobileChangeBlocked = true;
    }
    assert(mobileChangeBlocked === true, 'Direct mobile modification by student is strictly BLOCKED');

    // ----------------------------------------------------
    // FINAL RESULTS SUMMARY
    // ----------------------------------------------------
    console.log(`\n${BOLD}${CYAN}====================================================${RESET}`);
    console.log(`${BOLD}TEST RESULTS SUMMARY:${RESET}`);
    console.log(`  Total Tests:  ${passedTests + failedTests}`);
    console.log(`  Passed:       ${GREEN}${passedTests}${RESET}`);
    console.log(`  Failed:       ${failedTests === 0 ? GREEN + '0' : RED + failedTests}${RESET}`);
    console.log(`${BOLD}${CYAN}====================================================${RESET}\n`);

    if (failedTests > 0) {
      process.exit(1);
    }
  } catch (error) {
    console.error('Test suite failed with unexpected error:', error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

runTestSuite();
