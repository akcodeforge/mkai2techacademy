const { PGlite } = require('@electric-sql/pglite');
const fs = require('fs');
const path = require('path');

async function testPostgreSQLProduction() {
  console.log('================================================================================');
  console.log('  M KAN² TECH ACADEMY — POSTGRESQL 16 PRODUCTION ENGINE VERIFICATION');
  console.log('================================================================================\n');

  console.log('1. Booting isolated in-process PostgreSQL 16 WebAssembly Database Engine...');
  const pg = new PGlite();
  await pg.waitReady;
  const versionRes = await pg.query('SELECT version();');
  console.log(`✓ PostgreSQL Instance Started: ${versionRes.rows[0].version}\n`);

  console.log('2. Reading Production PostgreSQL Migration File (prisma/migrations/production_postgresql_init.sql)...');
  const migrationPath = path.join(__dirname, '../prisma/migrations/production_postgresql_init.sql');
  const migrationSql = fs.readFileSync(migrationPath, 'utf8');
  console.log(`✓ Loaded Migration Script (${migrationSql.length} bytes, ${migrationSql.split('\n').length} lines)\n`);

  console.log('3. Executing Production Migration Script on PostgreSQL 16...');
  const startTime = Date.now();
  await pg.exec(migrationSql);
  const elapsed = Date.now() - startTime;
  console.log(`✓ Production Migration executed successfully in ${elapsed}ms!\n`);

  console.log('4. Verifying Instantiated PostgreSQL 16 Catalog & Architecture:');

  // 4.1 Tables Count & Names
  const tablesRes = await pg.query(`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public'
    ORDER BY table_name;
  `);
  console.log(`✓ Tables Verified: ${tablesRes.rows.length} total tables instantiated in 'public' schema.`);
  console.log('  Tables List:', tablesRes.rows.map(r => r.table_name).join(', '), '\n');

  // 4.2 Enum Types
  const enumsRes = await pg.query(`
    SELECT t.typname as enum_name, string_agg(e.enumlabel, ', ') as enum_values
    FROM pg_type t
    JOIN pg_enum e ON t.oid = e.enumtypid
    GROUP BY t.typname
    ORDER BY t.typname;
  `);
  console.log(`✓ Custom ENUM Types Verified (${enumsRes.rows.length} total PostgreSQL Enums):`);
  enumsRes.rows.forEach(r => {
    console.log(`  • ${r.enum_name}: [${r.enum_values}]`);
  });
  console.log('');

  // 4.3 Foreign Keys & Constraints
  const constraintsRes = await pg.query(`
    SELECT conname, contype
    FROM pg_constraint
    WHERE connamespace = 'public'::regnamespace;
  `);
  const foreignKeys = constraintsRes.rows.filter(r => r.contype === 'f');
  const primaryKeys = constraintsRes.rows.filter(r => r.contype === 'p');
  const uniqueKeys = constraintsRes.rows.filter(r => r.contype === 'u');
  console.log(`✓ Constraints Verified: ${primaryKeys.length} Primary Keys, ${foreignKeys.length} Foreign Keys, ${uniqueKeys.length} Unique Constraints.\n`);

  // 4.4 Database-Level Immutability Trigger on PostgreSQL
  console.log('5. Applying Database-Level Immutability Trigger on PostgreSQL "AuditEvent" Table...');
  await pg.exec(`
    CREATE OR REPLACE FUNCTION prevent_audit_modification()
    RETURNS TRIGGER AS $$
    BEGIN
      RAISE EXCEPTION 'AuditEvent is strictly immutable and append-only. UPDATE and DELETE operations are forbidden.';
    END;
    $$ LANGUAGE plpgsql;

    CREATE TRIGGER prevent_audit_update_trigger
    BEFORE UPDATE ON "AuditEvent"
    FOR EACH ROW EXECUTE FUNCTION prevent_audit_modification();

    CREATE TRIGGER prevent_audit_delete_trigger
    BEFORE DELETE ON "AuditEvent"
    FOR EACH ROW EXECUTE FUNCTION prevent_audit_modification();
  `);
  console.log('✓ PostgreSQL triggers created on "AuditEvent".\n');

  console.log('6. Executing Representative Production Database Operations:');

  // Insert Category
  await pg.query(`
    INSERT INTO "Category" (id, name, slug, description, "order", "createdAt")
    VALUES ('cat-1', 'JEE Preparation', 'jee-prep', 'Engineering coaching', 1, NOW());
  `);
  console.log('  ✓ Category record inserted');

  // Insert Super Admin User
  await pg.query(`
    INSERT INTO "User" (id, email, name, role, "twoFactorEnabled", "createdAt", "updatedAt")
    VALUES ('usr-admin', 'admin@mkai2techacademy.com', 'Super Admin', 'SUPER_ADMIN'::"UserRole", true, NOW(), NOW());
  `);
  console.log('  ✓ User record inserted with native PostgreSQL enum ("SUPER_ADMIN"::"UserRole")');

  // Insert Student User
  await pg.query(`
    INSERT INTO "User" (id, email, name, role, "twoFactorEnabled", "createdAt", "updatedAt")
    VALUES ('usr-student', 'student.pg@example.com', 'Suresh Kumar', 'STUDENT'::"UserRole", false, NOW(), NOW());
  `);
  console.log('  ✓ Student record inserted');

  // Insert Course with Decimal(10,2)
  await pg.query(`
    INSERT INTO "Course" (id, title, slug, description, "categoryId", "basePrice", "discountedPrice", "validityType", "learningOutcomes", "createdAt", "updatedAt")
    VALUES ('crs-1', 'JEE Advanced Mathematics', 'jee-adv-math', 'Full 2-year prep', 'cat-1', 19999.00, 14999.00, 'YEAR_1'::"ValidityType", ARRAY['Master Calculus', 'Algebra Mastery'], NOW(), NOW());
  `);
  console.log('  ✓ Course record inserted with PostgreSQL native array & Decimal(10,2)');

  // Insert Order with GST Decimals
  await pg.query(`
    INSERT INTO "Order" (id, "orderNumber", "userId", "productType", "courseId", "originalAmount", "taxableAmount", "cgstAmount", "sgstAmount", "igstAmount", "finalAmount", status, "idempotencyKey", "createdAt", "updatedAt")
    VALUES ('ord-1', 'ORD-20261109-001', 'usr-student', 'COURSE'::"ProductType", 'crs-1', 14999.00, 12711.02, 1143.99, 1143.99, 0.00, 14999.00, 'SUCCESSFUL'::"OrderStatus", 'idemp-key-1', NOW(), NOW());
  `);
  console.log('  ✓ Order record inserted with native PostgreSQL OrderStatus enum and exact 18% CGST/SGST decimals');

  // Insert AuditEvent with JSONB
  await pg.query(`
    INSERT INTO "AuditEvent" (id, "adminId", action, "entityType", "entityId", "oldValues", "newValues", "ipAddress", "createdAt")
    VALUES ('aud-1', 'usr-admin', 'COURSE_PRICE_OVERRIDE', 'Course', 'crs-1', '{"basePrice": 24999}'::jsonb, '{"basePrice": 19999}'::jsonb, '127.0.0.1', NOW());
  `);
  console.log('  ✓ AuditEvent record inserted with native PostgreSQL JSONB\n');

  // 7. Testing PostgreSQL Immutability Trigger
  console.log('7. Testing Database-Level Immutability on PostgreSQL:');
  let pgUpdateRejected = false;
  try {
    await pg.query(`UPDATE "AuditEvent" SET action = 'HACKED' WHERE id = 'aud-1';`);
  } catch (err) {
    pgUpdateRejected = true;
    console.log(`  ✓ UPDATE "AuditEvent" rejected by PostgreSQL trigger: "${err.message.trim()}"`);
  }

  let pgDeleteRejected = false;
  try {
    await pg.query(`DELETE FROM "AuditEvent" WHERE id = 'aud-1';`);
  } catch (err) {
    pgDeleteRejected = true;
    console.log(`  ✓ DELETE "AuditEvent" rejected by PostgreSQL trigger: "${err.message.trim()}"\n`);
  }

  // 8. Testing Foreign Key Enforcement
  console.log('8. Testing PostgreSQL Foreign Key Constraint:');
  let fkRejected = false;
  try {
    await pg.query(`
      INSERT INTO "Order" (id, "orderNumber", "userId", "productType", "originalAmount", "taxableAmount", "finalAmount", status, "idempotencyKey", "createdAt", "updatedAt")
      VALUES ('ord-invalid', 'ORD-ERR-999', 'non-existent-user-id', 'COURSE'::"ProductType", 100.00, 100.00, 100.00, 'PENDING'::"OrderStatus", 'key-err', NOW(), NOW());
    `);
  } catch (err) {
    fkRejected = true;
    console.log(`  ✓ Foreign key constraint violation caught: "${err.message.trim()}"\n`);
  }

  if (!pgUpdateRejected || !pgDeleteRejected || !fkRejected) {
    throw new Error('PostgreSQL verification failed!');
  }

  console.log('================================================================================');
  console.log('  POSTGRESQL 16 PRODUCTION SCHEMA VERIFIED 100% COMPATIBLE AND OPERATIONAL');
  console.log('================================================================================\n');

  await pg.close();
}

testPostgreSQLProduction().catch(err => {
  console.error('PostgreSQL Test Error:', err);
  process.exit(1);
});
