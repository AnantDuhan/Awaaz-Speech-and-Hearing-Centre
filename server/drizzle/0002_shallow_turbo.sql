CREATE SEQUENCE "patients_cr_no_seq";--> statement-breakpoint
SELECT setval(
	'patients_cr_no_seq',
	COALESCE(MAX((substring("cr_no" from '^CR-([0-9]+)$'))::bigint), 0) + 1,
	false
) FROM "patients";--> statement-breakpoint
UPDATE "patients"
SET "cr_no" = 'CR-' || lpad(nextval('patients_cr_no_seq')::text, 6, '0')
WHERE "cr_no" IS NULL OR "cr_no" = '';--> statement-breakpoint
ALTER SEQUENCE "patients_cr_no_seq" OWNED BY "patients"."cr_no";--> statement-breakpoint
ALTER TABLE "patients" ALTER COLUMN "cr_no" SET DEFAULT 'CR-' || lpad(nextval('patients_cr_no_seq')::text, 6, '0');--> statement-breakpoint
ALTER TABLE "patients" ALTER COLUMN "cr_no" SET NOT NULL;