import { disconnectInstagram } from "@/lib/session";

export const dynamic = "force-dynamic";

/** GET never disconnects (prefetch / crawler safe): it goes to Account settings. */
export function GET(request: Request) {
  return disconnectInstagram(request);
}

export function POST(request: Request) {
  return disconnectInstagram(request);
}
