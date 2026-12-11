import { archivePitchRoute } from "@/lib/pitches-route";

export const dynamic = "force-dynamic";

export function POST(request: Request) {
  return archivePitchRoute(request);
}
