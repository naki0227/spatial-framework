#!/bin/bash
set -uo pipefail
app=io.github.naki0227.tmp.grabs
open -a "${DEVELOPER_DIR%/Developer}/Applications/DeviceHub.app"; sleep 20
for s in look save look move look clear look; do
  log=$RUNNER_TEMP/log-$s-$RANDOM
  SIMCTL_CHILD_STEP=$s xcrun simctl launch --terminate-running-process --console-pty booted $app >"$log" 2>&1 & pid=$!
  for _ in $(seq 90); do grep -aq "place: done" "$log" && break; kill -0 $pid 2>/dev/null || break; sleep 1; done
  grep -a "place: " "$log" | tr -d '\r' | uniq; grep -aq "place: done" "$log" || { echo "!! $s did not finish"; grep -av "place: " "$log" | tail -8 | cut -c1-400; }
  xcrun simctl terminate booted $app; wait $pid 2>/dev/null; sleep 2
done
