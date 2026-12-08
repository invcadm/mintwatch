import { NextResponse } from "next/server";

const MAX_BODY_BYTES = 64 * 1024;
const MAX_BUCKETS = 5_000;

type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();

export function clientId(req: Request): string {
  const real = req.headers.get("x-real-ip")?.trim();
  if (real) return real;
  const forwarded = req.headers
    .get("x-forwarded-for")
    ?.split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  // Use the last hop; a client can freely prepend spoofed X-Forwarded-For values.
  return forwarded?.at(-1) || "local";
}

/**
 * Small process-local token bucket. This is a demo app with no user accounts;
 * the goal is to stop casual write/credit abuse, not to replace an edge WAF.
 */
export function hitRateLimit(key: string, limit: number, windowMs: number): { ok: boolean; retryAfter: number } {
  const now = Date.now();
  let bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + windowMs };
    buckets.set(key, bucket);
  }
  bucket.count += 1;
  if (buckets.size > MAX_BUCKETS) {
    for (const [k, v] of buckets) {
      if (v.resetAt <= now) buckets.delete(k);
    }
    if (buckets.size > MAX_BUCKETS) {
      const oldest = buckets.keys().next().value;
      if (oldest) buckets.delete(oldest);
    }
  }
  if (bucket.count > limit) {
    return { ok: false, retryAfter: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)) };
  }
  return { ok: true, retryAfter: 0 };
}

export function sameOrigin(req: Request): boolean {
  const fetchSite = req.headers.get("sec-fetch-site");
  if (fetchSite === "cross-site") return false;
  const origin = req.headers.get("origin");
  if (!origin) return true;
  try {
    const originHost = new URL(origin).host;
    const host = req.headers.get("host");
    return !host || originHost === host;
  } catch {
    return false;
  }
}

export function guardMutation(
  req: Request,
  opts: { key: string; limit: number; windowMs: number },
): NextResponse | null {
  if (!sameOrigin(req)) {
    return NextResponse.json({ ok: false, error: "Cross-origin write rejected." }, { status: 403 });
  }
  const declared = Number(req.headers.get("content-length") || 0);
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    return NextResponse.json({ ok: false, error: "Request body too large." }, { status: 413 });
  }
  const limit = hitRateLimit(`${opts.key}:${clientId(req)}`, opts.limit, opts.windowMs);
  if (!limit.ok) {
    return NextResponse.json(
      { ok: false, error: "Too many requests. Slow down." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfter) } },
    );
  }
  return null;
}

export type JsonRead = { ok: true; body: unknown } | { ok: false; response: NextResponse };

export async function readJson(req: Request, maxBytes = MAX_BODY_BYTES): Promise<JsonRead> {
  const declared = Number(req.headers.get("content-length") || 0);
  if (Number.isFinite(declared) && declared > maxBytes) {
    return { ok: false, response: NextResponse.json({ ok: false, error: "Request body too large." }, { status: 413 }) };
  }
  let text: string;
  try {
    text = await req.text();
  } catch {
    return { ok: false, response: NextResponse.json({ ok: false, error: "Could not read request body." }, { status: 400 }) };
  }
  if (new TextEncoder().encode(text).byteLength > maxBytes) {
    return { ok: false, response: NextResponse.json({ ok: false, error: "Request body too large." }, { status: 413 }) };
  }
  try {
    return { ok: true, body: text ? JSON.parse(text) : {} };
  } catch {
    return { ok: false, response: NextResponse.json({ ok: false, error: "Invalid JSON body." }, { status: 400 }) };
  }
}

export function internalError(context: string, err: unknown): NextResponse {
  console.error(`[mintwatch] ${context}`, err);
  return NextResponse.json({ ok: false, error: "Internal server error." }, { status: 500 });
}
