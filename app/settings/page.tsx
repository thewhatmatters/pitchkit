import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AccountSettings } from "@/components/account-settings";
import { settingsCancelledNote, settingsRefusalCopy } from "@/lib/copy";
import { devConnectPreviewEnabled } from "@/lib/env";
import { sanitizeIgHandle } from "@/lib/handle";
import { HIDDEN_COOKIE, parseHiddenOverlay } from "@/lib/hidden-kit";
import { DEMO_HANDLE } from "@/lib/seed";
import { insightsGate, resolveSession, SESSION_COOKIE, SIGN_IN_PATH } from "@/lib/session";
import { toClientUser } from "@/lib/schema";
import { hiddenOverlayForHandle, loadOwnerKit } from "@/lib/store";

type SettingsProps = {
  searchParams: Promise<{
    /**
     * `oauth_account_connected`: a different Instagram was refused (one kit at a time).
     * `oauth_cancelled`: a Reconnect was cancelled on Instagram's permission page.
     */
    error?: string;
    /** The refused Instagram's own `@handle`; sanitised before use. */
    handle?: string;
    preview?: string;
  }>;
};

export default async function SettingsPage({ searchParams }: SettingsProps) {
  const params = await searchParams;
  const refusal = settingsRefusalCopy(params.error, sanitizeIgHandle(params.handle));
  // A Reconnect cancelled on Instagram's permission page: a neutral note, not an error. Its words follow
  // the kit's real state (only a connected kit reaches this page today, but never claim it if not).
  const cancelledNote = (user: { disconnected_at: string | null }) =>
    settingsCancelledNote(params.error, user.disconnected_at == null);

  if (devConnectPreviewEnabled() && params.preview === "settings") {
    // Local development only: Account settings for the seed kit, without a session
    // (`&error=oauth_account_connected&handle=…` for the refusal Notice, `&error=oauth_cancelled` for
    // the cancelled-Reconnect note). Display only.
    const kit = await loadOwnerKit(DEMO_HANDLE, new Date());
    if (kit) return <AccountSettings user={toClientUser(kit.user)} posts={kit.posts} refusal={refusal} cancelledNote={cancelledNote(kit.user)} />;
  }

  const cookieStore = await cookies();
  const session = await resolveSession(cookieStore.get(SESSION_COOKIE)?.value, "page");
  if (!insightsGate(session)) {
    redirect(SIGN_IN_PATH);
  }

  const overlay = await hiddenOverlayForHandle(
    session.handle,
    parseHiddenOverlay(cookieStore.get(HIDDEN_COOKIE)?.value),
  );
  const kit = await loadOwnerKit(session.handle, new Date(), overlay);
  if (!kit) {
    redirect(SIGN_IN_PATH);
  }

  return <AccountSettings user={toClientUser(kit.user)} posts={kit.posts} refusal={refusal} cancelledNote={cancelledNote(kit.user)} />;
}
