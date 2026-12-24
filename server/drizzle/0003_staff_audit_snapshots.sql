ALTER TABLE "audit_log" DROP CONSTRAINT "audit_log_user_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "audit_log" ADD COLUMN "user_name" text;
--> statement-breakpoint
DROP TRIGGER "audit_log_guard" ON "audit_log";
--> statement-breakpoint
UPDATE "audit_log"
SET "user_name" = "users"."name"
FROM "users"
WHERE "audit_log"."user_id" = "users"."id";
--> statement-breakpoint
CREATE TRIGGER audit_log_guard BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION audit_log_guard();