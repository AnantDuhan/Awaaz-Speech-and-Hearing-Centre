// Applies any database migrations that haven't run yet: npm run db:migrate
import { loadConfig } from "../config";
import { connect } from "../db/client";

const config = loadConfig();
const database = await connect(config.DATABASE_URL);
await database.migrate();
await database.close();
console.log("Database is up to date.");
