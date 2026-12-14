# #108 → top bar frame: what has no home in the new specs

Listed before anything was deleted (2026-12-14). None of these were decided by me: each is either kept reachable or parked, as noted.

| # | What (in #108 shell C) | Where it was | Status in the rebuild |
|---|---|---|---|
| 1 | Today's four numbers: "Reach, 30 days" / "Reach, last 7 days", "Posts this week", "New followers", "Typical reach", with their context lines | Today tab | **Parked.** The Kit page has the kit card's three stats; Insights has the range numbers. `todayNumbers()` and `NumbersRow` kept (tested), not mounted on Kit. |
| 2 | "See what drove it in Insights" link under Today's numbers | Today tab | **Parked** (copy `TODAY_SEE_INSIGHTS` kept). |
| 3 | First-sync progress bar "Reading your posts / Working… / Audience and reach come next." and the body "This page and your kit fill in by themselves. You can stay, or close it and come back." | Today tab, first sync | **Kept on the Kit page in first sync** (spec names chip Reading, skeleton stats and the meanwhile rows; the progress and body are not named, so they stay under the sentence). Product Designer to confirm. |
| 4 | Offline: muted numbers row and "Done with Pitchkit? You can delete your kit and every number we hold. — Delete my data" | Today tab, offline | **Notice kept above the sentence (spec).** The delete line is **parked** (the footer's "Delete your data" covers it); muted numbers not shown on Kit. |
| 5 | Rail meta suffixes "This is exactly what brands see." / "Your link works now; the numbers fill in by themselves." | Rail | **Parked** (copy kept). The Kit meta line is "Kit · Live · Refreshed …" + "Look: Paper"; the kit card caption is the new "This is the top of your kit, as a brand sees it." |
| 6 | Strip title "<Name>’s kit", live line with the address, Copy icon button, collapse | Phone strip | **Removed with the strip** (spec "What leaves"). Copy lives in the Kit link card; the address and chip too. |
| 7 | Kit menu sheet item bodies ("See it as a brand does", "Intro, look, rates and contact", "Email, Instagram, plan") and its "Edit kit" item | Phone kit menu | Bodies **parked** (copy kept). Edit kit is on the Kit page (not in the avatar menu, per spec). |
| 8 | Account's phone "Back to Today" button | Account, phones | **Removed** (no Today; the tab pill stays on Account). |
| 9 | Hide from kit / Restore (EyeOff on each post, the "Hidden from kit" restore list, the hide AlertDialog with Undo) | Edit kit (full kit in edit mode) | **Parked, reachable**: the full-kit edit mode is kept at `?view=edit&full=1`. The new Edit card has no posts control. Needs a home. |
| 10 | "Brands can’t reach you yet" contact Notice with **Use {sign-in email}** / **Use a different email** / **Add your email** | Edit kit, top of the kit | **Kept in edit mode** above the Edit card (spec doesn't name it; it was approved on main). Product Designer to confirm placement. |
| 11 | Per-section Edit buttons and "Only you see this" cards inside the kit layout | Edit kit (full kit) | **Parked** with #9 (`?view=edit&full=1`). The new Edit card's three rows replace the buttons. |
| 12 | Rates editor's own phone Theme / Preview bottom bar and the "Kit theme" sheet | Edit kit, phones | **Replaced** by the Look control in the Edit card and the pinned Done / Preview bar; theme sheet copy parked. |
| 13 | Edit rail captions "Your numbers and posts come from Instagram and can’t be edited here." / "Changes save as you go." | Edit rail | **Parked** (copy kept). The Profile dialog's identity row says "Your name, photo and numbers come from Instagram." |
| 14 | Insights "Recent proof" sort "Engagement" | Insights posts | **No home**: the briefing's posts sort by Reach, Saves or Shares. Kept in the parked ProofPosts component. |
| 15 | Audience country mix and the gender mix bars | Insights Audience card | **No home**: briefing has Top cities and Age and gender ("64% women" only). Country mix parked in `AudienceFit`. |
| 16 | Reach chart's "Typical reach" reference line | Insights chart | **No home** in the briefing's bars; WMDS Chart has no bars anyway (see gaps), so the line chart stays for now. |

## Decisions (Product Designer's design check, round 1) and what was done

| # | Decision | Done |
|---|---|---|
| 1, 2 | Leave out | `todayNumbers()`, `postBreakdown()` and the `TODAY_SEE_INSIGHTS` import removed; `NumbersRow` stays (Insights uses it). |
| 3 | Keep on Kit under the sentence | As built (`?grid=pulling`). |
| 4–8, 12, 13 | As built | Unchanged. |
| 9, 11 | Fourth Edit card row "Posts" ("Choose which posts show on your kit") → bar dialog with Hide (confirm), Undo, Restore | `components/kit/posts-dialog.tsx`. `?view=edit&full=1`, `OwnerPitchKit` and `KitEditSheet` deleted; the app renders no per-section Edit buttons. `KitProfileLayout` still accepts its `edit` / owner mode, which nothing passes now (removal with its tests is a follow-up). |
| 10 | Above the Edit card; "Add your email" / "Use a different email" open Edit profile focused on Contact email | Done (`focusContact`). |
| 14 | Drop the Engagement sort | Not in the briefing; `ProofPosts` (with it) is no longer mounted anywhere in the owner frame. |
| 15 | Countries into the All cities sheet as "Top countries"; gender bars dropped | Done. |
| 16 | Keep the typical reach line while the chart is a line | Kept. |
