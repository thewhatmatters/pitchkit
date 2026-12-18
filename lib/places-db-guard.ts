/**
 * Write guard for the place scripts (scripts/places-import.mts, scripts/places-map-cities.mts):
 * they write only to a local database unless the operator names the exact remote host
 * (`--confirm-remote=<host>`). Production needs Randy's yes first; Workers previews share
 * production's database, so a preview never runs these.
 */

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

export type WriteGuard = { ok: boolean; host: string };

export function placesWriteAllowed(connectionString: string, confirmRemote: string | undefined): WriteGuard {
  let host: string;
  try {
    host = new URL(connectionString).hostname;
  } catch {
    return { ok: false, host: "(unparseable)" };
  }
  if (host === "") return { ok: false, host: "(none)" };
  if (LOCAL_HOSTS.has(host)) return { ok: true, host };
  return { ok: confirmRemote === host, host };
}
