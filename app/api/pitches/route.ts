import { createPitchRoute, listPitchesRoute } from "@/lib/pitches-route";

export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return listPitchesRoute(request);
}

export function POST(request: Request) {
  return createPitchRoute(request);
}
