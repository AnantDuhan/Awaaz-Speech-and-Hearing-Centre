import { mkdirSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { drizzle as drizzlePostgres } from "drizzle-orm/node-postgres";
import { migrate as migratePostgres } from "drizzle-orm/node-postgres/migrator";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import pg from "pg";
import * as schema from "./schema";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
/** A database handle or an open transaction: both can read and write. */
export type Executor = Pick<Db, "select" | "insert" | "update" | "delete">;

export type Database = {
  db: Db;
  kind: "postgres" | "pglite";
  migrate(): Promise<void>;
  close(): Promise<void>;
};

const defaultMigrations = () => process.env.MIGRATIONS_DIR ?? path.resolve(process.cwd(), "drizzle");

export async function connect(url: string, migrationsFolder = defaultMigrations()): Promise<Database> {
  if (url.startsWith("pglite:")) {
    const location = url.slice("pglite:".length).replace(/^\/\//, "");
    const inMemory = location === "" || location === "memory";
    // PGlite makes the database folder but not the folders above it.
    if (!inMemory) mkdirSync(path.dirname(path.resolve(location)), { recursive: true });
    const client = inMemory ? new PGlite() : new PGlite(location);
    const db = drizzlePglite(client, { schema });
    return {
      db: db as unknown as Db,
      kind: "pglite",
      migrate: () => migratePglite(db, { migrationsFolder }),
      close: () => client.close(),
    };
  }

  const pool = new pg.Pool({ connectionString: url, max: 10 });
  const db = drizzlePostgres(pool, { schema });
  return {
    db: db as unknown as Db,
    kind: "postgres",
    migrate: () => migratePostgres(db, { migrationsFolder }),
    close: () => pool.end(),
  };
}
