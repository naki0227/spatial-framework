#!/usr/bin/env bash
# エミュレータの中で、パネルのボタンを押し、物を掴めるか試す。xr-emulator.shから呼ぶ。
# 使い方: scripts/xr-input.sh <出力先> <ログの名前>
# 手の動かし方は、エミュレータに付いてくる定義ファイルで調べた。
set -euo pipefail
OUT=$1
TAG=$2
shot() { adb emu screenrecord screenshot "$PWD/$OUT/$1.png" || true; }
log() { adb logcat -d -s "$TAG":V | tail -n "${1:-4}" | cut -c1-600; }

adb shell dumpsys webviewupdate | grep -i "current webview" || true

echo "== パネルのボタン"
adb shell uiautomator dump /sdcard/ui.xml 2>&1 | tail -1
adb exec-out cat /sdcard/ui.xml | tr '>' '\n' | grep -E 'class="android.widget.(Button|TextView)"' |
  sed -E 's/.* text="([^"]*)".* enabled="([^"]*)".* bounds="([^"]*)".*/\1 \2 \3/' | tee "$OUT/buttons.txt" || true
tap() {
  local x1 y1 x2 y2
  read -r x1 y1 x2 y2 < <(grep "^$1 " "$OUT/buttons.txt" | head -1 | sed -E 's/.*\[([0-9]+),([0-9]+)\]\[([0-9]+),([0-9]+)\].*/\1 \2 \3 \4/') || { echo "$1: ない"; return; }
  echo "押す: $1 $(((x1 + x2) / 2)) $(((y1 + y2) / 2))"
  adb shell input tap $(((x1 + x2) / 2)) $(((y1 + y2) / 2))
  sleep 8
  log 2
}
if grep -q "^棚を足す " "$OUT/buttons.txt"; then
  tap 棚を足す
  tap 回す
  shot input-1-buttons
fi

# 座標は、撮った画面で物が見えた場所
case "$TAG" in
  BoxCarry) FROM="1055 1421" TO="1505 1395" WANT="state: placed" ;;
  RoomLayout) FROM="1587 1408" TO="1500 1440" WANT='"lamp","col":15' ;;
esac
python3 -m venv "$OUT/venv" && "$OUT/venv/bin/pip" install -q grpcio-tools==1.86.1
# shellcheck disable=SC2086 # 2つの数に分けて渡す
hand() { timeout 120 "$OUT/venv/bin/python" "$(dirname "$0")/xr-hand.py" $FROM $TO "$@"; }
said() {
  for _ in $(seq "$2"); do
    adb logcat -d -s "$TAG":V | grep -q "$1" && return
    sleep 1
  done
  return 1
}

if [ "$TAG" = BoxCarry ]; then
  START="am start -W -n io.github.naki0227.spatial.boxcarry/.MainActivity"
  echo "== 開く前にホームへ"
  adb shell am force-stop io.github.naki0227.spatial.boxcarry
  adb logcat -c
  adb shell "am start -n io.github.naki0227.spatial.boxcarry/.MainActivity"
  for _ in $(seq 100); do
    adb logcat -d -b events | grep -q "wm_on_resume_called.*boxcarry" && break
    sleep 0.2
  done
  adb shell input keyevent HOME
  sleep 30
  # 速い時は、ホームへ行く前に開く。その場合は、待つ動きの確認にはならない
  if said "state: idle" 1; then echo "先に開いた"; else echo "裏では開かずに待った"; fi
  adb shell "$START" | grep LaunchState
  said "state: idle" 60
  log 12
  adb logcat -d -b events | grep -E "wm_on_.*boxcarry" | tail -12 | cut -c1-200 || true
  sleep 15

  echo "== 掴んだままホームへ"
  adb logcat -c
  hand 25 &
  said "state: held" 40
  adb shell input keyevent HOME
  said "state: idle" 15
  shot interrupt-1-home
  wait $!
  adb shell "$START" | grep LaunchState
  sleep 15
  shot interrupt-2-back
  log 12
fi

echo "== 掴んで運ぶ"
adb logcat -c
hand
sleep 5
shot grab
log 12
adb logcat -d -s "$TAG":V | grep -q "$WANT"
echo "手で掴んで運べた"
