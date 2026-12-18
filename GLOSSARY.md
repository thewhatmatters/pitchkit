# Pitchkit glossary

Desk research, interviews unrun. Locked with Design 2026-09-02. User Research owns the meanings; Design owns look. Tooltip = first sentence. Longer help can sit under the chart. Graph names below are **Backend-confirmed live** against Instagram Login Graph v25 (not Facebook Login). Empty dataset over zeros is correct.

**Live Graph stamp (Backend confirmed):**
- Media object `saved_count` / `shares_count` are **Facebook Login only** — Pitchkit uses Instagram Login; do not use those fields.
- Post kit: media insights `saved` / `shares` / `reach`.
- **Shares per 1,000 reached** (Insights, Posts that did the work, Shares sort): that post's own `shares` ÷ its own Insights `reach` × 1,000, rounded; "under 1" below 1; not shown when the post has no reach. Never an account average.
- Account chart: user insights `reach` `time_series` (includes stories + ads). Different from typical post `reach`.
- If we ever label account-level saves: user insights `saves`, not `saved`.
- `follower_demographics` breakdowns `country` / `city` / `age` / `gender` are live (v25/v26 Insights, Instagram Login). ≥100 followers or the metric is omitted — keep the owner Audience Card with State — insufficient audience data (`No audience data yet` / `Connect Instagram Insights demographics when available.`); don’t paint invented zeros or EXAMPLE %. Honest `0` only when Graph returned a zero count. Top 45 only. Graph returns integer counts in `total_value.breakdowns.results.value`, not percents. Our math: % of located sample = `value / sum(results)`. **Never** % of `followers_count` (sums can be less than followers because Meta only counts people with demo data). Empty dataset: keep the Card, hide the bars. Backend persists those counts as objects when Insights lands; no extra Graph columns.
- IG User `biography` and `website` are Public. Hide if empty. No IG User location field. No industry. Impressions stay off.
- Engagement rate unlocked 2026-09-18: `(likes + comments + saves + shares) ÷ reach`. Account = **sum÷sum** on posts with Insights `reach` > 0. Hide (or —) when reach is missing. Tooltip: **of reach**, likes + comments + saves + shares in the numerator. Insights shows that lock on the Engagement rate Stat info `Tooltip` (`Engagement rate = {ENGAGEMENT_FORMULA}`) — not a PageHeader headline. Do not fall back to ÷ followers (that was the 2026-09-02 lock; removed). Public kit and Insights use the same formula.

## v1 Stat row (ordered)

**Engagement rate** — Insights `reach` required. Spell the words; never “ER” in UI.
Share of reach who interact with a typical post (likes + comments + saves + shares). Brands use this first: is the audience real, or a quiet list? Account rate is sum of those interactions ÷ sum of reach on the six posts that have Insights `reach` > 0 — not an average of per-post rates, which overweight small posts. Unlocked 2026-09-18. Same formula on the public kit and Insights. A smaller account with a high Engagement rate often beats a big one that nobody talks to.
- Brand ~30s: hire or pass — is the audience real?
- Hide: when no post on the six has Insights `reach` > 0 (missing, null, or 0). Show — rather than 0. Public kit hides Engagement rate when Insights reach is unavailable. Do not fall back to ÷ followers. Do not invent zeros.
- Formula (locked 2026-09-18): `(likes + comments + saves + shares) ÷ reach`. Per-post when that media has Insights `reach` > 0. Account/typical = **sum(interactions) ÷ sum(reach)** on those posts. Tooltip: **of reach**, likes + comments + saves + shares in the numerator. Owner Insights / owner PitchKit place that copy on the Engagement rate Stat (`end` + WMDS `Tooltip` + `Info` IconButton). The 2026-09-02 lock was `(likes + comments) ÷ followers` — removed; do not teach it.
- Graph (v25, Instagram Login): computed. Likes/comments are media `like_count` / `comments_count`. Saves/shares are media insights `saved` / `shares` — not Facebook-only object fields `saved_count` / `shares_count`. Reach denominator is media insights `reach`.

**Typical reach** — Insights only; hide if missing.
Unique accounts that usually see a post. This is what a brand is buying — not the follower total, not one viral. Median of recent posts, not a best-ever spike. If the public grid shows ~20k and the kit says 60k, the deal dies. Never paint 0. Insights UI headline (hire number); also in the four-up. Do not lead with Engagement rate.
- Brand ~30s: how many unique accounts usually see a post (what they buy).
- Hide: until Insights. Never paint 0.
- Graph (live, Instagram Login): media insights `reach` (post kit). Typical = median of recent posts. Not account 30-day unique. Not `followers_count`. Different number from the account chart (user insights `reach` `time_series`).

**Followers** — always, context.
Accounts following this profile right now. Scale only. Not how many people saw the last post. Read next to typical reach: a big follow with tiny reach is a warning. Pattern — creator identity shows the same count as supporting context on the nameplate (`@handle · 10K followers`), not a second Stat there.
- Brand ~30s: scale context / sanity vs reach.
- Hide: never.
- Graph (v25, Instagram Login): user `followers_count` (store `followers`). Not who saw the last post.

**Saves** — Insights only; hide if missing.
People who bookmarked a typical post to come back. Intent, not applause. Stronger commercial signal than a like. Never paint 0.
- Brand ~30s: was the post worth keeping (intent > likes).
- Hide: until Insights. Never paint 0.
- Graph (live, Instagram Login): media insights `saved`. Typical/median. Not user insights `saves`. Not media object `saved_count` (Facebook Login only).

**30-day chart** — Insights only; trend object, not a fifth Stat.
Reach over the last 30 days so a brand (and the creator before they share) can see typical vs a spike. Never paint an empty chart as zeros. This is **not** the same number as typical post reach.
- Brand ~30s: typical vs a spike before they share.
- Hide: until Insights (graph-unavailable omits the optional chart region). Empty / thin / all-zero with Insights → keep the Reach Card and show **No reach data yet**. Empty > zeros. Partial holes in a plottable 30-day window use Chart.Cartesian `noData` hatch (`null` / omitted days; `0` is plotted). Keep the Show-code label; do not invent hatch UI.
- Graph (live, Instagram Login): user insights `reach` `time_series` (`GET /{ig-user-id}/insights?metric=reach&period=day&metric_type=time_series`) — account unique reach (includes stories + ads). **Different number** from typical post media insights `reach`.
- Persist for FE (kit payload, not a SQL table): `reach_series: { day: string /* YYYY-MM-DD UTC */, reach: number | null }[]`. Empty, all-zero, or too short with Insights → insufficient-reach empty band. No Insights → omit. `null` / omitted calendar days in a plottable window hatch; `0` plots. Live poll when a token is present; seed/example only for the tokenless demo session. Do not invent `weekly_counts` columns.

**Six posts** — ranked saves → reach → likes.
Recent work a brand can match to the public grid. Likes-first would look like a vanity kit. Insights UI label: **Recent proof** (`Tab.Group` display sort Reach / Engagement / Saves; kit math stays this rank).
- Brand ~30s: proof that matches the grid.
- Hide: never if we have media.
- Graph (v25, Instagram Login): rank insights `saved` → insights `reach` → field `like_count`. `like_count` is public (not insights); `saved`/`reach` need Insights.

Row length follows the data: Followers always; Engagement rate when reach exists (otherwise hide or —). 4 + chart with Insights. Don’t pad to five. Insights four-up is Followers / Engagement rate / Typical reach / Saves on the WMDS subgrid. Do not lead with Engagement rate. Spell **Engagement rate** on the public kit too — never “ER”.

## Later steal vs skip (UR + Randy, 2026-09-02)

**Steal**
- Followers (context) + Engagement rate (hire) as the lead pair. Numbers, not Later’s prose sentence. Engagement rate unlocked 2026-09-18: `(likes + comments + saves + shares) ÷ reach`. Tooltip: of reach, likes + comments + saves + shares. Hide when reach is missing.
- Country mix, age mix, gender mix: own objects, not Stats. Randy unlocked all three. Insights only. Hide until Insights. Later/IG: need ≥100 followers to see audience data; empty copy, not zeros. Country = top countries + %. Age/gender same Graph family (`follower_demographics`). City mix is the finer country job — not “countries only,” not “no geo in v1.”
- Six posts ranked saves → reach → likes. Surface typical reach, saves, and the 30-day chart (Later buries these; we don’t).
- Analytics only after Insights connect. 30-day chart, not Later’s 3-month overview.
- Chart is account unique reach (includes stories/ads) ≠ typical post reach.

**Skip**
- Rates / From $100 / Contact Me
- Stories as a kit section
- Profile views + bio-link clicks in the overview
- Average likes as a Stat
- Stats as a prose paragraph
- Look: gallery, custom colors. Kit theme: `paper` | `studio` | `report` (default `paper`), picked on the owner PitchKit tab; SQL `kit_profile.theme` or the KV Graph snapshot
- Impressions (deprecated)
- Industry unless sourced (Later form field, not Graph)
- Bio / creator location only if sourced from IG profile; hide if empty

## Later vs us (note, not a lock flip)

- Later public kit reporting period is last 90 days; we locked a **30-day** reach chart.
- Later Instagram kit Engagement rate is `(likes + comments + saves + shares) ÷ (reel reach + post reach)`. Ours is the same family as of 2026-09-18: `(likes + comments + saves + shares) ÷ reach`. Account rate is **sum÷sum** on the six (posts with reach > 0), not an average of per-post rates. Hide when reach is unavailable — no ÷ followers fallback (that was the 2026-09-02 lock; removed). Public kit and Insights use the same formula.
- Later labels “Average” but their docs say they use a median that removes outliers for post/story stats. Typical reach for us is already median.
- Later kit also lists profile views, avg impressions, stories, reels as separate sections. We skip those.
- If no posts in 90 days, Later pulls no data for that profile (omit, not zeros). Same honesty: empty > zeros.

## Own objects (not Stats)

Randy unlocked country, age, and gender mix 2026-09-02 (city mix is the finer country job). Insights only. `follower_demographics` is live (v25/v26, Instagram Login). ≥100 followers or the metric is omitted — keep the owner Audience Card with an insufficient-data empty well; don’t paint invented zeros or EXAMPLE %. Honest `0` only when Graph returned a zero count. Empty dataset: keep the Card, hide the bars. Top 45 only. Graph returns integer counts in `total_value.breakdowns.results.value`, not percents. Our math: % of located sample = `value / sum(results)`. **Never** % of `followers_count`. Tooltip = first sentence. Graph is names + counts, not lat/lng. Do not geocode. Do not paint a map. Later’s kit Top Countries bar is the visual cousin; do not add UI here.

**Country mix** — own object, not a Stat.
Are they in my market?
- Brand ~30s: are they in my market?
- Hide bars: until Insights connected, if <100 followers (metric omitted), or empty dataset. Don’t paint invented zeros or EXAMPLE %. Honest `0` only when Graph returned a zero count. Owner Insights keeps the Audience Card with **No audience data yet** — do not omit the Card.
- Paint: ranked % of located sample (bars or a short ranked list). **Not a map.**
- Graph: `follower_demographics` breakdown `country`. Top 45. Counts in `total_value.breakdowns.results.value`.

**City mix** — own object, not a Stat.
Which cities, same job finer. Audience city ≠ hometown. Do not label this as the creator’s hometown.
- Brand ~30s: which cities (same job, finer).
- Hide bars: until Insights, if omitted, or empty dataset. Don’t paint invented zeros or EXAMPLE %. Owner Insights keeps the Card.
- Paint: ranked % of located sample. **Not a map.**
- Graph: `follower_demographics` breakdown `city`. Same count path. Names + counts, not lat/lng. Do not geocode.

**Age mix** — own object, not a Stat.
Are they the buying age?
- Brand ~30s: are they the buying age?
- Hide bars: until Insights, if omitted, or empty dataset. Don’t paint invented zeros or EXAMPLE %. Owner Insights keeps the Card.
- Paint: API brackets as bars (% of located sample). Don’t invent bands.
- Graph: `follower_demographics` breakdown `age`. Same count path.

**Gender mix** — own object, not a Stat.
Does the split match the customer?
- Brand ~30s: does the split match the customer?
- Hide bars: until Insights, if omitted, or empty dataset. Don’t paint invented zeros or EXAMPLE %. Owner Insights keeps the Card.
- Paint: what Meta returns (% of located sample). Don’t add buckets.
- Graph: `follower_demographics` breakdown `gender`. Same count path.

**Bio** — IG User `biography` (Public). Hide if empty. Not a Stat. Not a typed Later blurb. **Not on the Pitchkit kit this cut** — the nameplate intro is Pitchkit-owned (below).

**Intro** — Pitchkit-owned kit sentence under the identity nameplate. Not Instagram `biography`. Soft 160 / hard 280. Owner empty = **Add an intro**. Public empty = omit the block. Persist `intro` on the KV Graph snapshot.

**Past brands** — Creator-entered proof list. Ordered `{ id, name, logo_key?, result_label? }` (max 8). `logo_key` is a curated WMDS pack slug or omit — unknown/missing uses a letter Avatar from `name`. No creator uploads or scraped favicons. `result_label` is an optional phrase (trim; max 24) — omit the Chip when empty. Owner add / edit / reorder + optional add/clear result. Public is display only; static row when it fits, marquee only on overflow. Public empty = omit. No year, summary, or Graph KPIs. Persist `past_brands` on the KV Graph snapshot. Existing `{ id, name }` rows migrate with `logo_key` / `result_label` undefined.

**Website** — IG User `website` (Public). Hide if empty. Not a Stat.

## Not v1 (do not paint on the Stat row)

**Shares** — people who sent the post onward. Same intent family as saves. Fifth Stat only if Insights return it and the row has room. Empty > zeros. Graph (live, Instagram Login): media insights `shares`. Not media object `shares_count` (Facebook Login only).

**Views** — times content played or displayed. Not unique people. Graph: `views`. `views` ≠ `reach`. Not a Stat; don’t use as typical reach.

**Impressions** — total times a post was shown, including repeat views. Not the same as reach. Duplicate in a 30s skim. Deprecated IG user insights v22+ (21 Apr 2025). Don’t paint. Graph returns empty, not 0. Empty > zeros.

**Interactions / engagements (count)** — sum of actions. Graph: media `total_interactions`. Duplicate of ER’s numerator. Not a Stat.

**Comments** — conversation on a post. Lives on the six posts, not a top-line Stat. Graph: `comments_count` / media comments.

**Likes** — low-intent applause. Last rank on posts, never a Stat. Graph: `like_count`.

**Conversion / likes-conversion** — campaign, pixel, or case study. Not native Insights. Later.

**Media count** — how many posts exist. Weak 30s signal. The six posts already show volume.

**New followers** — growth. Graph: user `follower_count` insight (needs 100+ followers) or media `follows`. Chart already covers momentum. Later.

**Profile visits** — do not add as a Stat. Graph: `profile_views` (confirm live; older docs still list it).

**Bio-link / outbound clicks** — do not add as a Stat. Graph: `website_clicks` if live. Website on the kit is IG User `website` (hide if empty), not a click Stat.

**Audience mix (followers vs non)** — owner Insights only (Who saw your content card and the shares line). Graph: account `reach`, `metric_type=total_value`, `breakdown=follow_type`, over the 28 days ending yesterday (stored as `reach_follow_type`): unique accounts reached that follow / don't follow. Print Instagram's two counts and say "last 28 days"; never multiply a share by another window's reach. Instagram sends it under 100 followers too (Randy: 5 / 3); under `PERCENT_MIN_BASE` (30) accounts no percent is shown, only the counts. The line and the card print one rounded percent. A split more than 3 days old is not shown.

**Shares (last post)** — media Insights `shares` of the newest post that has a number ("Your last post was shared 14 times."). A missing number is never 0; zero shares → no clause. Not reposts, not reach brought in by shares (Instagram doesn't give those).

**Insights** — Instagram account analytics the creator connected. Typical reach, saves, the chart, Engagement rate, and country / city / age / gender mix require this. Public-only kits show Followers; Engagement rate hides (or —) until Insights reach exists.

Country / city / age / gender mix are v1 objects (not Stats): % of located sample (`value / sum(results)`), never % of `followers_count`. Hide bars if omitted, <100 followers, or empty — keep the owner Audience Card with **No audience data yet**. Never EXAMPLE %. No IG User location field. No industry. Impressions stay off. `biography` / `website` are Public; hide if empty. Backend persists demo counts as objects when Insights lands; no extra Graph columns. Engagement rate is `(likes + comments + saves + shares) ÷ reach` (sum÷sum; hide when reach is missing).

## Reference: Graph reach time-series contract (from pr-2-docs, 2026-09-05)

> Historical reference merged from `pr-2-docs`. Product locks above (and PLAN.md) win: Engagement rate is ÷ reach, charts are WMDS `Chart` on visx (not Nivo), empty reach keeps the Card's insufficient well. Kept for the Graph endpoint, params, range and lag facts.

Instagram Login Insights for the **one** WMDS Chart (30-day account reach area). Stamp with Design. Interviews unrun.

**Endpoint:** `GET https://graph.instagram.com/v25.0/{ig-user-id}/insights` (or pinned `GRAPH_API_VERSION`).
Permissions: `instagram_business_basic` + `instagram_business_manage_insights`.

**Params:** `metric=reach` · `period=day` · `metric_type=time_series` · `since` / `until` = Unix seconds (inclusive).
- **Omit since/until → last 24h only** — Chart must set them for 30 days.
- Do **not** pass `breakdown` with `time_series` (dropped). `timeframe` is demographics-only — ignore for Chart.
- Example: `?metric=reach&period=day&metric_type=time_series&since={now-30d}&until={now}`

**Point shape (Graph):** `data[0].values[]` → `{ "value": 12, "end_time": "2018-01-11T08:00:00+0000" }`
- `value` = integer unique accounts that day (estimated)
- `end_time` = ISO 8601 with offset (Meta day boundary, often `…T08:00:00+0000`) — treat as **day key**, not creator TZ

**What reach is:** account-level unique accounts that saw any of posts / stories / reels / videos / live **including ads**. Not typical feed-post reach. Estimated.

**Range:** User metrics retained ~**90 days**. We **lock Chart to 30 days** via `since`/`until` (Graph has no `last_30_days` for reach). Never rely on the 24h default.

**Lag:** up to **48 hours**. Newest 1–2 day buckets may be missing or revise later.

**Empty / omit:** unavailable → empty `data` / empty `values`, **not zeros**. Hide Chart. Do not paint a flat zero series.

**Persist for FE:**
```ts
reach_series: Array<{ day: string; reach: number }> // day = YYYY-MM-DD from end_time UTC date
```
Omit field / empty array → hide Chart. One series only.

**Gaps vs typical-vs-spike job:** We **can** show a daily account reach line for ~30 days (spike = high point). We **cannot** from this series alone: organic vs ads / stories vs feed; which post caused the spike; Graph-supplied “typical” percentile; creator-local midnight; impressions / `views` as this Chart.

**Pending day:** a day inside Instagram's reporting delay (`INSTAGRAM_PENDING_DAYS`: today and the day that just closed, midnight Pacific) with no numbers yet. Shown as "Gathering data", never as missing. **Gap:** an older day Instagram sent no numbers for; hatched "No data" and counted as "N days missing".
