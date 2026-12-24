#!/usr/bin/env bash
set -euo pipefail

: "${DATABASE_URL:?Set DATABASE_URL to the restored PostgreSQL database.}"
psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 <<'SQL'
DO $$
BEGIN
  IF to_regclass('public.patients') IS NULL
     OR to_regclass('public.reports') IS NULL
     OR to_regclass('public.report_versions') IS NULL
     OR to_regclass('public.appointments') IS NULL
     OR to_regclass('public.privacy_requests') IS NULL
     OR to_regclass('public.audit_log') IS NULL THEN
    RAISE EXCEPTION 'Restore is missing one or more required tables.';
  END IF;
END
$$;
SELECT current_database() AS restored_database,
       (SELECT count(*) FROM patients) AS patients,
       (SELECT count(*) FROM reports) AS reports,
       (SELECT count(*) FROM audit_log) AS audit_entries;
SQL
