import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { AUTH_CONNECT_PATH, AUTH_DISCONNECT_PATH, AUTH_SIGNOUT_PATH } from "./session";

function read(rel: string) {
  return readFileSync(join(process.cwd(), rel), "utf8");
}

function toastAddBlocks(source: string): string[] {
  const blocks: string[] = [];
  const startRe = /toast\.add\(/g;
  let match: RegExpExecArray | null;
  while ((match = startRe.exec(source))) {
    const open = source.indexOf("{", match.index);
    if (open < 0) {
      continue;
    }
    let depth = 0;
    for (let i = open; i < source.length; i++) {
      if (source[i] === "{") {
        depth += 1;
      } else if (source[i] === "}") {
        depth -= 1;
        if (depth === 0) {
          blocks.push(source.slice(open, i + 1));
          break;
        }
      }
    }
  }
  return blocks;
}

describe("critical page contracts", () => {
  it("landing Continue posts Instagram auth (live when secrets exist, else stub)", () => {
    const page = read("app/signin/page.tsx");
    const button = read("components/connect-button.tsx");
    const copy = read("lib/copy.ts");
    assert.match(button, /Continue with Instagram/);
    assert.match(page, new RegExp(`action="${AUTH_CONNECT_PATH}"`));
    assert.match(page, /method="post"/);
    assert.match(page, /resolveSession/);
    assert.match(page, /insightsGate/);
    assert.match(page, /redirect\("\/insights"\)/);
    assert.match(page, /DISCLOSURE/);
    assert.match(page, /landingErrorCopy/);
    assert.match(page, /PROFESSIONAL_NOTE/);
    assert.match(page, /DEMO_SESSION_NOTE/);
    assert.match(page, /hasLiveAuthSecrets/);
    assert.match(read("lib/session.ts"), /hasLiveAuthSecrets/);
    assert.match(read("lib/session.ts"), /leftover seed `demo` is not signed in/);
    const auth = read("app/auth/instagram/route.ts");
    assert.match(auth, /hasLiveAuthSecrets/);
    assert.match(auth, /stubConnect/);
    assert.match(auth, /finishLiveOAuth/);
    assert.match(auth, /oauthFinishAbortCookies/);
    assert.doesNotMatch(auth, /resolveSession/);
    const finish = read("lib/oauth-finish.ts");
    assert.match(finish, /liveOAuthHandle/);
    assert.doesNotMatch(finish, /handleAfterReconnect/);
    assert.match(finish, /const persisted = await writeGraphSnapshot/);
    assert.match(finish, /sessionCookieAfterPersist/);
    assert.match(finish, /oauthSuccessSetCookies\(after\.cookie\)/);
    assert.doesNotMatch(finish, /\[after\.cookie, clearState\]/);
    assert.match(finish, /oauthLandingPath\("persist"\)/);
    assert.match(finish, /oauthLandingPath\("oauth_state"\)/);
    assert.match(finish, /oauthLandingPath\("oauth_exchange"\)/);
    assert.match(finish, /oauthLandingPath\("oauth_me"\)/);
    assert.match(finish, /oauthLandingPath\("oauth_poll"\)/);
    assert.match(finish, /snapshotFromMe/);
    assert.doesNotMatch(finish, /await resolveSession|resolveSession\(/);
    assert.match(copy, /We could not save your Instagram connection/);
    assert.match(copy, /OAUTH_STATE_FAIL/);
    assert.match(copy, /OAUTH_EXCHANGE_FAIL/);
    assert.match(copy, /OAUTH_ME_FAIL/);
    assert.match(copy, /OAUTH_POLL_FAIL/);
    assert.match(copy, /landingErrorCopy/);
    const graphStore = read("lib/graph-store.ts");
    const writeStart = graphStore.indexOf("export async function writeGraphSnapshot");
    const persistStart = graphStore.indexOf("export async function persistOwnerDisconnect");
    const writeFn = graphStore.slice(writeStart, persistStart > writeStart ? persistStart : undefined);
    assert.match(writeFn, /return await writeKvSnapshot\(snapshot, access\)/);
    assert.doesNotMatch(writeFn, /if \(await resolveHasHyperdrive\(access\)\) \{\s*return false;/);
    assert.match(read("lib/graph-store.ts"), /Thrown DB \/ overlay errors must not escape writeGraphSnapshot/);
    assert.match(read("lib/graph.ts"), /graph\.instagram\.com/);
    assert.match(read("lib/graph.ts"), /GRAPH_API_VERSION|createGraphClient/);
    assert.match(read("lib/poll.ts"), /POLL_STALE_MS = 6/);
    assert.match(copy, /Opens the demo Insights session/);
    assert.doesNotMatch(page, /STUB_CONNECT|Stub connect|no Instagram token/);
    assert.doesNotMatch(copy, /STUB_CONNECT|Stub connect|no Instagram token/);
    assert.doesNotMatch(copy, /STUB_DISCONNECT|That control does not run yet/);
  });

  it("gates /insights on the session cookie", () => {
    const page = read("app/insights/page.tsx");
    assert.match(page, /insightsGate/);
    assert.match(page, /resolveSession/);
    assert.match(page, /redirect\(SIGN_IN_PATH\)/);
    assert.match(page, /refresh === "1"/);
    assert.doesNotMatch(page, /INVENTORY_CONTACT|past-brands|KitInventory/);
  });

  it("public kit is Product Designer's profile layout; owner Edit stays off /k/", () => {
    const page = [read("app/k/[handle]/page.tsx"), read("components/public-kit-page.tsx"), read("lib/public-kit-view.ts"), read("lib/public-kit-load.ts")].join("\n");
    const kit = read("components/kit-profile.tsx");
    const ownerKit = ["components/owner-workspace.tsx", "components/kit/kit-dialogs.tsx", "components/kit/posts-dialog.tsx", "components/kit/kit-page.tsx", "components/kit/kit-full-preview.tsx"].map(read).join("\n");
    const workspace = read("components/owner-workspace.tsx");
    assert.match(page, /<KitProfileLayout/);
    assert.match(page, /data-theme=\{PITCHKIT_WMDS_THEME\[theme\]\}/);
    assert.match(page, /resolveSession/);
    assert.match(page, /signedIn: session != null/);
    assert.match(page, /showCreateBand: !input\.signedIn/);
    // Sample sections only on the seed demo with no live secrets.
    assert.match(page, /handle === DEMO_HANDLE && !liveSecrets/);
    assert.doesNotMatch(page, /sessionOwnsHandle|KitEdit|OwnerNav|AppFrame/);
    assert.doesNotMatch(page, /MoreMenu|Hide from kit|label="Edit"|Coming soon|PitchKitComingSoon|OwnerPitchKit/);
    assert.match(kit, /<aside className="col-span-full flex min-w-0 flex-col gap-6 lg:col-span-4">/);
    assert.match(kit, /lg:col-span-8/);
    assert.match(kit, /\[@media\(min-height:740px\)\]:sticky/);
    assert.match(kit, /aria-label="Instagram summary"/);
    assert.match(kit, /Engagement rate/);
    assert.doesNotMatch(kit, />ER<|"ER"/);
    assert.match(kit, /How these numbers were checked/);
    assert.match(kit, /Quote for \$\{pitch!\.brandName\}/);
    // Only a pitch quote is "Quote for {brand}"; kit rates on a pitch keep "Rates".
    assert.match(kit, /const quote = pitch != null && rates.quote === true/);
    assert.match(kit, /Prepared for \{pitch\.brandName\}/);
    assert.match(kit, /tone=\{RATES_TONE\[theme\]\}/);
    assert.match(kit, /border-brand/);
    assert.match(kit, /fixed inset-x-0 bottom-0/);
    assert.match(kit, /BrandLockup/);
    // Fix 3: unsigned visitors get a "Make your own kit" link to the sign-in page, not an Instagram button.
    assert.match(kit, /showCreateBand \? \(\s*<p className="type-supporting font-medium">\s*<TextLink href="\/signin">\{MAKE_YOUR_OWN_KIT\}<\/TextLink>/);
    assert.doesNotMatch(kit, /Create your Pitchkit|Continue with Instagram/);
    assert.doesNotMatch(kit, new RegExp(AUTH_CONNECT_PATH));
    assert.doesNotMatch(kit, /biography|heatmap|EXAMPLE %|SEED_AUDIENCE/);
    assert.doesNotMatch(kit, /<MoreMenu|Hide from kit|Coming soon|variant="success"/);
    assert.match(read("components/past-brands.tsx"), /examples-pitchkit--past-brands-public/);
    assert.match(read("components/past-brands.tsx"), /BrandResultChip|result_label/);
    assert.match(read("lib/kit-profile.ts"), /logo_key\?: string \| null/);
    assert.match(read("lib/kit-profile.ts"), /PITCHKIT_BRAND_RESULT_MAX = 24/);
    assert.doesNotMatch(workspace, /KitEdit|PitchKitComingSoon|Coming soon/);
    // Edit kit (design check round 1): Look, Profile / Rates / Past brands / Posts dialogs. The Kit page
    // frames the public kit itself (`/kit-preview`, same PublicKitPage as /k/); no full-kit edit route.
    assert.match(ownerKit, /<KitFullPreview/);
    assert.doesNotMatch(ownerKit, /<KitProfileLayout/);
    assert.match(read("components/kit/kit-page.tsx"), /PITCHKIT_THEMES\.map/);
    assert.match(ownerKit, /<PostsDialog|export function PostsDialog/);
    assert.match(ownerKit, /hideFromKit/);
    assert.match(ownerKit, /restoreToKit/);
    assert.match(ownerKit, /formatPostedAt/);
    assert.doesNotMatch(ownerKit, /ShareableKit|KitEditSheet|OwnerPitchKit|Coming soon|label="Edit"|Swap post|biography/);
    assert.doesNotMatch(ownerKit, /aria-label="Public kit preview"|PATTERN_THEME_PREVIEW_CLASS/);
    assert.match(read("components/kit/kit-dialogs.tsx"), /<RatesEditor/);
    // Every save is a patch of its own field, never a whole profile from an older render.
    assert.match(ownerKit, /saveKitProfile\(\{ theme: next \}\)/);
    assert.match(ownerKit, /saveKitProfile\(\{ past_brands: next \}\)/);
    assert.doesNotMatch(ownerKit, /latestProfile|currentProfile/);
    assert.match(read("components/rates-editor.tsx"), /label=\{`Show \$\{label\} on kit`\}/);
    assert.match(read("db/017_kit_theme.sql"), /Run AFTER the app/);
    // Public rates only (the kit and the owner's frame share lib/public-kit-view.ts).
    assert.match(page, /const storedRates = publicRates\(loaded\.rate_card, now\)/);
    assert.doesNotMatch(page, /KitInventory/);
  });

  it("owner views use hug SegmentedControl Insights | PitchKit on the Pattern shell", () => {
    const tokens = read("components/pattern-tokens.ts");
    const frame = read("components/app-frame.tsx");
    const barrel = read("components/wmds.ts");
    const insights = read("app/insights/page.tsx");
    const workspace = read("components/owner-workspace.tsx");
    const kit = [read("app/k/[handle]/page.tsx"), read("components/public-kit-page.tsx")].join("\n");
    const settings = read("app/settings/page.tsx");

    assert.match(barrel, /SegmentedControl/);
    assert.match(barrel, /PageHeader/);
    assert.match(barrel, /Avatar/);
    assert.match(barrel, /Dialog/);
    assert.match(barrel, /Dropdown/);
    assert.match(barrel, /TextLink/);
    assert.match(tokens, /PATTERN_TOPBAR_CLASS/);
    assert.match(tokens, /grid-cols-\[1fr_auto_1fr\]/);
    assert.match(tokens, /PATTERN_BRAND_CLASS = "type-heading-4 text-fg"/);
    assert.match(tokens, /PATTERN_TOPBAR_END_CLASS = "justify-self-end"/);
    assert.match(read("components/account-settings.tsx"), /<Avatar/);
    assert.match(read("components/account-settings.tsx"), /size="md"/);
    assert.match(read("components/account-settings.tsx"), /ACCOUNT_MENU_LABEL|My account/);
    assert.match(read("components/account-settings.tsx"), /Dropdown/);
    assert.match(read("components/account-settings.tsx"), /Account settings/);
    assert.match(read("components/account-settings.tsx"), /Share kit/);
    assert.doesNotMatch(read("components/account-settings.tsx"), /DISCONNECT_INSTAGRAM_ACTION/);
    assert.match(read("components/account-settings.tsx"), /SIGN_OUT_ACTION/);
    assert.match(read("lib/copy.ts"), /SIGN_OUT_ACTION = "Sign out"/);
    assert.doesNotMatch(read("components/account-settings.tsx"), /Unlock Pro|Security|Integrations/);
    assert.match(read("components/account-settings.tsx"), /aria-label=\{ACCOUNT_MENU_LABEL\}/);
    assert.match(read("components/account-settings.tsx"), /PATTERN_ACCOUNT_MENU_TRIGGER_CLASS/);
    assert.match(frame, /OWNER_GRID_MAX = "1140px"/);
    assert.match(frame, /OWNER_GRID_COLUMN_GAP = "8px"/);
    assert.match(frame, /OWNER_GRID_CLASS/);
    assert.match(
      tokens,
      /PATTERN_PAGE_CLASS =\s*"grid-page min-h-screen bg-body \[--grid-column-gap:8px\] \[--grid-max:1140px\] \[padding-bottom:44px\]"/,
    );
    assert.match(tokens, /PATTERN_TOPBAR_BAND_CLASS = "band pb-4"/);
    assert.match(tokens, /PATTERN_CONTENT_BAND_CLASS = "band pt-6 sm:pt-8"/);
    assert.match(tokens, /PATTERN_CONTENT_CLASS = "band min-w-0 gap-y-6 sm:gap-y-8"/);
    assert.match(tokens, /CREATOR_INSIGHTS_PAGE_CLASS = PATTERN_PAGE_CLASS/);
    assert.match(tokens, /CREATOR_INSIGHTS_BODY_BAND_CLASS = PATTERN_CONTENT_BAND_CLASS/);
    assert.match(frame, /\[--grid-max:1140px\]/);
    assert.match(frame, /\[--grid-column-gap:8px\]/);
    assert.match(frame, /\[--grid-gutter:8px\]/);
    assert.doesNotMatch(frame, /style=\{/);
    assert.match(frame, /grid-page/);
    assert.match(frame, /band/);
    assert.doesNotMatch(frame, /<OwnerGridOverlay|<GridOverlay|ExampleGridControls/);
    assert.doesNotMatch(frame, /col-span-full flex flex-col/);
    assert.match(frame, /<div className="band">\{children\}<\/div>/);
    assert.doesNotMatch(frame, /["']use client["']/);
    assert.match(workspace, /<KitPage/);
    assert.doesNotMatch(workspace, /KitEdit|ShareableKit|PitchKitComingSoon|Coming soon/);
    assert.match(insights, /OwnerWorkspace/);
    assert.doesNotMatch(insights, /loadPublicKit/);
    assert.match(insights, /insightsGate/);
    assert.doesNotMatch(insights, /<AppFrame/);
    assert.doesNotMatch(insights, /OWNER_GRID_MAX|OWNER_GRID_CLASS|min-h-dvh|py-6/);
    assert.doesNotMatch(kit, /OwnerNav|KitEdit/);
    assert.match(kit, /KIT_PAGE_CLASS/);
    assert.doesNotMatch(settings, /OWNER_GRID_MAX|OWNER_GRID_CLASS|<AppFrame/);
    assert.match(read("components/account-settings.tsx"), /PATTERN_PAGE_CLASS/);
    assert.doesNotMatch(settings, /OwnerNav/);
    assert.doesNotMatch(insights, /OwnerShell|AppShell|AppShell\.Mobile|NavRail/);
    assert.doesNotMatch(kit, /OwnerShell|AppShell|AppShell\.Mobile|NavRail/);
    assert.doesNotMatch(settings, /OwnerShell|AppShell|AppShell\.Mobile|NavRail/);
  });

  it("Top bar frame: one bar, tabs from one config, no rail or strip, no plan gating", () => {
    const workspace = read("components/owner-workspace.tsx");
    const frame = read("components/owner-frame.tsx");
    assert.match(workspace, /<OwnerFrame/);
    assert.doesNotMatch(workspace, /AppShell|StickyHeader|KitRail|EditRail|KitStrip|KitMenuSheet|TodayView/);
    assert.doesNotMatch(read("components/wmds.ts"), /AppShell|StickyHeader/, "the app no longer uses AppShell or StickyHeader");
    for (const gone of ["kit-rail", "kit-strip", "edit-rail", "kit-menu-sheet"]) {
      assert.equal(existsSync(join(process.cwd(), `components/shell/${gone}.tsx`)), false, `${gone} removed`);
    }
    assert.match(workspace, /shellTabs\(\{ pitches: pitches != null \}\)/);
    assert.match(frame, /<Tab\.Group/);
    assert.match(frame, /variant="pill"/);
    assert.match(frame, /end=\{\s*tab\.proTag/, "Pro tag on the tab, display only");
    assert.match(frame, /<SkipLink/);
    assert.match(frame, /max-w-\[1140px\]/);
    assert.match(frame, /<SupportFooter/);
    assert.match(workspace, /<h1 className="sr-only">\{shellTabLabel\(view\)\}<\/h1>/, "H1 is the tab name");
    assert.doesNotMatch(workspace, /router\.(push|replace)|useRouter|usePathname/);
    for (const file of ["components/owner-workspace.tsx", "components/shell/insights-view.tsx", "components/shell/account-view.tsx", "components/owner-frame.tsx"]) {
      assert.doesNotMatch(read(file), /checkout|stripe|users\.plan/i, `${file}: no checkout, no plan read`);
    }
    const files = [
      "components/owner-frame.tsx",
      "components/kit/kit-page.tsx",
      "components/kit/kit-full-preview.tsx",
      "components/kit/kit-dialogs.tsx",
      "components/shell/share-kit.tsx",
      "components/shell/today-view.tsx",
      "components/shell/insights-view.tsx",
      "components/shell/insights-briefing.tsx",
      "components/shell/week-table.tsx",
      "components/shell/account-view.tsx",
    ];
    for (const file of files) {
      const src = read(file);
      assert.doesNotMatch(src, /TODO\(wmds-gap\)/, `${file}: stand-in left`);
      assert.doesNotMatch(src, /#[0-9a-fA-F]{3,8}\b|rgba?\(/, `${file}: raw colour`);
    }
  });

  it("does not ship GridOverlay as product chrome", () => {
    const frame = read("components/app-frame.tsx");
    const chrome = read("components/owner-chrome.tsx");
    const insights = read("app/insights/page.tsx");
    const kit = [read("app/k/[handle]/page.tsx"), read("components/public-kit-page.tsx")].join("\n");
    const layout = read("app/layout.tsx");

    assert.doesNotMatch(frame, /<OwnerGridOverlay|<GridOverlay|ExampleGridControls/);
    assert.doesNotMatch(chrome, /<GridOverlay|ExampleGridControls/);
    assert.doesNotMatch(insights, /<GridOverlay|ExampleGridControls/);
    assert.doesNotMatch(kit, /<OwnerGridOverlay|<GridOverlay|ExampleGridControls/);
    assert.doesNotMatch(layout, /<GridOverlay|ExampleGridControls/);
  });

  it("mounts one Toaster at the app root", () => {
    const layout = read("app/layout.tsx");
    const toaster = read("components/app-toaster.tsx");
    const barrel = read("components/wmds.ts");

    assert.match(barrel, /Toaster/);
    assert.match(barrel, /toast,/);
    assert.match(toaster, /<Toaster position="bottom-right" \/>/);
    assert.match(layout, /<AppToaster \/>/);
    assert.doesNotMatch(read("components/owner-chrome.tsx"), /<Toaster/);
    assert.doesNotMatch(read("components/proof-posts.tsx"), /<Toaster/);
    assert.doesNotMatch(read("components/insights-loading.tsx"), /<Toaster/);
    assert.doesNotMatch(read("components/reach-chart.tsx"), /<Toaster/);
  });

  it("Insights product toasts pass title and description", () => {
    const share = read("components/share-kit-button.tsx");
    const proof = read("components/proof-posts.tsx");
    const copy = read("lib/copy.ts");
    const layout = read("app/layout.tsx");
    const ownerKit = ["components/owner-workspace.tsx", "components/kit/kit-dialogs.tsx", "components/kit/posts-dialog.tsx", "components/kit/kit-page.tsx", "components/kit/kit-full-preview.tsx"].map(read).join("\n");
    const sources = [share, proof, read("components/owner-workspace.tsx"), read("components/kit/posts-dialog.tsx")];
    const blocks = sources.flatMap(toastAddBlocks);

    assert.equal(blocks.length, 13); // share, proof posts, workspace (theme, profile, contact, brands), posts dialog (hide, restore, undo)
    for (const block of blocks) {
      assert.match(block, /\btitle:/);
      assert.match(block, /\bdescription:/);
    }

    assert.match(copy, /TOAST_KIT_COPIED_TITLE = "Kit link copied"/);
    assert.match(copy, /TOAST_KIT_COPIED_DESCRIPTION = "The public kit URL is ready to paste."/);
    assert.match(copy, /TOAST_KIT_COPY_FAILED_TITLE/);
    assert.match(copy, /TOAST_POST_HIDDEN_TITLE = "Post hidden from kit"/);
    assert.match(copy, /TOAST_POST_HIDDEN_DESCRIPTION = "It no longer appears in the shareable Pitchkit."/);
    assert.match(copy, /TOAST_POST_RESTORED_TITLE = "Post restored to kit"/);
    assert.match(copy, /TOAST_POST_RESTORED_DESCRIPTION = "It appears in the shareable Pitchkit again."/);
    assert.match(copy, /TOAST_HIDE_FAILED_TITLE/);
    assert.match(copy, /TOAST_RESTORE_FAILED_TITLE/);
    assert.match(copy, /TOAST_KIT_PROFILE_FAILED_TITLE/);
    assert.match(copy, /TOAST_KIT_PROFILE_FAILED_DESCRIPTION/);
    assert.match(share, /TOAST_KIT_COPIED_TITLE/);
    assert.match(share, /TOAST_KIT_COPIED_DESCRIPTION/);
    assert.doesNotMatch(proof, /TOAST_POST_HIDDEN_TITLE|hideFromKit|restoreToKit|MoreMenu/);
    assert.match(ownerKit, /TOAST_POST_HIDDEN_TITLE/);
    assert.match(ownerKit, /TOAST_POST_HIDDEN_DESCRIPTION/);
    assert.match(ownerKit, /TOAST_POST_RESTORED_TITLE/);
    assert.match(ownerKit, /TOAST_POST_RESTORED_DESCRIPTION/);
    assert.match(ownerKit, /TOAST_KIT_PROFILE_FAILED_TITLE/);
    assert.match(ownerKit, /TOAST_THEME_SAVED_TITLE/);
    assert.match(ownerKit, /saveKitProfile/);
    assert.match(ownerKit, /TOAST_KIT_SAVED_TITLE/);
    assert.match(read("components/kit/kit-dialogs.tsx"), /OwnerPastBrands/);
    assert.match(read("components/past-brands.tsx"), /past-brands-owner-empty/);
    assert.match(read("components/past-brands.tsx"), /Add result|Clear result/);
    assert.match(read("components/wmds.ts"), /Select/);
    // One Tailwind build: WMDS theme.css in globals.css, never the prebuilt styles.css beside it.
    assert.doesNotMatch(layout, /@thewhatmatters\/wmds\/styles\.css/);
    assert.match(read("app/globals.css"), /@import "@thewhatmatters\/wmds\/theme\.css";/);
    assert.doesNotMatch(proof, /setPostNotice\("Post (hidden|restored)/);
  });

  it("Insights chrome matches creator Insights pattern", () => {
    const page = read("app/insights/page.tsx");
    const chrome = read("components/owner-chrome.tsx");
    const stats = read("components/insights-stats.tsx");
    const proof = read("components/proof-posts.tsx");
    const chart = read("components/reach-chart.tsx");
    const audience = read("components/audience-fit.tsx");
    const copy = read("lib/copy.ts");
    const card = read("components/kit-profile.tsx");

    assert.match(chrome, /PageHeader/);
    assert.match(chrome, /title="Insights"/);
    assert.doesNotMatch(chrome, /ShareKitButton|Share kit/);
    assert.doesNotMatch(read("components/insights-loading.tsx"), /ShareKitButton|Share kit/);
    assert.match(read("components/owner-frame.tsx"), /SharePopover/);
    assert.match(read("components/share-kit-button.tsx"), /Share kit/);
    assert.match(copy, /Private to you/);
    assert.match(chrome, /INSIGHTS_PRIVATE/);
    assert.match(stats, /label="Engagement rate"/);
    assert.doesNotMatch(stats, /label="ER"/);
    assert.match(stats, /EngagementRateFormulaTooltip/);
    assert.match(read("components/engagement-rate-info.tsx"), /ENGAGEMENT_FORMULA/);
    assert.match(read("components/engagement-rate-info.tsx"), /<Tooltip/);
    assert.match(read("components/engagement-rate-info.tsx"), /IconButton/);
    assert.match(read("components/engagement-rate-info.tsx"), /onOpenChange/);
    assert.match(read("components/engagement-rate-info.tsx"), /onClick/);
    assert.match(read("components/engagement-rate-info.tsx"), /delay=\{0\}/);
    assert.match(read("components/wmds.ts"), /Tooltip/);
    assert.match(read("components/wmds.ts"), /IconButton/);
    assert.doesNotMatch(chrome, /ENGAGEMENT_FORMULA/);
    assert.doesNotMatch(chrome, /PATTERN_FORMULA_CLASS/);
    assert.match(read("lib/inventory.ts"), /\(likes \+ comments \+ saves \+ shares\) ÷ reach/);
    assert.doesNotMatch(chrome, /÷ followers/);
    assert.doesNotMatch(card, />ER</);
    assert.match(card, /Engagement rate/);
    assert.doesNotMatch(stats, /<Stat\.Group/);
    assert.doesNotMatch(stats, /trend=/);
    assert.match(stats, /PATTERN_STAT_CLASS/);
    assert.match(stats, /label="Typical reach"/);
    assert.match(stats, /label="Saves"/);
    assert.doesNotMatch(stats, /showInsightsMetrics/);
    assert.match(read("components/pattern-tokens.ts"), /PATTERN_STAT_CLASS = "col-span-2 md:col-span-4 lg:col-span-3 h-full"/);
    assert.match(read("lib/posted-at.ts"), /year: "numeric"/);
    assert.match(proof, /formatPostedAt/);
    assert.doesNotMatch(proof, /month: "short"/);
    assert.match(proof, /Recent proof/);
    assert.doesNotMatch(chrome, /Six posts|Top-performing posts/);
    assert.doesNotMatch(proof, /Six posts|Top-performing posts/);
    assert.match(proof, /Tab\.Group/);
    assert.match(proof, /value="reach"/);
    assert.match(proof, /value="engagement"/);
    assert.match(proof, /value="saves"/);
    assert.doesNotMatch(proof, /MoreMenu|Hide from kit|Swap post|AlertDialog|toast\.add/);
    assert.doesNotMatch(proof, /hideFromKit|restoreToKit|Manage ranked post|Manage hidden post/);
    assert.match(proof, /partitionOwnerProofPosts/);
    assert.match(proof, /setOwnerPosts\(posts\)/);
    assert.match(proof, /shown\.length\} shown/);
    assert.match(proof, /Hidden/);
    assert.match(read("lib/kit-visibility.ts"), /POST \/api\/media\/hide/);
    assert.match(read("lib/kit-visibility.ts"), /POST \/api\/media\/restore/);
    assert.match(read("app/api/media/hide/route.ts"), /mediaVisibilityResponse\(request, "hide"\)/);
    assert.match(read("app/api/media/restore/route.ts"), /mediaVisibilityResponse\(request, "restore"\)/);
    assert.doesNotMatch(read("lib/kit-visibility.ts"), /\/api\/kit\/visibility/);
    assert.doesNotMatch(read("lib/kit-visibility.ts"), /localStorage\.(get|set)Item/);
    assert.doesNotMatch(read("lib/kit-visibility.ts"), /persistLocalStub/);
    assert.doesNotMatch(read("components/proof-posts.tsx"), /localStorage/);
    assert.match(read("lib/schema.ts"), /hidden_from_kit_at/);
    assert.match(read("lib/store.ts"), /hiddenOverlayForHandle/);
    assert.match(read("lib/store.ts"), /Includes every owner row/);
    assert.match(read("lib/kit-visibility.ts"), /partitionOwnerProofPosts/);
    assert.doesNotMatch(read("app/insights/page.tsx"), /mediaVisibleOnKit/);
    assert.match(audience, /Chart\.RankedBars/);
    assert.match(chart, /Chart\.Cartesian/);
    assert.match(chart, /variant="outlined"/);
    assert.match(chart, /Reach over 30 days/);
    assert.match(chart, /REACH_INSUFFICIENT_TITLE/);
    assert.match(chart, /<Badge variant="neutral" emphasis="muted">\{REACH_NO_DATA_LABEL\}<\/Badge>/);
    assert.doesNotMatch(chart, /ExampleGridControls|pitchKitStyles|PitchKitExample/);
    assert.doesNotMatch(audience, /ExampleGridControls|pitchKitStyles|PitchKitExample/);

    assert.match(chart, /reachChartSurface/);
    assert.match(chart, /hasInsights/);
    assert.match(chart, /retrieving/);
    assert.match(chart, /Chart\.Loading/);
    assert.match(chart, /data-chart-slot=\{slot\}/);
    assert.doesNotMatch(chart, /Graph data/);
    assert.doesNotMatch(audience, /Graph data/);
    assert.doesNotMatch(chrome, /EXAMPLE_COUNTRY_MIX|EXAMPLE_AGE_MIX|EXAMPLE_CITY_MIX|EXAMPLE_GENDER_MIX/);
    assert.doesNotMatch(chrome, /audience \?\? SEED_AUDIENCE/);
    assert.doesNotMatch(chrome, /SEED_AUDIENCE/);
    assert.match(chrome, /resolveOwnerAudience\(audience\)/);
    assert.match(audience, /AUDIENCE_INSUFFICIENT_TITLE/);
    assert.match(audience, /PATTERN_AUDIENCE_EMPTY_WELL_CLASS/);
    assert.match(audience, /PATTERN_AUDIENCE_EMPTY_COPY_CLASS/);
    assert.match(audience, /<Badge variant="neutral" emphasis="muted">\{REACH_NO_DATA_LABEL\}<\/Badge>/);
    assert.doesNotMatch(audience, /PATTERN_REACH_EMPTY_COPY_CLASS/);
    assert.match(audience, /audienceFitSurface/);
    assert.match(audience, /data-audience-slot=\{slot\}/);
    assert.doesNotMatch(audience, /if \(!visible\) \{\s*return null/);
    assert.match(read("lib/copy.ts"), /AUDIENCE_INSUFFICIENT_TITLE = "No audience data yet"/);
    assert.match(
      read("lib/copy.ts"),
      /AUDIENCE_INSUFFICIENT_BODY =\s*"Connect Instagram Insights demographics when available\."/,
    );
    assert.doesNotMatch(read("lib/copy.ts"), /Not enough audience data yet/);
    assert.match(read("lib/audience.ts"), /resolveOwnerAudience/);
    assert.match(read("lib/audience.ts"), /Never EXAMPLE/);
    assert.match(chrome, /Refresh/);
    assert.match(chrome, /name="refresh"/);
    assert.match(chrome, /InsightsLoading/);
    assert.match(chrome, /setRefreshing\(true\)/);
    // Daily account reach only: a post's median lifetime reach is a different unit (its own tile).
    assert.doesNotMatch(chart, /typicalReach|key: "typical"/);
    // One series: no legend, the title names it (Product Designer, 2026-12-14). Compare on: both lines.
    assert.match(chart, /\{compare \? <Chart\.Legend config=\{config\} keys=\{seriesKeys\} \/> : null\}/);
    assert.match(chart, /animate="none"/);
    assert.doesNotMatch(read("components/owner-chrome.tsx"), /<ReachChart[^>]*typicalReach/);
    assert.match(read("components/wmds.ts"), /chartMaxTicksForWidth/);
    assert.match(read("package.json"), /"@thewhatmatters\/wmds": "0\.6\.4"/);
    // The real package name, no npm alias (WMDS 0.6.4, 2026-12-18).
    assert.doesNotMatch(read("package.json"), /@whatmatters\/wmds|npm:@thewhatmatters/);
    assert.doesNotMatch(
      read("package.json"),
      /29bef582fd60bb2398014f1c797b34fcf30bc791|61f8921ac037839da660740da23763813f77d2ee|96f44587b3b3ff1c44de9f1e5adba61a661d30e1|368560cd22bee2c5320b0b0e8038c30affa4bdea|9b4a1798aff97322b4167519c14ec802a1878b97|0718bdcb87975d3389ad11770bb479c293d33200|14d50cda0302e263cb350409f2cea34de03c7c2e|cd18e7a29afd0c0d774552c1a3d665f480f51bd4|70da6a4c50d8efc1e687b20f231c6e4f1f6190c6|dc813326028c0fe1cc5f3719466a32607bab4504|55944edfc8039b6682882c65d1a956b1e51fba21|75f8a41e8b131906378b340a4106a486ddd5173f|3f13630|73277bab|f188148c02347b56b1a1c549b06201cce1777945|9f06fb63eae885803b1e8abdc35edecbbe0870d9|122ab5d1a8bf54f91a5a584ac6037f5f518e8a46|a1f458af6075c6e81ecda4954abd946209e82534|e397bdc79ac8eb5029d78d1eed65947bf89b3ddc/,
    );
    assert.match(read("components/wmds.ts"), /TextArea/);
    assert.match(read("components/wmds.ts"), /dialogFooterActionsClasses/);
    assert.match(read("lib/kit-owner-routes.ts"), /patchOwnerKitProfile/);
    assert.match(read("lib/graph-store.ts"), /persistOwnerKitProfile/);
    assert.match(read("lib/kit-profile.ts"), /PITCHKIT_INTRO_HARD_LIMIT = 280/);
    assert.match(read("lib/kit-profile.ts"), /PITCHKIT_BRANDS_MAX = 8/);
    assert.match(read("lib/kit-profile.ts"), /PITCHKIT_BRAND_LOGO_KEYS/);
    assert.match(read("components/pattern-tokens.ts"), /examples-pitchkit--intro-owner/);
    assert.match(read("components/pattern-tokens.ts"), /examples-pitchkit--past-brands-owner/);
    assert.match(page, /OwnerWorkspace/);
    // Each segment's PageHeader is the page h1 (axe page-has-heading-one).
    assert.match(read("components/owner-chrome.tsx"), /<PageHeader[^>]*as="h1"/);
    // Shell C: Pitches opens with the serif sentence; the shell's quiet h1 names the tab (one h1 per view).
    assert.doesNotMatch(read("components/owner-pitches.tsx"), /<h1|as="h1"/);
    assert.match(read("components/owner-pitches.tsx"), /<ShellSentence>\{PITCHES_SENTENCE\}<\/ShellSentence>/);
    assert.doesNotMatch(page, /<AppFrame|layout="stretch"|min-h-dvh/);
    assert.doesNotMatch(page, /Owner Insights\. Brands never see this page/);
    assert.match(read("components/pattern-tokens.ts"), /examples-pitchkit--creator-insights/);
    assert.match(read("components/pattern-tokens.ts"), /examples-pitchkit--creator-insights-loading/);
    assert.match(read("components/pattern-tokens.ts"), /examples-pitchkit--insufficient-reach-data/);
    assert.match(read("components/pattern-tokens.ts"), /examples-pitchkit--insufficient-audience-data/);
    assert.match(
      read("components/pattern-tokens.ts"),
      /examples-pitchkit--insufficient-reach-and-audience-data/,
    );
    assert.match(read("components/pattern-tokens.ts"), /examples-pitchkit--graph-data-unavailable/);
    assert.match(read("components/pattern-tokens.ts"), /examples-pitchkit--shareable-pitch-kit/);
    assert.match(read("components/pattern-tokens.ts"), /examples-pitchkit--shareable-insufficient-reach/);
    assert.match(read("components/pattern-tokens.ts"), /@thewhatmatters\/wmds@0\.6\.2/);
    assert.doesNotMatch(read("components/pattern-tokens.ts"), /examples-pitchkit--theme-picker-owner/);
    assert.match(read("components/pattern-tokens.ts"), /PATTERN_PUBLIC_REACH_CARD_CLASS = "col-span-full min-w-0"/);
    assert.match(read("components/pattern-tokens.ts"), /PATTERN_PUBLIC_COUNTRIES_CARD_CLASS = "col-span-full min-w-0"/);
    assert.doesNotMatch(read("components/kit-profile.tsx"), /PATTERN_DASHBOARD_GRID_CLASS|PATTERN_REACH_CARD_CLASS/);
    assert.match(read("components/pattern-tokens.ts"), /PATTERN_PUBLIC_REACH_CHART_MIN_HEIGHT = 220/);
    assert.match(read("components/pattern-tokens.ts"), /examples-pitchkit--account-settings-owner/);
    assert.match(read("components/pattern-tokens.ts"), /examples-pitchkit--owner-pitch-kit/);
    assert.match(read("components/pattern-tokens.ts"), /examples-pitchkit--creator-identity-public/);
    assert.match(
      read("components/pattern-tokens.ts"),
      /examples-pitchkit--creator-identity-owner-settings/,
    );
    assert.match(read("components/pattern-tokens.ts"), /examples-pitchkit--creator-identity-loading/);
    assert.match(
      read("components/pattern-tokens.ts"),
      /examples-pitchkit--creator-identity-missing-photo/,
    );
    assert.match(
      read("components/pattern-tokens.ts"),
      /examples-pitchkit--creator-identity-missing-name/,
    );
    assert.match(
      read("components/pattern-tokens.ts"),
      /components-data-display-chart--cartesian-no-data-gaps/,
    );
    assert.match(
      read("components/pattern-tokens.ts"),
      /PATTERN_REACH_EMPTY_WELL_CLASS =\s*`\$\{PATTERN_CARD_WELL_CLASS\} h-full w-full items-center justify-center text-center`/,
    );
    assert.match(
      read("components/pattern-tokens.ts"),
      /PATTERN_REACH_EMPTY_COPY_CLASS =\s*`\$\{PATTERN_EMPTY_COPY_CLASS\} items-center text-center`/,
    );
    assert.match(
      read("components/pattern-tokens.ts"),
      /PATTERN_EMPTY_COPY_CLASS = "flex max-w-lg flex-col gap-2"/,
    );
    assert.doesNotMatch(
      read("components/pattern-tokens.ts"),
      /PATTERN_REACH_EMPTY_COPY_CLASS =\s*"[^"]*gap-3/,
    );
    assert.match(read("components/reach-chart.tsx"), /PATTERN_REACH_EMPTY_COPY_CLASS/);
    assert.match(read("components/reach-chart.tsx"), /<Badge variant="neutral" emphasis="muted">\{REACH_NO_DATA_LABEL\}<\/Badge>/);
    assert.match(read("components/audience-fit.tsx"), /<Badge variant="neutral" emphasis="muted">\{REACH_NO_DATA_LABEL\}<\/Badge>/);
    assert.match(
      read("components/pattern-tokens.ts"),
      /PATTERN_AUDIENCE_EMPTY_COPY_CLASS = PATTERN_REACH_EMPTY_COPY_CLASS/,
    );
    assert.match(chrome, /<ReachChart[\s\S]*<AudienceFit/);
    assert.match(chart, /REACH_INSUFFICIENT_TITLE/);
    assert.match(audience, /AUDIENCE_INSUFFICIENT_TITLE/);
    assert.match(read("components/pattern-tokens.ts"), /PATTERN_HEADER_SKELETON_COPY_CLASS/);
    assert.match(read("components/pattern-tokens.ts"), /PATTERN_REACH_CHART_MIN_HEIGHT = 344/);
    assert.match(read("lib/copy.ts"), /REACH_INSUFFICIENT_TITLE = "No reach data yet"/);
    assert.match(
      read("lib/copy.ts"),
      /REACH_INSUFFICIENT_BODY = "Instagram hasn’t sent any daily numbers yet\."/,
    );
    assert.doesNotMatch(read("lib/copy.ts"), /Not enough reach history yet|invent a chart from a/);
    assert.match(chart, /\{ label: REACH_NO_DATA_LABEL, ranges \}/);
    assert.match(chart, /as ComponentProps<typeof Chart\.Cartesian>/);
    assert.match(chart, /function ReachCartesianChart/);
    // No Typical reach line on the daily chart (randy-insights-investigation): it draws daily reach only.
    assert.match(chart, /seriesKeys=\{seriesKeys\}/);
    assert.match(read("lib/copy.ts"), /REACH_NO_DATA_LABEL = "No data"/);
    assert.match(read("lib/reach-series.ts"), /fillReachCalendarGaps/);
    assert.doesNotMatch(chart, /backgroundPatternDiagonalLines|hatchPattern/);
    assert.doesNotMatch(read("components/insights-loading.tsx"), /noData|REACH_NO_DATA_LABEL/);
    assert.match(read("lib/reach-series.ts"), /reachChartSurface/);
    assert.match(read("app/insights/page.tsx"), /grid === "retrieving"/);
    assert.match(read("app/insights/page.tsx"), /grid !== "pulling"/);

    const loading = read("components/insights-loading.tsx");
    assert.match(loading, /label="Followers" value="" loading/);
    assert.match(loading, /label="Engagement rate" value="" loading/);
    assert.match(loading, /label="Typical reach" value="" loading/);
    assert.match(loading, /label="Saves" value="" loading/);
    assert.match(loading, /aria-label="Loading reach over 30 days"/);
    assert.match(loading, /aria-label="Loading audience fit"/);
    assert.match(loading, /aria-label="Loading recent proof"/);
    assert.match(loading, /proofSkeletonCount = 6/);
    assert.match(loading, /<Skeleton/);
    assert.doesNotMatch(loading, /<Chart|Chart\.Loading|<Toaster/);
    assert.doesNotMatch(loading, /ExampleGridControls|GridOverlay/);
    assert.doesNotMatch(loading, /No reach data yet|Not enough reach history yet|No audience data yet|Not enough audience data yet/);
    assert.doesNotMatch(chrome, /<Toaster/);
    assert.doesNotMatch(read("components/insights-loading.tsx"), /<Toaster/);
    assert.match(
      read("components/pattern-tokens.ts"),
      /PATTERN_PLACEHOLDER_CLASS =\s*"col-span-full flex min-h-\[60vh\] flex-col items-center justify-center gap-3 text-center"/,
    );
    assert.match(
      read("components/pattern-tokens.ts"),
      /PATTERN_PLACEHOLDER_TITLE_CLASS = "type-heading-1 text-fg tracking-tight"/,
    );
    assert.match(
      read("components/pattern-tokens.ts"),
      /PATTERN_PLACEHOLDER_BODY_CLASS = "type-body text-fg max-w-md text-muted"/,
    );
    assert.doesNotMatch(read("components/kit/kit-full-preview.tsx"), /aria-label="Public kit preview"|PATTERN_THEME_PREVIEW_CLASS/);
    assert.match(read("components/kit/kit-page.tsx"), /<KitFullPreview/);
    assert.doesNotMatch(read("components/owner-workspace.tsx"), /PitchKitComingSoon|Coming soon/);
    assert.doesNotMatch(read("lib/copy.ts"), /PITCHKIT_COMING_SOON|Coming soon/);
    assert.match(read("app/layout.tsx"), /className="bg-body min-h-screen"/);
  });

  it("hide/restore persist through owner APIs and an httpOnly overlay, not localStorage", () => {
    const hide = read("app/api/media/hide/route.ts");
    const restore = read("app/api/media/restore/route.ts");
    const hidden = read("lib/hidden-kit.ts");
    const store = read("lib/store.ts");
    const data = read("DATA.md");
    const migration = read("db/005_media_hidden_from_kit.sql");
    const schema = read("lib/schema.ts");
    const kit = read("lib/kit.ts");
    const insights = read("app/insights/page.tsx");
    const publicKit = [read("app/k/[handle]/page.tsx"), read("components/public-kit-page.tsx")].join("\n");

    assert.match(hide, /mediaVisibilityResponse/);
    assert.match(hide, /"hide"/);
    assert.match(restore, /mediaVisibilityResponse/);
    assert.match(restore, /"restore"/);
    assert.match(hidden, /export async function hideFromKit/);
    assert.match(hidden, /export async function restoreToKit/);
    assert.match(hidden, /pitchkit_hidden|HIDDEN_COOKIE/);
    assert.match(hidden, /HttpOnly/);
    assert.match(store, /excludeHiddenFromPublicKit/);
    assert.match(store, /export \{ hideFromKit, restoreToKit/);
    assert.match(store, /hiddenOverlayForHandle/);
    assert.match(hidden, /mergeHiddenOverlay/);
    assert.match(read("lib/hidden-kit-kv.ts"), /getCloudflareContext/);
    assert.match(read("lib/hidden-kit-kv.ts"), /HIDDEN_KIT/);
    assert.match(read("lib/hidden-kit-kv.ts"), /hidden:\$\{userId\}/);
    assert.match(read("lib/hidden-kit-kv.ts"), /async: true/);
    assert.match(read("wrangler.jsonc"), /"binding": "HIDDEN_KIT"/);
    assert.match(read("wrangler.jsonc"), /8a50f78eca5e4bf7bbabc96d9f9df63c/);
    assert.match(read("wrangler.jsonc"), /^\s+"hyperdrive":/m);
    assert.doesNotMatch(read("wrangler.jsonc"), /\/\/\s+"hyperdrive":/);
    assert.match(read("wrangler.jsonc"), /"binding": "HYPERDRIVE"/);
    assert.match(read("wrangler.jsonc"), /"binding": "HYPERDRIVE_PREVIEW"/);
    assert.match(read("wrangler.jsonc"), /bf225442516d44f599e083b72df886cd/);
    assert.doesNotMatch(hidden, /__pitchkitHiddenFromKit/);
    assert.match(kit, /excludeHiddenFromPublicKit/);
    assert.match(publicKit, /hiddenOverlayForHandle/);
    assert.doesNotMatch(publicKit, /HIDDEN_COOKIE|sessionOwnsHandle/);
    assert.match(schema, /hidden_from_kit_at/);
    assert.match(data, /hidden_from_kit_at/);
    assert.match(migration, /hidden_from_kit_at timestamptz/);
    assert.match(insights, /hiddenOverlayForHandle/);
    assert.match(insights, /HIDDEN_COOKIE/);
    assert.doesNotMatch(publicKit, /HIDDEN_COOKIE/);
    assert.doesNotMatch(hidden, /localStorage/);
    assert.doesNotMatch(store, /localStorage/);
    assert.doesNotMatch(hide, /localStorage/);
    assert.doesNotMatch(restore, /localStorage/);
  });

  it("Workers Builds wrangler upload generates the OpenNext worker first", () => {
    const wrangler = read("wrangler.jsonc");
    const pkg = read("package.json");
    assert.match(wrangler, /"main": "worker\.ts"/);
    assert.match(read("worker.ts"), /from "\.\/\.open-next\/worker\.js"/);
    assert.match(read("worker.ts"), /async scheduled\(/);
    assert.match(wrangler, /"crons": \["0 \* \* \* \*"\]/);
    assert.match(wrangler, /opennextjs-cloudflare build/);
    assert.match(pkg, /opennextjs-cloudflare build && opennextjs-cloudflare deploy/);
  });

  it("preview deep links: ?menu=open is gated off when live Instagram secrets exist; #danger-zone anchor", () => {
    const page = read("app/insights/page.tsx");
    assert.match(page, /const previewOnly = !hasLiveAuthSecrets\(await readSecrets\("page"\)\)/);
    assert.match(page, /menu === "open" && previewOnly/);
    assert.match(read("components/delete-account-control.tsx"), /id="danger-zone"/);
  });

  it("settings is account only", () => {
    const page = read("app/settings/page.tsx");
    const settings = read("components/account-settings.tsx");
    const disconnect = read("components/delete-account-control.tsx");
    const chrome = read("components/owner-chrome.tsx");
    const workspace = read("components/owner-workspace.tsx");
    const strip = read("components/creator-identity-strip.tsx");
    const copy = read("lib/copy.ts");
    const identityBlocks = toastAddBlocks(read("components/share-kit-button.tsx"));
    assert.match(page, /insightsGate/);
    assert.match(page, /resolveSession/);
    assert.match(page, /AccountSettings/);
    assert.match(page, /kit\.user/);
    assert.doesNotMatch(page, /<AppFrame|OWNER_GRID_MAX|OwnerNav/);
    assert.match(settings, /examples-pitchkit--account-settings-owner/);
    assert.match(settings, /Connected Instagram/);
    assert.match(settings, /Share kit/);
    assert.doesNotMatch(settings, /kitPath|>\s*Copy\s*</);
    assert.match(settings, /Last synced/);
    assert.match(settings, /title="Account settings"/);
    assert.match(settings, /ACCOUNT_MENU_LABEL|My account/);
    assert.match(settings, /size="md"/);
    assert.match(settings, /Dropdown/);
    assert.match(settings, /<Dialog/);
    assert.match(settings, /Dialog\.Content/);
    assert.match(settings, /CreatorIdentityStrip/);
    assert.match(settings, /nameAs="p"/);
    assert.match(settings, /showProfessionalChip/);
    assert.match(settings, /PATTERN_SETTINGS_CARD_CLASS/);
    assert.match(settings, /PATTERN_PAGE_CLASS/);
    assert.match(settings, /PATTERN_USER_SETTINGS_BODY_CLASS/);
    assert.match(settings, /PATTERN_ACCOUNT_MENU_SEPARATOR_CLASS/);
    assert.match(settings, new RegExp(AUTH_SIGNOUT_PATH));
    assert.match(settings, /<DeleteAccountControl/);
    assert.match(disconnect, /DELETE_ACCOUNT_TITLE/);
    assert.match(disconnect, /DELETE_ACCOUNT_CONFIRM/);
    assert.match(disconnect, /DANGER_ZONE_CAPTION/);
    assert.match(copy, /Delete your Pitchkit account\?/);
    assert.match(copy, /DANGER_ZONE_CAPTION = "Danger zone"/);
    assert.match(copy, /Your Instagram account itself isn.t touched\. This can.t be\\u00a0undone\./);
    assert.match(settings, /AccountSettingsDialog/);
    assert.match(settings, /defaultSettingsOpen/);
    assert.doesNotMatch(workspace, /href="\/settings"|Account<\/a>/);
    assert.doesNotMatch(settings, /href="\/delete"/);
    assert.doesNotMatch(workspace, /href="\/delete"/);
    assert.match(disconnect, new RegExp(`action="${AUTH_DISCONNECT_PATH}"`));
    assert.match(disconnect, /method="post"/);
    assert.match(disconnect, /<AlertDialog/);
    assert.match(disconnect, /confirmLabel=\{DELETE_ACCOUNT_ACTION\}/);
    assert.match(disconnect, /confirmRole="destructive"/);
    assert.match(read("app/auth/disconnect/route.ts"), /disconnectOwner/);
    assert.match(disconnect, /name="confirm" value="delete"/);
    assert.doesNotMatch(chrome, /Reconnect Instagram/);
    assert.doesNotMatch(chrome, /DisconnectControl/);
    assert.match(settings, /\{RECONNECT_ACTION\}/);
    assert.match(settings, /\{DISCONNECT_INSTAGRAM_TRIGGER\}/);
    assert.match(copy, /RECONNECT_INSTAGRAM_ACTION = "Reconnect Instagram"/);
    assert.match(copy, /RECONNECT_ACTION = "Reconnect"/);
    assert.doesNotMatch(copy, /DISCONNECT_INSTAGRAM_ACTION/);
    assert.match(read("components/support-footer.tsx"), /\/privacy/);
    assert.match(read("components/support-footer.tsx"), /href="\/terms"/, "Terms in every SupportFooter (Meta needs a Terms URL)");
    assert.match(read("components/support-footer.tsx"), /mailto:\$\{SUPPORT_EMAIL\}/);
    assert.match(read("components/support-footer.tsx"), />Privacy</);
    assert.match(read("components/support-footer.tsx"), />Support</);
    assert.match(read("components/support-footer.tsx"), /PATTERN_FOOTER_BAND_CLASS/);
    assert.match(read("components/support-footer.tsx"), /TextLink/);
    // 44px hit area on the 24px links without moving the footer (a11y leftovers).
    assert.match(read("components/support-footer.tsx"), /"inline-block py-2\.5 -my-2\.5"/);
    assert.doesNotMatch(read("components/support-footer.tsx"), /Reconnect Instagram|scroll-to-top|Vercel|Cloudflare/);
    assert.equal(identityBlocks.length, 2);
    for (const block of identityBlocks) {
      assert.match(block, /\btitle:/);
      assert.match(block, /\bdescription:/);
    }
    assert.match(settings, /copyKitLink/);
    assert.match(read("components/share-kit-button.tsx"), /TOAST_KIT_COPIED_TITLE/);
    assert.match(read("components/share-kit-button.tsx"), /TOAST_KIT_COPIED_DESCRIPTION/);
    assert.match(strip, /displayName != null/);
    assert.match(strip, /followersCount == null/);
    assert.match(strip, /CreatorIdentityStripSkeleton/);
    assert.match(read("components/pattern-tokens.ts"), /PATTERN_IDENTITY_NAMEPLATE_CLASS/);
    assert.match(read("lib/creator-identity.ts"), /professionalAccountLabel/);
    assert.doesNotMatch(settings, /STUB_DISCONNECT/);
    assert.doesNotMatch(chrome, /STUB_DISCONNECT/);
    assert.doesNotMatch(settings, /past brand|Past brand|contact for collab/i);
    assert.doesNotMatch(settings, /Coming soon|KitEdit|ShareableKit|<Stat|Chart\./);
    assert.doesNotMatch(settings, /biography|heatmap|EXAMPLE %/);
    assert.doesNotMatch(page, /past brand|Past brand/i);
    assert.doesNotMatch(workspace, /CreatorIdentityStrip|AccountSettings/);
  });
});

describe("signed in by email, Instagram not connected: skeleton + Connect Instagram dialog", () => {
  const page = read("app/signin/page.tsx");
  const dialog = read("components/connect-instagram-dialog.tsx");
  const skeleton = read("components/owner-admin-skeleton.tsx");
  const copy = read("lib/copy.ts");

  it("account branch renders the skeleton + dialog full bleed, without the old card or SupportFooter", () => {
    const screen = page.slice(page.indexOf("function ConnectInstagramScreen"), page.indexOf("export default"));
    assert.match(screen, /<OwnerAdminSkeleton \/>/);
    assert.match(screen, /<ConnectInstagramDialog/);
    assert.doesNotMatch(screen, /<AppFrame|<SupportFooter|<PageCard/);
    assert.match(page, /if \(account\) \{[\s\S]*?<ConnectInstagramScreen/);
    assert.match(page, /paths=\{\{ connect: AUTH_CONNECT_PATH, signOut: AUTH_SIGNOUT_PATH \}\}/);
  });

  it("restyle copy: new constants only; existing copy unchanged", () => {
    assert.match(copy, /export const CONNECT_INSTAGRAM_TITLE = "Connect Instagram";/);
    assert.match(copy, /export const CONNECT_INSTAGRAM_PENDING = "Opening Instagram…";/);
    assert.match(copy, /export const CONNECT_INSTAGRAM_PROMPT = "Connect Instagram to build your live media kit.";/);
    assert.match(copy, /export const CONNECT_DIALOG_TITLE = "Build your live media kit";/);
    assert.match(copy, /export const CONNECT_DIALOG_SUBTITLE =\s+"Connect Instagram once and Pitchkit keeps your numbers, audience and best posts up to(?: |\u00a0|\\u00a0)date\.";/);
    for (const name of ["CONNECT_DIALOG_TITLE", "CONNECT_DIALOG_SUBTITLE", "DISCLOSURE_V2", "PROFESSIONAL_NOTE", "SIGN_OUT_ACTION", "CONNECT_PRIVACY_LINK"]) {
      assert.match(dialog, new RegExp(`\\{${name}\\}|=\\{${name}\\}|: ${name}\\b`), name);
    }
    assert.match(dialog, /\{pending \? \(\s+CONNECT_INSTAGRAM_PENDING/);
    assert.match(read("components/connect-button.tsx"), /statusLabels: \{ loading: CONNECT_INSTAGRAM_PENDING \}/);
  });

  it("connect Dialog can't be dismissed and no longer carries Delete account", () => {
    assert.match(dialog, /<Dialog open onOpenChange=\{\(\) => \{\}\} dismissOnBackdrop=\{false\} dismissOnEscape=\{false\}>/);
    assert.match(dialog, /className=\{DIALOG_PANEL_CLASS\}\s+showClose=\{false\}/);
    assert.match(dialog, /max-w-\[600px\]!/);
    assert.match(dialog, /action=\{paths\.connect\} method="post"/);
    assert.match(dialog, /action=\{paths\.signOut\} method="post"/);
    assert.doesNotMatch(dialog, /href="\/delete"/, "no links pill; Delete is reached from /privacy");
    assert.match(dialog, /<TextLink href="\/privacy" className=\{PRIVACY_LINK_CLASS\}>/);
    assert.doesNotMatch(dialog, /AlertDialog|DELETE_ACCOUNT|paths\.disconnect|confirm/);
    assert.doesNotMatch(dialog, /from "@\/lib\/session"/);
  });

  it("skeleton is inert, hidden from assistive tech, WMDS light, and uses the real kit containers", () => {
    assert.match(skeleton, /aria-hidden="true"\s+inert\s+data-theme="light"/);
    assert.match(skeleton, /h-dvh overflow-hidden bg-body/);
    for (const token of ["OWNER_BAR_CLASS", "KIT_PAGE_CLASS", "KIT_THEME_GROUND_CLASS", "KIT_STAT_GRID_CLASS", "PATTERN_AUDIENCE_WELL_CLASS"]) {
      assert.match(skeleton, new RegExp(token), token);
    }
    assert.match(skeleton, /PITCHKIT_OWNER_TITLE/);
    assert.match(read("components/kit-profile.tsx"), /const STAT_GRID = KIT_STAT_GRID_CLASS;/);
  });

  it("noscript fallback keeps connect, sign out and the delete link working without JS", () => {
    const noscript = page.slice(page.indexOf("<noscript>"), page.indexOf("</noscript>"));
    assert.match(noscript, new RegExp(`action="${AUTH_CONNECT_PATH}"`));
    assert.match(noscript, /action=\{AUTH_SIGNOUT_PATH\}/);
    assert.match(noscript, /href="\/delete"/);
    assert.doesNotMatch(noscript, /AUTH_DISCONNECT_PATH/);
  });

  it("dev connect preview is development-only", async () => {
    const { devConnectPreviewEnabled } = await import("./env");
    assert.equal(devConnectPreviewEnabled({ NODE_ENV: "development", PITCHKIT_DEV_CONNECT_PREVIEW: "1" }), true);
    assert.equal(devConnectPreviewEnabled({ NODE_ENV: "production", PITCHKIT_DEV_CONNECT_PREVIEW: "1" }), false);
    assert.equal(devConnectPreviewEnabled({ NODE_ENV: "development" }), false);
  });
});

describe("legal pages (Meta App Review 5.1-5.3, 5.5, 5.10)", () => {
  it("/privacy shows the v2 disclosure and never says brands can't see Insights", () => {
    const page = read("app/privacy/page.tsx");
    assert.match(page, /\{DISCLOSURE_V2\}/);
    assert.doesNotMatch(page, /\{DISCLOSURE\}/);
    assert.doesNotMatch(page, /never Insights/);
    assert.match(page, /Your full Insights dashboard is private to you/);
    assert.match(page, /Resend: delivers the sign-in codes we email you/, "email processor named");
    for (const section of ["Who we are", "What we collect", "Why we use it", "Who sees it", "How long we keep it", "Deleting your data", "Security", "Changes"]) {
      assert.match(page, new RegExp(`title="${section}"`), section);
    }
  });

  it("removing the app on Instagram: pages say it stops access and takes the kit offline, never that it erases", () => {
    // The deauthorize route disconnects (persistOwnerDisconnect); only Delete account or a deletion request erases.
    assert.ok(existsSync(join(process.cwd(), "app/api/meta/deauthorize/route.ts")));
    assert.match(read("lib/meta-deauthorize.ts"), /persistOwnerDisconnect\(/);
    assert.doesNotMatch(read("lib/meta-deauthorize.ts"), /eraseCreatorData/);
    for (const f of ["app/privacy/page.tsx", "app/delete/page.tsx", "app/data-deletion/page.tsx"]) {
      const text = read(f).replace(/\s+/g, " ");
      assert.doesNotMatch(text, /Removing Pitchkit on Instagram does the same|also deletes your data|remove Pitchkit from your connected apps, and Meta tells us to delete/, f);
      assert.match(text, /kit offline/, f);
    }
  });

  it("/terms exists and is linked from the sign-in, landing and expired-link footers", () => {
    assert.ok(existsSync(join(process.cwd(), "app/terms/page.tsx")));
    const terms = read("app/terms/page.tsx").replace(/\s+/g, " ");
    assert.match(terms, /a product of WhatMatters LLC, a company in the United States/);
    assert.match(terms, /title="Governing law"/);
    assert.match(terms, /governed by the laws of the State of Texas, United States\. Disputes go to the courts located in Texas\./);
    assert.match(read("app/privacy/page.tsx").replace(/\s+/g, " "), /WhatMatters LLC decides how the data described here is used/);
    assert.match(read("components/sign-in-layout.tsx"), /href="\/terms"/);
    assert.match(read("components/pitch-link-expired.tsx"), /href="\/terms"/);
    assert.match(read("lib/copy.ts"), /\{ href: "\/terms", label: "Terms" \}/);
  });

  it("support and security address is support@pitchkit.app, from one constant", () => {
    assert.match(read("lib/copy.ts"), /export const SUPPORT_EMAIL = "support@pitchkit\.app";/);
    for (const f of ["app/privacy/page.tsx", "app/terms/page.tsx", "app/data-deletion/page.tsx", "components/support-footer.tsx"]) {
      assert.doesNotMatch(read(f), /@[a-z0-9-]+\.[a-z]{2,}/i, `${f} uses SUPPORT_EMAIL, not a literal address`);
    }
  });

  it("/delete and /data-deletion name the Account menu item and the full erase list", () => {
    assert.doesNotMatch(read("lib/copy.ts"), /Account settings from your avatar on Insights/);
    const dd = read("app/data-deletion/page.tsx");
    assert.match(dd, /sign-in email/);
    assert.match(dd, /pitch links and their opens/);
  });
});
