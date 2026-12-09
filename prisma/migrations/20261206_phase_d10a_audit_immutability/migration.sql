-- Phase D.10A (M1): Persistent PostgreSQL AuditEvent Immutability
-- Replaces legacy DEV triggers (if present) and prohibits UPDATE and DELETE operations
-- on public."AuditEvent" at the database trigger layer with SQLSTATE 42501.
-- INSERT operations remain unaffected.

DROP TRIGGER IF EXISTS "prevent_audit_update_trigger" ON public."AuditEvent";
DROP TRIGGER IF EXISTS "prevent_audit_delete_trigger" ON public."AuditEvent";

CREATE OR REPLACE FUNCTION public."prevent_audit_event_mutation"()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'AuditEvent records are immutable: % operations are prohibited.', TG_OP
    USING ERRCODE = '42501';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS "audit_event_immutable_update" ON public."AuditEvent";
CREATE TRIGGER "audit_event_immutable_update"
  BEFORE UPDATE ON public."AuditEvent"
  FOR EACH ROW
  EXECUTE FUNCTION public."prevent_audit_event_mutation"();

DROP TRIGGER IF EXISTS "audit_event_immutable_delete" ON public."AuditEvent";
CREATE TRIGGER "audit_event_immutable_delete"
  BEFORE DELETE ON public."AuditEvent"
  FOR EACH ROW
  EXECUTE FUNCTION public."prevent_audit_event_mutation"();
