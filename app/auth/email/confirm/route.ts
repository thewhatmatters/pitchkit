import { handleEmailConfirm, handleEmailConfirmGet } from "@/lib/email-signin";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return handleEmailConfirmGet(request);
}

export async function POST(request: Request) {
  return handleEmailConfirm(request);
}
