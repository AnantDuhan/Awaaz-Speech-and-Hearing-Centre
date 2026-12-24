-- The audit log can only grow. No one, not even the API's own code, can change an
-- entry, and entries can't be deleted until they're a year old (the DPDP Rules ask
-- for logs to be kept at least that long).
CREATE FUNCTION audit_log_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'audit_log entries cannot be changed';
  ELSIF TG_OP = 'TRUNCATE' THEN
    RAISE EXCEPTION 'audit_log cannot be emptied';
  ELSIF OLD.at > now() - interval '1 year' THEN
    RAISE EXCEPTION 'audit_log entries must be kept for at least a year';
  END IF;
  RETURN OLD;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER audit_log_guard BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION audit_log_guard();
--> statement-breakpoint
-- TRUNCATE skips row triggers, so it's blocked separately.
CREATE TRIGGER audit_log_no_truncate BEFORE TRUNCATE ON audit_log
  FOR EACH STATEMENT EXECUTE FUNCTION audit_log_guard();
