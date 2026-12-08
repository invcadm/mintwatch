"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Invisible dashboard refresh. Keeps the server-rendered watch surfaces current. */
export function AutoRefresh({ intervalMs = 20_000 }: { intervalMs?: number }) {
  const router = useRouter();
  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, intervalMs);
    return () => clearInterval(id);
  }, [router, intervalMs]);
  return null;
}
