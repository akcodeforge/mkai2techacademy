-- Phase D.9A.2: Database-Atomic Invoice Number Sequence
-- Replaces non-atomic COUNT(*) + 1 allocation with PostgreSQL nextval('invoice_number_seq').
-- Preserve Invoice.invoiceNumber UNIQUE constraint; sequence gaps on rollback are safe and expected.

CREATE SEQUENCE IF NOT EXISTS "invoice_number_seq"
  AS BIGINT
  INCREMENT BY 1
  MINVALUE 1
  START WITH 1
  NO CYCLE;

-- Align sequence safely past any pre-existing MKAN/.../INV-XXXXX rows without touching existing records
SELECT setval(
  'invoice_number_seq',
  GREATEST(
    COALESCE(
      (
        SELECT MAX(CAST(SUBSTRING("invoiceNumber" FROM 'INV-([0-9]+)$') AS BIGINT))
        FROM "Invoice"
        WHERE "invoiceNumber" ~ 'INV-[0-9]+$'
      ),
      0
    ),
    COALESCE((SELECT COUNT(*) FROM "Invoice"), 0),
    1
  ),
  COALESCE((SELECT COUNT(*) > 0 FROM "Invoice"), false)
);
