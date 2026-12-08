import {
  acquireSystemLock,
  addAudit,
  getPolicy,
  getSystemState,
  pruneOlderThan,
  releaseSystemLock,
  renewSystemLock,
  setSystemState,
} from "./db/queries";
import { seedIfEmpty } from "./seed";
import { scanAll } from "./scanner";

type Lock = { id: string; pid: number; expiresAt: number };

let started = false;
let stopped = false;
let lastCleanup = 0;
let lockId: string | null = null;

function acquireLock(): boolean {
  const result = acquireSystemLock("worker:lock", 3 * 60_000);
  if (result.acquired) lockId = result.id;
  return result.acquired;
}

function releaseLock(): void {
  if (lockId) releaseSystemLock("worker:lock", lockId);
  lockId = null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function loop(): Promise<void> {
  while (!stopped) {
    const startedAt = Date.now();
    try {
      const current = await getSystemState<Lock>("worker:lock");
      if (lockId && current?.id === lockId) {
        if (!renewSystemLock("worker:lock", lockId, 3 * 60_000)) {
          console.warn("[mintwatch] worker lease lost; idling");
          lockId = null;
          await sleep(15_000);
          continue;
        }
      } else if (!current || current.expiresAt < Date.now()) {
        if (!acquireLock()) {
          await sleep(30_000);
          continue;
        }
      } else {
        // A different live process owns the lease.
        await sleep(30_000);
        continue;
      }

      await setSystemState("worker:heartbeat", { at: Date.now(), pid: process.pid, startedAt });
      await seedIfEmpty();
      if (Date.now() - lastCleanup > 60 * 60_000) {
        const rawHours = Number(process.env.RETENTION_HOURS || 72);
        const hours = Number.isFinite(rawHours) ? Math.max(6, rawHours) : 72;
        const pruned = await pruneOlderThan(Date.now() - hours * 3_600_000);
        lastCleanup = Date.now();
        console.log(`[mintwatch] retention ${hours}h — pruned ${pruned.snapshots} snapshots, ${pruned.evidence} evidence rows, ${pruned.audit} audit rows`);
      }
      const results = await scanAll({ reason: "worker" });
      const failed = results.filter((r) => !r.ok).length;
      console.log(
        `[mintwatch] scan ${new Date().toISOString()} — ${results.length} token(s), ${results.reduce((n, r) => n + r.incidents.length, 0)} incident(s), ${failed} error(s)`,
      );

      const policy = await getPolicy();
      const interval = Math.max(30_000, (policy.scanIntervalSeconds || 60) * 1000);
      if (lockId) renewSystemLock("worker:lock", lockId, Math.max(3 * 60_000, interval + 120_000));
      const elapsed = Date.now() - startedAt;
      await sleep(Math.max(1_000, interval - elapsed));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error("[mintwatch] worker loop error:", message);
      await addAudit({ kind: "worker", tool: "loop", endpoint: "scanAll", status: "error", detail: { error: message } });
      await sleep(15_000);
    }
  }
}

export async function startWorker(): Promise<void> {
  if (started) return;
  started = true;
  if (process.env.ENABLE_WORKER !== "true") {
    console.log("[mintwatch] worker disabled (ENABLE_WORKER != true)");
    return;
  }
  let acquired = false;
  try {
    acquired = acquireLock();
  } catch (err) {
    console.error("[mintwatch] could not acquire worker lease:", err instanceof Error ? err.message : err);
  }
  if (!acquired) {
    console.log("[mintwatch] worker lock is held by another process; idling until it expires");
  } else {
    await setSystemState("worker:heartbeat", { at: Date.now(), pid: process.pid, startedAt: Date.now() });
  }
  console.log(`[mintwatch] worker started pid=${process.pid}`);
  void loop();

  const shutdown = async () => {
    stopped = true;
    releaseLock();
    process.exit(0);
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

export function workerStarted(): boolean {
  return started;
}
