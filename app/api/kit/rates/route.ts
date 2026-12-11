import { kitRatesRoute } from "@/lib/kit-owner-routes";

export const dynamic = "force-dynamic";

export function POST(request: Request) {
  return kitRatesRoute(request);
}
