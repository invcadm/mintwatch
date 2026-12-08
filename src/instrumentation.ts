export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  if (process.env.ENABLE_WORKER !== "true") return;
  const { startWorker } = await import("./lib/worker");
  void startWorker();
}
