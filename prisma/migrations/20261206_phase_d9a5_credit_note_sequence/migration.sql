-- Phase D.9A.5: Database-Atomic Credit Note Number Sequence
-- Replaces non-atomic COUNT(*) + 1 allocation with PostgreSQL nextval('credit_note_number_seq').
-- Preserves CreditNote.creditNoteNumber UNIQUE constraint; sequence gaps on rollback are safe and expected.

CREATE SEQUENCE IF NOT EXISTS "credit_note_number_seq"
  AS BIGINT
  INCREMENT BY 1
  MINVALUE 1
  START WITH 1
  NO CYCLE;

-- Align sequence safely past any pre-existing MKAN/.../CN-XXXXX rows without touching existing records
SELECT setval(
  'credit_note_number_seq',
  GREATEST(
    COALESCE(
      (
        SELECT MAX(CAST(SUBSTRING("creditNoteNumber" FROM 'CN-([0-9]+)$') AS BIGINT))
        FROM "CreditNote"
        WHERE "creditNoteNumber" ~ 'CN-[0-9]+$'
      ),
      0
    ),
    COALESCE((SELECT COUNT(*) FROM "CreditNote"), 0),
    1
  ),
  COALESCE((SELECT COUNT(*) > 0 FROM "CreditNote"), false)
);
