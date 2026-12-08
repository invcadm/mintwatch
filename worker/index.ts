import { loadEnv } from "../src/lib/env";

loadEnv();

const { startWorker } = await import("../src/lib/worker");
await startWorker();
