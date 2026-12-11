import { disconnectOwner } from "@/lib/session";

export const dynamic = "force-dynamic";

/** GET never deletes (prefetch / crawler safe): disconnectOwner sends it to the confirm step. */
export function GET(request: Request) {
  return disconnectOwner(request);
}

export function POST(request: Request) {
  return disconnectOwner(request);
}
