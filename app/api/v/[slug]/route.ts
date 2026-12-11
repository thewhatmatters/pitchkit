import { handleBeacon } from "@/lib/pitch-beacon";

export const dynamic = "force-dynamic";

export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return handleBeacon(request, slug);
}
