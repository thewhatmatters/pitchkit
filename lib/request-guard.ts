/**
 * Same-origin check for state-changing POSTs (login CSRF). Browsers send
 * `Origin` on every POST and `Sec-Fetch-Site` on modern engines; a
 * cross-site auto-submitting form carries a foreign Origin / `cross-site`.
 * Missing both → reject (fail closed).
 */
export function isSameOriginPost(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  if (site != null && site !== "same-origin") {
    return false;
  }
  const origin = request.headers.get("origin");
  if (origin != null) {
    try {
      return new URL(origin).origin === new URL(request.url).origin;
    } catch {
      return false;
    }
  }
  return site === "same-origin";
}

/** Explicit cross-site evidence only (for endpoints that also serve non-browser tests). */
export function isCrossSiteRequest(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  if (site === "cross-site" || site === "same-site") return true;
  const origin = request.headers.get("origin");
  if (origin == null || origin === "null") return origin === "null";
  try {
    return new URL(origin).origin !== new URL(request.url).origin;
  } catch {
    return true;
  }
}
