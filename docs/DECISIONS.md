# Pitchkit decisions

Dated log of product decisions. The plan ([V1-PLAN-2026-12.md](./V1-PLAN-2026-12.md)) says what to build; this file says why. Newest entries at the bottom.

Status key: **Decided** = Randy agreed. **Recommended** = proposed, awaiting Randy's yes. **Default (Chief of Staff), Randy can override** = shown to Randy with "unless you say otherwise", no objection so far. **Open** = still to answer.

## 2026-12-10

| # | Decision | Status | Why |
|---|---|---|---|
| 1 | Pitchkit is a **live media kit** a brand reads at a glance: stats, audience (cities first), recent and featured work, past brand work, rates, contact. | Decided | Creators send stale PDFs and screenshots; brands want one current page. |
| 2 | The edge is three things: **stats history** past Instagram's ~90-day window (saved monthly from connect, for every creator, free or paid), **suggested rate ranges** per deliverable (usage rights and whitelisting as separate lines, valid-until date), and **per-brand pitch links**. | Decided | Linktree (Oct 2026), Beacons and Kitevo already do live connected kits, so connected stats are the price of entry, not a reason to pay. |
| 3 | First buyers: micro creators, 10K–100K followers, Instagram, US first. | Decided | They earn enough from deals to pay, brands are moving budget to them, and verified stats help most where fake followers cluster. |
| 4 | Long term, stored stats power brand segmentation **only as creator opt-in**. | Decided | Meta's Platform Terms forbid selling platform data. |
| 5 | **No payments, ever** (no escrow, invoices or deal money). Stripe only for Pitchkit's own subscription. | Decided (Stripe use proposed) | Keeps us out of money transmission and disputes; our subscription never touches brand money. |
| 6 | **No brand directory** for now. | Decided | Not needed to test whether creators pay; reopens only with opt-in segmentation. |
| 7 | Pitch link tracking: one link per pitch, labelled with the brand; an open counts after ~3 s visible in a real browser; link previews, email scanners and the creator's own views are filtered; the creator sees when and which sections; the brand sees a footer note that views are shared. A general bio link gets anonymous counts only. | Decided | Attribution without a brand account, and honest counts (previews and scanners would otherwise fake opens). |
| 8 | **Sign-in is the creator's email**, passwordless: a 6-digit code plus a sign-in link in the same email (Supabase Auth email OTP). | Decided (Randy: "Yes, do that") | Codes work across phone, desktop and in-app browsers, and email scanners can't use them up; Supabase does it natively. |
| 9 | Instagram, TikTok and YouTube are **connections added after sign-in**, not the login. | Decided (with 8) | One account can hold several platforms, and losing an Instagram token no longer locks the creator out. |
| 10 | **Connect Instagram** via Instagram API with Instagram Login (`instagram_business_basic`, `instagram_business_manage_insights`); OAuth `state` tied to the signed-in account; short-lived token swapped for the ~60-day token, stored encrypted, refreshed automatically. Professional accounts only; testers only until Meta approval. | Decided (with 8) | Same scopes we already use; `state` binding stops a connection landing on the wrong account; refresh keeps history polling alive. |
| 11 | TikTok uses the same connect pattern but gives third-party apps much less audience data, so a TikTok kit shows less. | Noted | Sets expectations before anyone scopes TikTok. |
| 12 | Collect the creator's email. | Decided (resolves plan open question 6) | Needed for sign-in, open alerts and billing. |
| 13 | Public kit layout: Product Designer's profile mockup (left column identity + rates card, right column opening on reach as one sentence), our own look on WMDS. Replaces the "Sheet" direction. | Decided | Randy liked the two-column Kitevo demo layout; the mockup keeps that shape without copying Kitevo. |
| 14 | **Featured work** (v1.1): Instagram posts plus pasted TikTok/YouTube links (oEmbed) and websites (Open Graph), labelled "From Instagram, verified" or "Added by creator", click-to-play, thumbnail refresh. | Decided | Brands want to see the work, not only numbers, and it serves UGC creators who need a portfolio more than stats. |
| 15 | Sign-in by email code: yes or no. | Decided: yes (Randy, 2026-12-10) | Answered by 8–10; social accounts are stats connections only. |
| 16 | **Kit free; suggested rates and pitch links paid.** History is still captured for every creator, free or paid. | Decided (Randy: "Kit free, rates and pitch links paid.") | The free kit brings creators in; people pay for the edges. |
| 16a | **Paid plan is $9/month, 0% on deals.** | Decided (Randy, 2026-12-10) | Just under Beacons ($10) and mediakit.bio ($15). |
| 16b | **The free kit shows 1 month of history; anything longer is paid.** History is still captured for everyone, so upgrading reveals all of it. | Decided (Randy, 2026-12-10) | Free creators see the feature working; paying unlocks the history that is already saved. |
| 17 | **WhatMatters owns the Meta app and Business Verification**; M0 uses WhatMatters's documents. | Decided (Randy, 2026-12-10) | An existing registered business; no new entity needed before review. |
| 18 | Run Product Designer's hand-made concierge test with 5 creators in parallel? | Open | Tests willingness to pay before Advanced Access. |
| 19 | The public kit is built **fully on WMDS** to match the admin: the app's pinned WMDS version and its own `components/pattern-tokens.ts`. Three launch themes on one layout, chosen per kit by the creator: **Paper** (warm paper, Geist Serif intro, dark rates card), **Studio** (deep ink, Geist intro, amber rates card; the dark option for now), **Report** (flat white, Geist Mono intro, square ruled cards, one red accent). No separate dark version per theme yet. To ship, Studio and Report become WMDS themes beside light, soft and dark, and WMDS Chip must wrap at phone width. | Decided (Randy approved) | One design system for owner and public pages; themes give creators a choice without forking the layout; the Chip fix stops a long result label pushing the past-brands row sideways on phones. |
| 20 | Stripe Checkout only for Pitchkit's own subscription (plan Q2). | Default (Chief of Staff), Randy can override | Never touches brand money, so it fits "no payments". |
| 21 | Rates shown as a range, CPM table built from Aspire and Lumanu data, USD first (plan Q3). | Default (Chief of Staff), Randy can override | Published 2026 data, no invented numbers; a range is honest about uncertainty; US buyers first. |
| 22 | Archived pitch links show "This link has expired" (410, noindex, untracked) with a button to the creator's public kit; kit offline → the usual 404 (plan Q5). | Randy, 2026-12-13 (was: plain kit, untracked) | A closed pitch stops working for the brand but still leads to the live kit; never shows the brand, offer or price. |
| 23 | Brand segmentation later, only as creator opt-in (plan Q7). | Default (Chief of Staff), Randy can override | Meta's terms forbid selling platform data (see 4). |
| 24 | A Pitchkit support address before launch; until then randy@whatmatters.so (plan Q9). | Default (Chief of Staff), Randy can override | A product address on the kit footer, without blocking the build. |

Research behind these: Researcher's *what creators want* (2026-12-10), X Scout's *X* and *asks* pulls (2026-12-10).
