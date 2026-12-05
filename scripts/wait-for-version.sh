#!/bin/sh
# Polls <base-url>/version until it returns <sha>, logging every answer with a timestamp, its
# status and the SHA it reported. Exits 0 when the SHA matches, 1 after <timeout-seconds>.
# Used by the `docker` CI job (local container) and by `deploy` (staging), docs/lab-4/spec.md.
# The log of a deploy shows the old SHA, then the new one, and any non-2xx answer (AC10).
#
# Usage: scripts/wait-for-version.sh <base-url> <sha> [timeout-seconds] [interval-seconds]
set -u

base=${1:?base URL}
want=${2:?expected SHA}
timeout=${3:-600}
interval=${4:-5}

deadline=$(( $(date +%s) + timeout ))
polls=0
non2xx=0
while :; do
  polls=$((polls + 1))
  body=$(curl -s -m 10 -w '\n%{http_code}' "$base/version" 2>/dev/null)
  code=$(printf '%s\n' "$body" | tail -n 1)
  sha=$(printf '%s\n' "$body" | head -n 1 | sed -n 's/.*"sha":"\([^"]*\)".*/\1/p')
  case $code in 2??) ;; *) non2xx=$((non2xx + 1)) ;; esac
  echo "$(date -u +%H:%M:%S) $code ${sha:--}"
  if [ "$sha" = "$want" ]; then
    echo "OK: $base serves $want after $polls polls ($non2xx non-2xx)"
    exit 0
  fi
  if [ "$(date +%s)" -ge "$deadline" ]; then
    echo "FAIL: $base did not serve $want within ${timeout}s ($polls polls, $non2xx non-2xx)"
    exit 1
  fi
  sleep "$interval"
done
