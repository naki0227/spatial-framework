#!/usr/bin/env bash
# エミュレータの中で、パネルのボタンを押し、物を掴めるか試す。xr-emulator.shから呼ぶ。
# 使い方: scripts/xr-input.sh <出力先> <ログの名前>
# 手の動かし方は公式の資料にないので、結果は集めるだけで合否には使わない。
set -uo pipefail
OUT=$1
TAG=$2
shot() { adb emu screenrecord screenshot "$PWD/$OUT/$1.png" || true; }
log() { adb logcat -d -s "$TAG":V | tail -n "${1:-4}" | cut -c1-600; }

echo "== エミュレータが受け付ける命令"
adb emu help 2>&1 | head -60
for name in event xr sensor physics; do echo "-- $name"; adb emu help "$name" 2>&1 | head -30; done
adb emu sensor status 2>&1 | head -40

echo "== パネルのボタン"
adb shell dumpsys display | grep -E "mDisplayId|mBaseDisplayInfo" | cut -c1-200 | head -10
adb shell uiautomator dump /sdcard/ui.xml 2>&1 | tail -1
adb exec-out cat /sdcard/ui.xml | tr '>' '\n' | grep -E 'class="android.widget.(Button|TextView)"' |
  sed -E 's/.* text="([^"]*)".* enabled="([^"]*)".* bounds="([^"]*)".*/\1 \2 \3/' | tee "$OUT/buttons.txt" | head -30
tap() {
  local x1 y1 x2 y2
  read -r x1 y1 x2 y2 < <(grep "^$1 " "$OUT/buttons.txt" | head -1 | sed -E 's/.*\[([0-9]+),([0-9]+)\]\[([0-9]+),([0-9]+)\].*/\1 \2 \3 \4/') || { echo "$1: ない"; return; }
  echo "押す: $1 $(((x1 + x2) / 2)) $(((y1 + y2) / 2))"
  adb shell input tap $(((x1 + x2) / 2)) $(((y1 + y2) / 2))
  sleep 8
  log 2
}
if [ -s "$OUT/buttons.txt" ]; then
  tap 棚を足す
  tap 回す
  shot input-1-buttons
fi

echo "== マウスで掴む"
# 物が見えている辺りを押したまま動かす。座標は撮った画面のもの
before=$(log 1)
adb emu event mouse 1280 1400 0 0
sleep 2
adb emu event mouse 1280 1400 0 1
sleep 2
shot input-2-pressed
for x in 1320 1360 1400 1440 1480; do adb emu event mouse "$x" 1400 0 1; sleep 1; done
shot input-3-moved
adb emu event mouse 1480 1400 0 0
sleep 5
shot input-4-released
[ "$before" = "$(log 1)" ] && echo "アプリの状態は変わらなかった" || log 6
