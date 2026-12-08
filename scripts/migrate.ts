import { loadEnv } from "../src/lib/env";

loadEnv();

const { ensureSchema } = await import("../src/lib/db/index");
ensureSchema();
console.log("[mintwatch] schema ensured");
