#!/bin/bash
set -uo pipefail
app=io.github.naki0227.tmp.grabs
open -a "${DEVELOPER_DIR%/Developer}/Applications/DeviceHub.app"; sleep 20
xcrun simctl privacy booted 2>&1 | grep -iE "world|sens" ; xcrun simctl spawn booted log stream --level info --predicate 'subsystem CONTAINS[c] "arkit" AND (eventMessage CONTAINS[c] "anchor" OR eventMessage CONTAINS[c] "support")' > "$RUNNER_TEMP/sys" 2>&1 & 
for s in probe; do
  log=$RUNNER_TEMP/log-$s-$RANDOM
  SIMCTL_CHILD_STEP=$s xcrun simctl launch --terminate-running-process --console-pty booted $app >"$log" 2>&1 & pid=$!
  for _ in $(seq 90); do grep -aq "place: done" "$log" && break; kill -0 $pid 2>/dev/null || break; sleep 1; done
  grep -a "place: " "$log" | tr -d '\r' | uniq; grep -aq "place: done" "$log" || { echo "!! $s did not finish"; grep -av "place: " "$log" | tail -8 | cut -c1-400; }
  xcrun simctl terminate booted $app; wait $pid 2>/dev/null; sleep 2
done
grep -aiE "anchor|support" "$RUNNER_TEMP/sys" | grep -viE "device.?anchor" | cut -c1-260 | sort -u -k5 | head -25
