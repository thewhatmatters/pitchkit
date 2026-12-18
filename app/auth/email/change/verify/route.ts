import { handleEmailChangeVerify } from "@/lib/email-change";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return handleEmailChangeVerify(request);
}
