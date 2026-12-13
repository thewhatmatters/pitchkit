#!/usr/bin/env bash
# Drive the verify-pitchkit Playwright harness against a local worker; ARIA snapshots + screenshots.
# Usage: artifacts/worker-size/flows.sh <base-url> <tag>   (evidence: .cursor/skills/verify-pitchkit/artifacts/worker-size-<tag>/)
set -eu
export PITCHKIT_BASE_URL=${1:-http://localhost:8799}
T=artifacts/worker-size-${2:?tag}
H="node .cursor/skills/verify-pitchkit/helpers/control-pitchkit.mjs"
$H cleanup >/dev/null
$H doctor
$H snapshot --aria --path $T/landing.aria.txt --fresh --goto /
$H snapshot --aria --path $T/signin.aria.txt --fresh --goto /signin
$H click --role button --name "Continue with Instagram" --goto /signin
$H doctor --require-session
$H goto /insights
$H snapshot --aria --path $T/insights.aria.txt
$H screenshot --path $T/insights.png --wait-selector '[aria-label="30-day account reach"]'
$H click --role radio --name "PitchKit" --goto /insights
$H snapshot --aria --path $T/pitchkit.aria.txt --goto "/insights?view=pitchkit"
$H snapshot --aria --path $T/settings.aria.txt --goto /settings
$H snapshot --aria --path $T/kit-demo.aria.txt --fresh --goto /k/demo
$H screenshot --path $T/kit-demo.png --fresh --goto /k/demo
$H snapshot --aria --path $T/kit-sample.aria.txt --fresh --goto "/k/demo?sample=kit"
$H snapshot --aria --path $T/not-found.aria.txt --fresh --goto /k/no-such-handle-xyz
$H cleanup --restore-hidden >/dev/null
