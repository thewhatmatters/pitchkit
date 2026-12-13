import { CLEARED_SESSION_MARKER } from "@/lib/landing-route";
import { isDeadSessionToken } from "@/lib/session-store";
import { isHttpsRequest, SESSION_COOKIE, sessionClearCookieHeader } from "@/lib/session";

export const dynamic = "force-dynamic";

/**
 * `/` sends a visitor here when their `pitchkit_session` cookie can never resolve (not a token, or no
 * such session in KV), so the next visit gets the static landing instead of a dynamic render. It
 * re-checks on its own and only clears a dead cookie: a valid session, or one KV can't answer for,
 * is left alone, so a cross-site link here can't sign anyone out. Always 303s to `/`.
 */
export async function GET(request: Request) {
  const token = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  const headers = new Headers({ Location: "/", "Cache-Control": "no-store" });
  if (token !== null && (await isDeadSessionToken(token, "route"))) {
    headers.append("Set-Cookie", sessionClearCookieHeader(isHttpsRequest(request)));
    // Loop guard: if a browser somehow keeps the dead cookie, `/` sees this for a minute and renders
    // the landing instead of sending the visitor back here.
    headers.append("Set-Cookie", `${CLEARED_SESSION_MARKER}=1; Path=/; HttpOnly; SameSite=Lax; Max-Age=60`);
  }
  return new Response(null, { status: 303, headers });
}

function readCookie(header: string | null, name: string): string | null {
  for (const part of (header ?? "").split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=");
  }
  return null;
}
