#!/bin/bash
# 組み立て済みの「ほこりとり60」を、起動済みのAndroidエミュレータで、自動で最後まで遊ばせる。記録と画面を残す。
# 使い方: scripts/android-emulator.sh <出力先>
set -euo pipefail
out=$1 app=io.github.naki0227.spatial.dust log=$1/dust.log
mkdir -p "$out"

record() { adb logcat -d -s DustGame:V AndroidRuntime:E >"$log"; }
wait_for() { # <出るべき文字> <秒>
  for _ in $(seq $(($2 / 2))); do
    record
    grep -aq "$1" "$log" && return
    sleep 2
  done
  echo "timeout: $1"
}
shot() { adb exec-out screencap -p >"$out/$1.png"; }

adb install -r examples/dust-game/android/build/outputs/apk/debug/dust-game-debug.apk
adb logcat -c
# TMP: 明るさの原因を調べる
for v in "" "--es shadows off" "--ef exposure 2.0" "--es shadows off --ef exposure 1.5"; do
  adb logcat -c; adb shell am force-stop "$app"; adb shell am start -W -n "$app/.MainActivity" $v >/dev/null
  wait_for "state ready" 60; sleep 8; shot probe
  echo "PROBE [$v]"
  for at in "wall 50 12" "shelf 42 32" "floor 8 72" "rug 30 60" "under 50 42"; do set -- $at
    convert "$out/probe.png" -gravity NorthWest -crop "3%x1%+$((1080 * $2 / 100))+$((2400 * $3 / 100))" +repage -resize 1x1! -format "$1 %[fx:int(255*r)],%[fx:int(255*g)],%[fx:int(255*b)]\n" info:
  done
done
adb shell am force-stop "$app"; adb logcat -c
adb shell am start -W -n "$app/.MainActivity" --ez demo true
wait_for "state playing" 120
sleep 12
shot playing
wait_for "state over" 240
sleep 2
shot over
record
grep -a "DustGame\|AndroidRuntime" "$log" | cut -c1-300
if grep -aqE "AndroidRuntime|failed" "$log"; then exit 1; fi
# 最後まで進み、押した所が本当に当たって、点が入っていること
grep -aqE "state over score [1-9]" "$log"
convert "$out/playing.png" -resize 900x900 -type TrueColor "BMP3:$out/playing.bmp"
# r=じゅうたん f=床 p=ほこり h=はねるほこり e=目 b=棚 w=白 v=壁
node scripts/screen-map.mjs "$out/playing.bmp" r=201,214,220 f=230,216,195 p=205,192,214 h=222,200,155 \
  e=74,68,88 b=180,163,138 w=255,255,255 v=200,192,200
# じゅうたんと床の色と、ほこりの目の色（ios-simulator.shと同じ）
for color in 201,214,220 230,216,195; do node scripts/has-color.mjs "$out/playing.bmp" "$color"; done
node scripts/has-color.mjs "$out/playing.bmp" 74,68,88 0.0003
