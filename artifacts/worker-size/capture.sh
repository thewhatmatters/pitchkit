#!/usr/bin/env bash
# Hit every route type on a running worker and save status, headers and body per request.
# Usage: artifacts/worker-size/capture.sh <base-url> <out-dir>
# Start from an empty local KV (rm -rf .wrangler/state) so before/after runs see the same state.
set -u
BASE=${1:-http://localhost:8799}
OUT=${2:?out dir}
mkdir -p "$OUT"
JAR="$OUT/.jar"
rm -f "$JAR"
SUMMARY="$OUT/summary.txt"
: >"$SUMMARY"

hit() { # name method path [curl args...]
  local name=$1 method=$2 p=$3
  shift 3
  local code
  code=$(curl -s -X "$method" -o "$OUT/$name.body" -D "$OUT/$name.headers" -w '%{http_code}' "$@" "$BASE$p")
  local loc
  loc=$(grep -i '^location:' "$OUT/$name.headers" | tr -d '\r' | sed 's/^[Ll]ocation: //')
  local ct
  ct=$(grep -i '^content-type:' "$OUT/$name.headers" | tr -d '\r' | sed 's/^[Cc]ontent-[Tt]ype: //')
  printf '%-28s %-4s %-48s %s %s %s bytes=%s\n' "$name" "$method" "$p" "$code" "${loc:--}" "${ct:--}" "$(wc -c <"$OUT/$name.body" | tr -d ' ')" >>"$SUMMARY"
}
ORIGIN=(-H "Origin: $BASE")
SESSION=(-b "$JAR")

# Signed out
hit landing-root GET /
hit landing-direct GET /landing
hit signin GET /signin
hit signin-code GET "/signin?preview=signin&step=code"
hit signin-error GET "/signin?error=oauth_cancelled"
hit root-forward GET "/?error=persist"
hit privacy GET /privacy
hit delete GET /delete
hit data-deletion GET /data-deletion
hit data-deletion-status GET /data-deletion/status
hit insights-anon GET /insights
hit settings-anon GET /settings
hit kit-demo GET /k/demo
hit kit-sample GET "/k/demo?sample=kit&theme=studio"
hit kit-pitch-sample GET "/k/demo?sample=pitch&theme=report"
hit og-demo GET /k/demo/og.png
hit kit-missing GET /k/no-such-handle-xyz
hit pitch-missing GET /k/demo/no-such-pitch
hit og-missing GET /k/no-such-handle-xyz/og.png
hit not-found GET /no/such/page
hit stale-cookie GET / -b "pitchkit_session=garbage"
hit session-clear GET /auth/session/clear -b "pitchkit_session=garbage"
hit email-form POST /auth/email "${ORIGIN[@]}" --data-urlencode "email=not-an-email"
hit email-verify-bad POST /auth/email/verify "${ORIGIN[@]}" --data-urlencode "code=000000"
hit api-hide-anon POST /api/media/hide "${ORIGIN[@]}" -H 'content-type: application/json' --data '{"mediaId":"x"}'
hit api-hide-xorigin POST /api/media/hide -H "Origin: https://evil.example" -H 'content-type: application/json' --data '{}'
hit api-pitches-anon GET /api/pitches
hit api-v-missing POST /api/v/nope "${ORIGIN[@]}"
hit meta-deletion POST /api/meta/data-deletion --data "signed_request=x.y"
hit cron GET "/__scheduled?cron=0+*+*+*+*"

# Sign in (stub Instagram: seeds the demo session)
hit connect POST /auth/instagram "${ORIGIN[@]}" -c "$JAR"
hit root-signed-in GET / "${SESSION[@]}"
hit signin-signed-in GET /signin "${SESSION[@]}"
hit insights GET /insights "${SESSION[@]}"
hit insights-pitchkit GET "/insights?view=pitchkit" "${SESSION[@]}"
hit insights-pitches GET "/insights?view=pitches" "${SESSION[@]}"
hit settings GET /settings "${SESSION[@]}"
hit kit-demo-owner GET /k/demo "${SESSION[@]}"
hit api-pitches GET /api/pitches "${SESSION[@]}"
hit api-pitch-create POST /api/pitches "${SESSION[@]}" "${ORIGIN[@]}" -H 'content-type: application/json' --data '{"brand_name":"Acme"}'
hit api-pitch-bad POST /api/pitches "${SESSION[@]}" "${ORIGIN[@]}" -H 'content-type: application/json' --data 'not json'
SLUG=$(sed -n 's/.*"slug":"\([^"]*\)".*/\1/p' "$OUT/api-pitch-create.body")
hit pitch-page GET "/k/demo/$SLUG"
hit pitch-preview GET "/k/demo/$SLUG?preview=1" "${SESSION[@]}"
hit pitch-beacon POST "/api/v/$SLUG" "${ORIGIN[@]}"
hit api-hide POST /api/media/hide "${SESSION[@]}" "${ORIGIN[@]}" -H 'content-type: application/json' --data '{"mediaId":"00000000-0000-4000-8000-000000000001"}'
hit api-restore POST /api/media/restore "${SESSION[@]}" "${ORIGIN[@]}" -H 'content-type: application/json' --data '{"mediaId":"00000000-0000-4000-8000-000000000001"}'
hit api-profile-bad POST /api/kit/profile "${SESSION[@]}" "${ORIGIN[@]}" -H 'content-type: application/json' --data '{"theme":"nope"}'
hit sign-out POST /auth/sign-out "${SESSION[@]}" "${ORIGIN[@]}" -c "$JAR"
hit insights-after-signout GET /insights "${SESSION[@]}"

cat "$SUMMARY"
