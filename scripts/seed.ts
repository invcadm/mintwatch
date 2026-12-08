import { loadEnv } from "../src/lib/env";

loadEnv();

const { seedWatchlist } = await import("../src/lib/seed");
const result = await seedWatchlist({ scan: true, force: false });
console.log(JSON.stringify(result, null, 2));
