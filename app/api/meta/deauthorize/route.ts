import { handleMetaDeauthorize } from "@/lib/meta-deauthorize";

export const dynamic = "force-dynamic";

export function POST(request: Request) {
  return handleMetaDeauthorize(request);
}
