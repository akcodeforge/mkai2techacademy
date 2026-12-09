BEGIN;

-- Phase D.11.3X: Atomic Defensive Reconciliation Migration
-- Explicit BEGIN / COMMIT ensures all DDL and catalog validations are atomic.

-- 1. Refund.manualRefundRef
ALTER TABLE public."Refund" ADD COLUMN IF NOT EXISTS "manualRefundRef" TEXT;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'Refund' AND column_name = 'manualRefundRef'
      AND udt_name = 'text' AND is_nullable = 'YES'
      AND column_default IS NULL
      AND is_identity = 'NO' AND is_generated = 'NEVER'
  ) THEN
    RAISE EXCEPTION 'Incompatible public."Refund"."manualRefundRef" definition';
  END IF;
END $$;

-- 2. PaymentSetting
CREATE TABLE IF NOT EXISTS public."PaymentSetting" (
  "id" TEXT NOT NULL DEFAULT 'default',
  "isManualUpiEnabled" BOOLEAN NOT NULL DEFAULT true,
  "upiId" TEXT NOT NULL DEFAULT '',
  "displayName" TEXT NOT NULL DEFAULT 'M KAI² TECH ACADEMY',
  "qrImageUrl" TEXT,
  "studentInstructions" TEXT NOT NULL DEFAULT 'Scan the QR code or pay via UPI ID for the exact payable amount, then enter your 12-digit UTR / transaction reference number below.',
  "supportContact" TEXT,
  "updatedBy" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PaymentSetting_pkey" PRIMARY KEY ("id")
);

DO $$
DECLARE v_bad INT;
BEGIN
  SELECT COUNT(*) INTO v_bad
  FROM (VALUES
    ('id', 'text', 'NO', NULL::int, '''default''::text'),
    ('isManualUpiEnabled', 'bool', 'NO', NULL::int, 'true'),
    ('upiId', 'text', 'NO', NULL::int, '''''::text'),
    ('displayName', 'text', 'NO', NULL::int, '''M KAI² TECH ACADEMY''::text'),
    ('qrImageUrl', 'text', 'YES', NULL::int, NULL),
    ('studentInstructions', 'text', 'NO', NULL::int, '''Scan the QR code or pay via UPI ID for the exact payable amount, then enter your 12-digit UTR / transaction reference number below.''::text'),
    ('supportContact', 'text', 'YES', NULL::int, NULL),
    ('updatedBy', 'text', 'YES', NULL::int, NULL),
    ('updatedAt', 'timestamp', 'NO', 3, NULL)
  ) AS exp(col, udt, nul, dtp, def)
  LEFT JOIN information_schema.columns c
    ON c.table_schema = 'public' AND c.table_name = 'PaymentSetting'
   AND c.column_name = exp.col AND c.udt_name = exp.udt AND c.is_nullable = exp.nul
   AND c.datetime_precision IS NOT DISTINCT FROM exp.dtp
   AND c.column_default IS NOT DISTINCT FROM exp.def
   AND c.is_identity = 'NO' AND c.is_generated = 'NEVER'
  WHERE c.column_name IS NULL;

  IF v_bad > 0 THEN
    RAISE EXCEPTION 'public."PaymentSetting" has % missing or incompatible column(s)', v_bad;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE connamespace = 'public'::regnamespace
      AND conrelid = 'public."PaymentSetting"'::regclass
      AND conname = 'PaymentSetting_pkey' AND contype = 'p'
      AND convalidated = true
      AND pg_get_constraintdef(oid) = 'PRIMARY KEY (id)'
  ) THEN
    RAISE EXCEPTION 'Incompatible or missing PaymentSetting_pkey';
  END IF;
END $$;

-- 3. ManualUpiSubmission
CREATE TABLE IF NOT EXISTS public."ManualUpiSubmission" (
  "id" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "utrNumber" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING_VERIFICATION',
  "rejectionReason" TEXT,
  "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "reviewedByAdminId" TEXT,
  "reviewedAt" TIMESTAMP(3),
  CONSTRAINT "ManualUpiSubmission_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ManualUpiSubmission_utrNumber_key"
  ON public."ManualUpiSubmission"("utrNumber");
CREATE INDEX IF NOT EXISTS "ManualUpiSubmission_orderId_status_idx"
  ON public."ManualUpiSubmission"("orderId", "status");

DO $$
DECLARE v_bad INT;
BEGIN
  SELECT COUNT(*) INTO v_bad
  FROM (VALUES
    ('id', 'text', 'NO', NULL::int, NULL),
    ('orderId', 'text', 'NO', NULL::int, NULL),
    ('utrNumber', 'text', 'NO', NULL::int, NULL),
    ('status', 'text', 'NO', NULL::int, '''PENDING_VERIFICATION''::text'),
    ('rejectionReason', 'text', 'YES', NULL::int, NULL),
    ('submittedAt', 'timestamp', 'NO', 3, 'CURRENT_TIMESTAMP'),
    ('reviewedByAdminId', 'text', 'YES', NULL::int, NULL),
    ('reviewedAt', 'timestamp', 'YES', 3, NULL)
  ) AS exp(col, udt, nul, dtp, def)
  LEFT JOIN information_schema.columns c
    ON c.table_schema = 'public' AND c.table_name = 'ManualUpiSubmission'
   AND c.column_name = exp.col AND c.udt_name = exp.udt AND c.is_nullable = exp.nul
   AND c.datetime_precision IS NOT DISTINCT FROM exp.dtp
   AND c.column_default IS NOT DISTINCT FROM exp.def
   AND c.is_identity = 'NO' AND c.is_generated = 'NEVER'
  WHERE c.column_name IS NULL;

  IF v_bad > 0 THEN
    RAISE EXCEPTION 'public."ManualUpiSubmission" has % missing or incompatible column(s)', v_bad;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE connamespace = 'public'::regnamespace
      AND conrelid = 'public."ManualUpiSubmission"'::regclass
      AND conname = 'ManualUpiSubmission_pkey' AND contype = 'p'
      AND convalidated = true
      AND pg_get_constraintdef(oid) = 'PRIMARY KEY (id)'
  ) THEN
    RAISE EXCEPTION 'Incompatible or missing ManualUpiSubmission_pkey';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_index i
    JOIN pg_class ic ON ic.oid = i.indexrelid
    JOIN pg_am am ON am.oid = ic.relam
    WHERE i.indrelid = 'public."ManualUpiSubmission"'::regclass
      AND ic.relname = 'ManualUpiSubmission_utrNumber_key'
      AND i.indisunique = true AND am.amname = 'btree'
      AND i.indnatts = 1 AND i.indnkeyatts = 1
      AND i.indisvalid = true AND i.indisready = true AND i.indislive = true
      AND i.indpred IS NULL AND i.indexprs IS NULL
      AND (SELECT ARRAY_AGG(a.attname ORDER BY k.ord)
           FROM unnest(i.indkey) WITH ORDINALITY AS k(attnum, ord)
           JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = k.attnum) = ARRAY['utrNumber']::name[]
  ) THEN
    RAISE EXCEPTION 'Incompatible ManualUpiSubmission_utrNumber_key';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_index i
    JOIN pg_class ic ON ic.oid = i.indexrelid
    JOIN pg_am am ON am.oid = ic.relam
    WHERE i.indrelid = 'public."ManualUpiSubmission"'::regclass
      AND ic.relname = 'ManualUpiSubmission_orderId_status_idx'
      AND i.indisunique = false AND am.amname = 'btree'
      AND i.indnatts = 2 AND i.indnkeyatts = 2
      AND i.indisvalid = true AND i.indisready = true AND i.indislive = true
      AND i.indpred IS NULL AND i.indexprs IS NULL
      AND (SELECT ARRAY_AGG(a.attname ORDER BY k.ord)
           FROM unnest(i.indkey) WITH ORDINALITY AS k(attnum, ord)
           JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = k.attnum) = ARRAY['orderId', 'status']::name[]
  ) THEN
    RAISE EXCEPTION 'Incompatible ManualUpiSubmission_orderId_status_idx';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE connamespace = 'public'::regnamespace
      AND conrelid = 'public."ManualUpiSubmission"'::regclass
      AND conname = 'ManualUpiSubmission_orderId_fkey'
  ) THEN
    ALTER TABLE public."ManualUpiSubmission"
      ADD CONSTRAINT "ManualUpiSubmission_orderId_fkey"
      FOREIGN KEY ("orderId") REFERENCES public."Order"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  ELSIF NOT EXISTS (
    SELECT 1 FROM pg_constraint c
    WHERE c.connamespace = 'public'::regnamespace
      AND c.conrelid = 'public."ManualUpiSubmission"'::regclass
      AND c.conname = 'ManualUpiSubmission_orderId_fkey'
      AND c.contype = 'f' AND c.confrelid = 'public."Order"'::regclass
      AND c.confdeltype = 'c' AND c.confupdtype = 'c'
      AND c.confmatchtype = 's' AND c.condeferrable = false AND c.condeferred = false
      AND c.convalidated = true
      AND (SELECT ARRAY_AGG(a.attname ORDER BY k.ord)
           FROM unnest(c.conkey) WITH ORDINALITY AS k(attnum, ord)
           JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum) = ARRAY['orderId']::name[]
      AND (SELECT ARRAY_AGG(a.attname ORDER BY k.ord)
           FROM unnest(c.confkey) WITH ORDINALITY AS k(attnum, ord)
           JOIN pg_attribute a ON a.attrelid = c.confrelid AND a.attnum = k.attnum) = ARRAY['id']::name[]
  ) THEN
    RAISE EXCEPTION 'Incompatible ManualUpiSubmission_orderId_fkey';
  END IF;
END $$;

-- 4. ManualUpiProofFile
CREATE TABLE IF NOT EXISTS public."ManualUpiProofFile" (
  "id" TEXT NOT NULL,
  "submissionId" TEXT NOT NULL,
  "mimeType" TEXT NOT NULL,
  "sizeBytes" INTEGER NOT NULL,
  "data" BYTEA NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ManualUpiProofFile_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ManualUpiProofFile_submissionId_key"
  ON public."ManualUpiProofFile"("submissionId");

DO $$
DECLARE v_bad INT;
BEGIN
  SELECT COUNT(*) INTO v_bad
  FROM (VALUES
    ('id', 'text', 'NO', NULL::int, NULL),
    ('submissionId', 'text', 'NO', NULL::int, NULL),
    ('mimeType', 'text', 'NO', NULL::int, NULL),
    ('sizeBytes', 'int4', 'NO', NULL::int, NULL),
    ('data', 'bytea', 'NO', NULL::int, NULL),
    ('createdAt', 'timestamp', 'NO', 3, 'CURRENT_TIMESTAMP')
  ) AS exp(col, udt, nul, dtp, def)
  LEFT JOIN information_schema.columns c
    ON c.table_schema = 'public' AND c.table_name = 'ManualUpiProofFile'
   AND c.column_name = exp.col AND c.udt_name = exp.udt AND c.is_nullable = exp.nul
   AND c.datetime_precision IS NOT DISTINCT FROM exp.dtp
   AND c.column_default IS NOT DISTINCT FROM exp.def
   AND c.is_identity = 'NO' AND c.is_generated = 'NEVER'
  WHERE c.column_name IS NULL;

  IF v_bad > 0 THEN
    RAISE EXCEPTION 'public."ManualUpiProofFile" has % missing or incompatible column(s)', v_bad;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE connamespace = 'public'::regnamespace
      AND conrelid = 'public."ManualUpiProofFile"'::regclass
      AND conname = 'ManualUpiProofFile_pkey' AND contype = 'p'
      AND convalidated = true
      AND pg_get_constraintdef(oid) = 'PRIMARY KEY (id)'
  ) THEN
    RAISE EXCEPTION 'Incompatible or missing ManualUpiProofFile_pkey';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_index i
    JOIN pg_class ic ON ic.oid = i.indexrelid
    JOIN pg_am am ON am.oid = ic.relam
    WHERE i.indrelid = 'public."ManualUpiProofFile"'::regclass
      AND ic.relname = 'ManualUpiProofFile_submissionId_key'
      AND i.indisunique = true AND am.amname = 'btree'
      AND i.indnatts = 1 AND i.indnkeyatts = 1
      AND i.indisvalid = true AND i.indisready = true AND i.indislive = true
      AND i.indpred IS NULL AND i.indexprs IS NULL
      AND (SELECT ARRAY_AGG(a.attname ORDER BY k.ord)
           FROM unnest(i.indkey) WITH ORDINALITY AS k(attnum, ord)
           JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = k.attnum) = ARRAY['submissionId']::name[]
  ) THEN
    RAISE EXCEPTION 'Incompatible ManualUpiProofFile_submissionId_key';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE connamespace = 'public'::regnamespace
      AND conrelid = 'public."ManualUpiProofFile"'::regclass
      AND conname = 'ManualUpiProofFile_submissionId_fkey'
  ) THEN
    ALTER TABLE public."ManualUpiProofFile"
      ADD CONSTRAINT "ManualUpiProofFile_submissionId_fkey"
      FOREIGN KEY ("submissionId") REFERENCES public."ManualUpiSubmission"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  ELSIF NOT EXISTS (
    SELECT 1 FROM pg_constraint c
    WHERE c.connamespace = 'public'::regnamespace
      AND c.conrelid = 'public."ManualUpiProofFile"'::regclass
      AND c.conname = 'ManualUpiProofFile_submissionId_fkey'
      AND c.contype = 'f' AND c.confrelid = 'public."ManualUpiSubmission"'::regclass
      AND c.confdeltype = 'c' AND c.confupdtype = 'c'
      AND c.confmatchtype = 's' AND c.condeferrable = false AND c.condeferred = false
      AND c.convalidated = true
      AND (SELECT ARRAY_AGG(a.attname ORDER BY k.ord)
           FROM unnest(c.conkey) WITH ORDINALITY AS k(attnum, ord)
           JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum) = ARRAY['submissionId']::name[]
      AND (SELECT ARRAY_AGG(a.attname ORDER BY k.ord)
           FROM unnest(c.confkey) WITH ORDINALITY AS k(attnum, ord)
           JOIN pg_attribute a ON a.attrelid = c.confrelid AND a.attnum = k.attnum) = ARRAY['id']::name[]
  ) THEN
    RAISE EXCEPTION 'Incompatible ManualUpiProofFile_submissionId_fkey';
  END IF;
END $$;

COMMIT;
