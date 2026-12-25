#!/bin/bash
# 箱のアプリをvisionOSのシミュレーターで起動し、記録と画面を残す。
# 使い方: scripts/visionos-simulator.sh <出力先>
set -euo pipefail
out=$1
app=io.github.naki0227.spatial.boxcarry
mkdir -p "$out"

xcodebuild build -quiet -project examples/box-carry/visionos/BoxCarry.xcodeproj -scheme BoxCarry \
  -destination 'platform=visionOS Simulator,name=Apple Vision Pro' \
  -derivedDataPath "$out/build" CODE_SIGNING_ALLOWED=NO

device=$(xcrun simctl list devices available | sed -n 's/.*Apple Vision Pro (\([0-9A-F-]*\)).*/\1/p' | head -1)
xcrun simctl boot "$device" 2>/dev/null || true
xcrun simctl bootstatus "$device" -b
xcrun simctl install "$device" "$out/build/Build/Products/Release-xrsimulator/BoxCarry.app"
xcrun simctl launch --terminate-running-process --stdout="$out/app.log" --stderr="$out/app.err" "$device" $app

for _ in $(seq 60); do
  grep -q 'box-carry: state idle' "$out/app.log" && break
  sleep 1
done
sleep 5
xcrun simctl io "$device" screenshot "$out/screen.png" || true
if [ -n "${SHOW_SCREEN:-}" ]; then
  sips -Z 900 -s format jpeg "$out/screen.png" --out "$out/screen.jpg" >/dev/null
  echo "screen: $(base64 -i "$out/screen.jpg" | tr -d '\n')"
fi
cat "$out/app.log"
tail -20 "$out/app.err"
# 場面が開き、箱が置かれ、診断が1つも出ていないこと
grep -q 'box-carry: state idle' "$out/app.log"
! grep -q 'box-carry: \(diagnostic\|failed\)' "$out/app.log"
