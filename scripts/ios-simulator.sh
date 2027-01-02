#!/bin/bash
# 組み立て済みの「ほこりとり60」を、起動済みのiPhoneシミュレーターで、自動で最後まで遊ばせる。記録と画面を残す。
# 使い方: scripts/ios-simulator.sh <出力先>
set -euo pipefail
out=$1 app=io.github.naki0227.spatial.dust log=$1/dust.log

wait_for() { # <出るべき文字> <秒>
  for _ in $(seq "$2"); do
    grep -aq "dust-game: $1" "$log" && return
    sleep 1
  done
  echo "timeout: $1"
}
shot() { xcrun simctl io booted screenshot "$out/$1.png"; }

xcrun simctl install booted "$out/build/Build/Products/Release-iphonesimulator/DustGame.app"
# ファイルへ直接出すと、printが溜め込まれて届かない
xcrun simctl launch --terminate-running-process --console-pty booted "$app" -demo YES >"$log" 2>&1 &
wait_for "state playing" 120
# 自動で遊ばせる側は、始めの8秒はほこりを取らずに待つ
sleep 5
shot playing
wait_for "state over" 240
sleep 2
shot over
xcrun simctl terminate booted "$app" || true
grep -a "dust-game: " "$log" | cut -c1-300 || tail -20 "$log" | cut -c1-300
if grep -aq "dust-game: failed" "$log"; then exit 1; fi
# 最後まで進み、押した所が本当に当たって、点が入っていること
grep -aqE "dust-game: state over score [1-9]" "$log"
sips -Z 900 -s format bmp "$out/playing.png" --out "$out/playing.bmp" >/dev/null
# r=じゅうたん f=床 p=ほこり h=はねるほこり e=目 b=棚 w=白 v=壁
node scripts/screen-map.mjs "$out/playing.bmp" r=201,214,220 f=230,216,195 p=205,192,214 h=222,200,155 \
  e=74,68,88 b=180,163,138 w=255,255,255 v=200,192,200
# じゅうたんと床の色。絵が出ていて、明るさがWeb版と大きく違わないこと
for color in 201,214,220 230,216,195; do node scripts/has-color.mjs "$out/playing.bmp" "$color"; done
# ほこりの目の色。点は位置だけで入るので、ほこりが本当に描かれていることは、ここで確かめる
node scripts/has-color.mjs "$out/playing.bmp" 74,68,88 0.0003
