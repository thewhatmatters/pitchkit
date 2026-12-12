/**
 * Explicit Hyperdrive binding detection. Fail-closed: missing / empty /
 * malformed bindings are off. node:test never inherits a local connection
 * string from the shell.
 *
 * Workers: `env.HYPERDRIVE.connectionString` (prod) or `HYPERDRIVE_PREVIEW`.
 * Local Next without a Worker binding: optional `HYPERDRIVE_LOCAL_CONNECTION_STRING`.
 *
 * `wrangler.jsonc` carries a loopback `localConnectionString` placeholder so
 * `opennextjs-cloudflare deploy` (getPlatformProxy) runs in CI. `next dev`
 * gets that binding too; with no Postgres on 127.0.0.1:5432 every SQL read
 * would ECONNREFUSED. Treat the placeholder as no binding (deployed Workers
 * never see it) so local dev stays on KV + seed. The OpenNext preview
 * (`wrangler dev`, workerd) never sees the placeholder itself: it proxies it as
 * `postgres://postgres:postgres@<hex>.hyperdrive.local:5432/postgres`. Deployed
 * Workers also get a `*.hyperdrive.local` host (with the origin's user and
 * database), so that host is treated as no binding only when the local-only
 * `PITCHKIT_LOCAL_PREVIEW=1` is set (`npm run preview` / `.dev.vars`; never a
 * deployed var). To use a real local
 * Postgres, set `HYPERDRIVE_LOCAL_CONNECTION_STRING`.
 */

import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { HiddenKitAccess } from "./hidden-kit-kv";

export const HYPERDRIVE_BINDING = "HYPERDRIVE";
export const HYPERDRIVE_PREVIEW_BINDING = "HYPERDRIVE_PREVIEW";
export const LOCAL_CONNECTION_ENV = "HYPERDRIVE_LOCAL_CONNECTION_STRING";
/** Set only by local previews (`npm run preview`, `.dev.vars`). Deployed Workers never have it. */
export const LOCAL_PREVIEW_ENV = "PITCHKIT_LOCAL_PREVIEW";

/** Must match `localConnectionString` in `wrangler.jsonc`. */
export const PLACEHOLDER_LOCAL_CONNECTION_STRING =
  "postgres://postgres:postgres@127.0.0.1:5432/postgres";

export type HyperdriveBinding = {
  connectionString: string;
};

let injectedBinding: HyperdriveBinding | null | undefined;
let injectedFlag: boolean | undefined;

/** Tests: pass a binding, `null` for absent, or `undefined` to restore default. */
export function setHyperdriveBindingForTests(
  binding: HyperdriveBinding | null | undefined,
): void {
  injectedBinding = binding;
  injectedFlag = binding === undefined ? undefined : binding != null;
}

/** Tests: force the feature flag without a connection string. */
export function setHasHyperdriveForTests(flag: boolean | undefined): void {
  injectedFlag = flag;
  if (flag === undefined && injectedBinding === undefined) {
    return;
  }
  if (flag === false) {
    injectedBinding = injectedBinding === undefined ? undefined : null;
  }
}

export function resetHyperdriveForTests(): void {
  injectedBinding = undefined;
  injectedFlag = undefined;
}

function nonEmptyConnectionString(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** `PITCHKIT_LOCAL_PREVIEW=1` on the Worker env (wrangler `--var` / `.dev.vars`) or process.env. */
export function isLocalPreview(env?: unknown): boolean {
  const fromEnv =
    env && typeof env === "object" ? (env as Record<string, unknown>)[LOCAL_PREVIEW_ENV] : undefined;
  return fromEnv === "1" || process.env[LOCAL_PREVIEW_ENV] === "1";
}

/** workerd's local proxy host for a Hyperdrive binding (`<hex>.hyperdrive.local`). */
function hasHyperdriveProxyHost(connectionString: string): boolean {
  try {
    return new URL(connectionString).hostname.endsWith(".hyperdrive.local");
  } catch {
    return false;
  }
}

/**
 * `localPreview`: only a local preview passes true. Then a `*.hyperdrive.local` host is workerd's proxy
 * of the placeholder (no Postgres behind it) and counts as no binding. Without it, any non-placeholder
 * string is a binding, whatever its credentials.
 */
export function bindingFromUnknown(value: unknown, localPreview = false): HyperdriveBinding | null {
  if (!value || typeof value !== "object") {
    return null;
  }
  const connectionString = nonEmptyConnectionString(
    (value as { connectionString?: unknown }).connectionString,
  );
  if (
    !connectionString ||
    connectionString === PLACEHOLDER_LOCAL_CONNECTION_STRING ||
    (localPreview && hasHyperdriveProxyHost(connectionString))
  ) {
    return null;
  }
  return { connectionString };
}

/** Prod `HYPERDRIVE` wins over preview when both are present and valid. */
export function hyperdriveFromEnv(env: unknown): HyperdriveBinding | null {
  if (!env || typeof env !== "object") {
    return null;
  }
  const rec = env as Record<string, unknown>;
  const localPreview = isLocalPreview(rec);
  return (
    bindingFromUnknown(rec[HYPERDRIVE_BINDING], localPreview) ??
    bindingFromUnknown(rec[HYPERDRIVE_PREVIEW_BINDING], localPreview)
  );
}

function localConnectionBinding(): HyperdriveBinding | null {
  if (process.env.NODE_TEST_CONTEXT) {
    return null;
  }
  const connectionString = nonEmptyConnectionString(process.env[LOCAL_CONNECTION_ENV]);
  return connectionString ? { connectionString } : null;
}

/**
 * Sync peek for tests and comments. Default is off (fail-closed).
 * Live Workers / pages must use `resolveHasHyperdrive`.
 */
export function hasHyperdrive(): boolean {
  if (injectedFlag !== undefined) {
    return injectedFlag;
  }
  if (process.env.NODE_TEST_CONTEXT) {
    return false;
  }
  return false;
}

export async function readHyperdriveBinding(
  access: HiddenKitAccess = "page",
): Promise<HyperdriveBinding | null> {
  if (injectedBinding !== undefined) {
    return injectedBinding;
  }
  if (process.env.NODE_TEST_CONTEXT) {
    return null;
  }

  try {
    const ctx =
      access === "page" ? await getCloudflareContext({ async: true }) : getCloudflareContext();
    const fromWorker = hyperdriveFromEnv(ctx.env);
    if (fromWorker) {
      return fromWorker;
    }
  } catch {
    // Local Next or missing Cloudflare context.
  }

  return localConnectionBinding();
}

/** True only when a usable Hyperdrive (or local) connection string is present. */
export async function resolveHasHyperdrive(
  access: HiddenKitAccess = "page",
): Promise<boolean> {
  if (injectedFlag !== undefined) {
    return injectedFlag;
  }
  return (await readHyperdriveBinding(access)) != null;
}
