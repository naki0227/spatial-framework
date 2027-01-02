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
adb shell am start -W -n "$app/.MainActivity" --ez demo true
# アプリは、ほこりが初めて近くに来た所で60秒止まる。遅いエミュレータでも同じ場面が写る
wait_for "near" 180
# 遅いエミュレータでは、最初の絵が出るのも遅い。床の色が出るまで撮り直す（出なければ下の検査で失敗する）。
# じゅうたんの色は、絵が出る前の背景の色と近く、目印にならない
for _ in $(seq 10); do
  shot playing
  convert "$out/playing.png" -resize 900x900 -type TrueColor "BMP3:$out/playing.bmp"
  node scripts/has-color.mjs "$out/playing.bmp" 230,216,195 && break
  sleep 3
done
wait_for "state over" 480
sleep 2
shot over
record
grep -a "DustGame\|AndroidRuntime" "$log" | cut -c1-300
if grep -aqE "AndroidRuntime|failed" "$log"; then exit 1; fi
# 最後まで進み、押した所が本当に当たって、点が入っていること
grep -aqE "state over score [1-9]" "$log"
# r=じゅうたん f=床 p=ほこり h=はねるほこり e=目 b=棚 w=白 v=壁
node scripts/screen-map.mjs "$out/playing.bmp" r=201,214,220 f=230,216,195 p=205,192,214 h=222,200,155 \
  e=74,68,88 b=180,163,138 w=255,255,255 v=200,192,200
# 明るさの記録。Webの同じ場所は、壁 198,192,198・棚 183,166,144・じゅうたん 205,219,225（<名前> <横%> <縦%>）
for at in "wall 15 18" "shelf 30 28" "rug 30 60"; do
  set -- $at
  convert "$out/playing.png" -gravity NorthWest -crop "3%x1%+$((1080 * $2 / 100))+$((2400 * $3 / 100))" +repage \
    -resize 1x1! -format "$1 %[fx:int(255*r)],%[fx:int(255*g)],%[fx:int(255*b)]\n" info:
done
# じゅうたんと床の色
for color in 201,214,220 230,216,195; do node scripts/has-color.mjs "$out/playing.bmp" "$color"; done
# ほこりの目の色。塗った色（74,68,88）でなく、Webの画面で測った色で探す。画面の下のボタンは除く
convert "$out/playing.png" -gravity South -chop 0x168 -resize 900x900 -type TrueColor "BMP3:$out/eyes.bmp"
echo "dark colors (pixels):"
convert "$out/eyes.bmp" -gravity South -crop 100%x50%+0+0 +repage +dither -posterize 16 -depth 8 -format %c histogram:info: |
  sed -nE 's/^ *([0-9]+): \(([0-9]+),([0-9]+),([0-9]+).*/\1 \2 \3 \4/p' | awk '$2<110 && $3<110 && $4<110' | sort -rn | sed 5q
node scripts/has-color.mjs "$out/eyes.bmp" 50,42,67 0.0003
