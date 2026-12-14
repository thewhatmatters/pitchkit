/**
 * A page asks for a response status Next's App Router can't set (it only has 404 / 401 / 403 / redirects).
 *
 * `worker.ts` runs each request inside `withResponseStatus`, an AsyncLocalStorage scope; a server
 * component calls `setResponseStatus(410)` while it renders (before the shell's headers go out), and the
 * worker swaps the status on the rendered 200. Outside the worker (`next dev`, tests) there is no scope and
 * the call does nothing. The storage lives on `globalThis` because `worker.ts` and the Next server bundle
 * each carry their own copy of this module.
 */
import { AsyncLocalStorage } from "node:async_hooks";

export type StatusOverride = 410;
type Slot = { status?: StatusOverride };

const STORAGE_KEY = Symbol.for("pitchkit.response-status");

function storage(): AsyncLocalStorage<Slot> {
  const g = globalThis as { [STORAGE_KEY]?: AsyncLocalStorage<Slot> };
  return (g[STORAGE_KEY] ??= new AsyncLocalStorage<Slot>());
}

export function setResponseStatus(status: StatusOverride): void {
  const slot = storage().getStore();
  if (slot) slot.status = status;
}

/** Only a rendered 200 changes; redirects, 404s and errors pass through untouched. */
export async function withResponseStatus(run: () => Promise<Response>): Promise<Response> {
  const slot: Slot = {};
  const response = await storage().run(slot, run);
  if (slot.status == null || response.status !== 200) return response;
  return new Response(response.body, { status: slot.status, statusText: "Gone", headers: response.headers });
}
