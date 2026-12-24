import { createApp } from "./app";
import { loadConfig } from "./config";
import { connect } from "./db/client";

const config = loadConfig();
const database = await connect(config.DATABASE_URL);
if (process.env.MIGRATE_ON_START !== "false") await database.migrate();

const app = createApp({ db: database.db, config });
const server = app.listen(config.PORT, () => {
  console.log(`Aawaz API listening on port ${config.PORT} (${database.kind} database, ${config.NODE_ENV})`);
});

let stopping = false;
const shutdown = (signal: string) => {
  if (stopping) return;
  stopping = true;
  console.log(`${signal} received, shutting down`);
  server.close(() => {
    database.close().finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(1), 10_000).unref();
};
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
