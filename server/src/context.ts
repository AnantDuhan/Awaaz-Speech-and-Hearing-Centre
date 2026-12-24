import type { Config } from "./config";
import type { Db } from "./db/client";

export type Ctx = { db: Db; config: Config };
