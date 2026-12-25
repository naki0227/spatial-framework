#!/usr/bin/env bash
# 通常のAndroidエミュレータで、JSを動かす部品を比べる。使い方: scripts/js-hosts.sh <APIレベル>
set -euo pipefail
API=$1
IMAGE="system-images;android-$API;google_apis;x86_64"
APP=compare.hosts
export ANDROID_AVD_HOME="$HOME/.android/avd"
mkdir -p "$ANDROID_AVD_HOME"
export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH"
(yes || true) | sdkmanager --install emulator platform-tools "$IMAGE" >sdk.txt 2>&1 || { tail -30 sdk.txt; exit 1; }
echo no | avdmanager create avd --force -n hosts -k "$IMAGE" -d pixel_6
emulator -avd hosts -no-window -no-audio -no-boot-anim -no-snapshot -no-metrics -gpu swiftshader_indirect >emulator.txt 2>&1 &
EMULATOR=$!
trap 'tail -5 emulator.txt; kill "$EMULATOR" 2>/dev/null || true' EXIT
START=$SECONDS
until [ "$(timeout 10 adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ]; do
  kill -0 "$EMULATOR" || exit 1
  [ $((SECONDS - START)) -lt 600 ] || { echo "600秒待っても起動しない"; exit 1; }
  sleep 5
done
echo "起動まで$((SECONDS - START))秒"
sleep 30
adb install -r comparisons/js-hosts/build/outputs/apk/debug/js-hosts-debug.apk
# ばらつきを見るため3回測る
for run in 1 2 3; do
  echo "== $run 回目"
  adb logcat -c
  adb shell am force-stop "$APP"
  adb shell am start -W -n "$APP/.MainActivity" >/dev/null
  for _ in $(seq 60); do
    adb logcat -d -s JsHosts:V | grep -q "終わり" && break
    sleep 2
  done
  adb logcat -d -s JsHosts:V AndroidRuntime:E | grep -v "^-" | cut -c1-300
done
adb logcat -d -s JsHosts:V | grep -q "終わり"
