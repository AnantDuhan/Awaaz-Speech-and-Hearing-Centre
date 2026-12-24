// Adds the four branches and the first admin account: npm run seed
// Safe to run again: existing branches are left alone, and no admin is added if one exists.
//
//   SEED_ADMIN_EMAIL=you@example.com SEED_ADMIN_NAME="Your Name" npm run seed
//
// The admin gets a temporary password (SEED_ADMIN_PASSWORD, or a random one printed
// once below) and must change it at first sign-in.
import { randomBytes } from "node:crypto";
import { loadConfig } from "../config";
import { connect, type Db } from "../db/client";
import { seedBranches, seedFirstAdmin } from "../db/seed";

const config = loadConfig();
const database = await connect(config.DATABASE_URL);
await database.migrate();
const db: Db = database.db;

const added = await seedBranches(db);
console.log(added.length ? `Added branches: ${added.join(", ")}` : "Branches already exist.");

const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
if (email) {
  const password = process.env.SEED_ADMIN_PASSWORD || randomBytes(9).toString("base64url");
  const created = await seedFirstAdmin(db, {
    name: process.env.SEED_ADMIN_NAME?.trim() || "Clinic admin",
    email,
    password,
  });
  if (created) {
    console.log(`Admin account created for ${email}.`);
    if (!process.env.SEED_ADMIN_PASSWORD) console.log(`Temporary password (shown once): ${password}`);
  } else {
    console.log("An admin account already exists; none added.");
  }
} else {
  console.log("Set SEED_ADMIN_EMAIL to create the first admin account.");
}

await database.close();
