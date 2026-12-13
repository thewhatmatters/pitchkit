"use client";

import { useEffect, useState } from "react";

/**
 * The browser's time zone, but only after hydration: undefined (= UTC) on the server and in the first
 * client render, so the HTML matches; then the owner's zone, so days and clock times are theirs.
 */
export function useOwnerZone(): string | undefined {
  const [zone, setZone] = useState<string | undefined>(undefined);
  useEffect(() => {
    try {
      setZone(Intl.DateTimeFormat().resolvedOptions().timeZone || undefined);
    } catch {
      setZone(undefined);
    }
  }, []);
  return zone;
}
