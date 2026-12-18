import { placesRoute } from "@/lib/places-route";

export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return placesRoute("countries", request);
}
