import { NextResponse } from "next/server";
import { sqlite } from "@/lib/db";
import { getWorkerStatus } from "@/lib/status";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  let db = false;
  try {
    sqlite.prepare("select 1").get();
    db = true;
  } catch {
    db = false;
  }
  const worker = await getWorkerStatus();
  return NextResponse.json({
    ok: db,
    db,
    worker,
    llm: process.env.LLM_PROVIDER && process.env.LLM_PROVIDER !== "none" ? "configured" : "deterministic-template",
    demoMode: process.env.DEMO_MODE !== "false",
    at: new Date().toISOString(),
  });
}
