#!/bin/bash
# 組み立て済みのサンプルを、起動済みのvisionOSシミュレーターで動かし、記録と画面を残す。
# 使い方: scripts/visionos-simulator.sh <出力先> <scheme> <bundle idの末尾> <ログの頭> <出るべき文字> <画面に映るべき色 r,g,b>
set -euo pipefail
out=$1 scheme=$2 app=io.github.naki0227.spatial.$3 tag=$4 ready=$5 color=$6
mkdir -p "$out"

xcrun simctl install booted "$out/build/Build/Products/Release-xrsimulator/$scheme.app"
# 手元の高さの物は、そのままでは画面に写らない。場面を上と奥へずらす
# ファイルへ直接出すと、printが溜め込まれて届かない
xcrun simctl launch --terminate-running-process --console-pty booted "$app" \
  -raise 0.3 -ahead 0.6 >"$out/$tag.log" 2>&1 &

for _ in $(seq 60); do
  grep -aq "$tag: $ready" "$out/$tag.log" && break
  sleep 1
done
sleep 20 # 立体は、窓より遅れて出る
xcrun simctl io booted screenshot "$out/$tag.png"
sips -Z 900 -s format bmp "$out/$tag.png" --out "$out/$tag.bmp" >/dev/null
xcrun simctl terminate booted "$app" || true
grep -a "$tag: " "$out/$tag.log" | cut -c1-300 || tail -20 "$out/$tag.log" | cut -c1-300
# 場面が開き、診断が1つも出ず、立体が本当に映っていること
grep -aq "$tag: $ready" "$out/$tag.log"
if grep -aq "$tag: \(diagnostic\|failed\)" "$out/$tag.log"; then exit 1; fi
node scripts/has-color.mjs "$out/$tag.bmp" "$color"
