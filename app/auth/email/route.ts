import { handleEmailStart } from "@/lib/email-signin";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return handleEmailStart(request);
}
