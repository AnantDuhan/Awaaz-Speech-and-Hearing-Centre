import { sql } from "drizzle-orm";
import type { Db } from "../db/client";
import { patients } from "../db/schema";

type PatientCrNoExecutor = Pick<Db, "select" | "execute">;

export function patientRegistrationYear(date = new Date()) {
  return Number(new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Kolkata", year: "numeric" }).format(date));
}

export async function nextPatientCrNo(db: PatientCrNoExecutor, date?: Date) {
  // The surrounding transaction holds this lock until the patient is inserted.
  await db.execute(sql`LOCK TABLE ${patients} IN SHARE ROW EXCLUSIVE MODE`);
  const registrationYear = patientRegistrationYear(date ?? new Date());
  const pattern = `^CR-${registrationYear}-([0-9]+)$`;
  const [latest] = await db
    .select({ number: sql<number>`coalesce(max(substring(${patients.crNo} from ${pattern})::integer), 0)` })
    .from(patients);
  return `CR-${registrationYear}-${String(latest.number + 1).padStart(3, "0")}`;
}
