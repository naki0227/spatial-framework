#!/usr/bin/env bash
# Android XRエミュレータで箱アプリを起動し、画面とログを集める。使い方: scripts/xr-emulator.sh <出力先>
set -euo pipefail
OUT=$1
mkdir -p "$OUT"
IMAGE="system-images;android-34;android-xr-v3-playstore;x86_64"
APP=io.github.naki0227.spatial.boxcarry
APK=examples/box-carry/android/build/outputs/apk/debug/box-carry-debug.apk
BIN="$ANDROID_HOME/cmdline-tools/latest/bin"
# 決めないと、avdmanagerとemulatorが別の場所を見る
export ANDROID_AVD_HOME="$HOME/.android/avd"
mkdir -p "$ANDROID_AVD_HOME"
export PATH="$BIN:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH"

df -h / | tail -1
ls -l /dev/kvm
# yesはパイプが閉じると失敗扱いになるので、その終了コードは見ない
(yes || true) | sdkmanager --install emulator platform-tools "$IMAGE" >"$OUT/sdk.txt" 2>&1 || { tail -30 "$OUT/sdk.txt"; exit 1; }
ldd "$ANDROID_HOME/emulator/qemu/linux-x86_64/qemu-system-x86_64" | grep "not found" || true
emulator -version | head -1 || true
emulator -accel-check || true
vulkaninfo --summary 2>&1 | grep -E "deviceName|driverName|apiVersion|ERROR" || true
DIR="$ANDROID_HOME/$(tr ';' '/' <<<"$IMAGE")"
ls "$DIR"
cat "$DIR/advancedFeatures.ini" 2>/dev/null | head -80 || true
echo no | avdmanager create avd --force -n xr -k "$IMAGE"
CONFIG="$ANDROID_AVD_HOME/xr.avd/config.ini"
# 既定はメモリ96MB・320×640・GPUなしで、XRには小さすぎる。後に書いた値が使われる
# 画面の大きさは仮の値（公式の構成はAndroid Studioの中にあり、コマンドでは選べない）
cat >>"$CONFIG" <<'INI'
hw.lcd.width=2560
hw.lcd.height=2558
hw.lcd.density=320
hw.ramSize=8192M
hw.cpu.ncore=4
hw.gpu.enabled=yes
vm.heapSize=512M
disk.dataPartition.size=6G
hw.initialOrientation=landscape
hw.keyboard=yes
INI

emulator -avd xr -no-window -no-audio -no-boot-anim -no-snapshot -no-metrics -verbose -gpu software >"$OUT/emulator.txt" 2>&1 &
EMULATOR=$!
finish() {
  echo "== emulator"; grep -v "^$" "$OUT/emulator.txt" | tail -60
  timeout 20 adb exec-out screencap -p >"$OUT/screen.png" 2>/dev/null || true
  timeout 30 adb logcat -d >"$OUT/logcat-full.log" 2>/dev/null || true
  echo "== app"; grep -iE "$APP|AndroidRuntime|quickjs|scenecore|impress|openxr" "$OUT/logcat-full.log" | tail -80 | tee "$OUT/app.txt"
  ls -l "$OUT"
  kill "$EMULATOR" 2>/dev/null || true
}
trap finish EXIT

# 起動が終わるまで待つ。進み具合も残し、止まった場所が分かるようにする
START=$SECONDS
until [ "$(timeout 10 adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ]; do
  kill -0 "$EMULATOR" || { echo "エミュレータが終了した"; exit 1; }
  [ $((SECONDS - START)) -lt "${BOOT_LIMIT:-900}" ] || { echo "${BOOT_LIMIT:-900}秒待っても起動しない"; exit 1; }
  echo "$((SECONDS - START))秒: $(timeout 10 adb devices | sed -n 2p) $(timeout 10 adb shell getprop init.svc.bootanim 2>/dev/null)"
  sleep 20
done
echo "起動まで$((SECONDS - START))秒"
adb shell getprop ro.build.fingerprint
adb shell pm list features | grep -i xr || true
adb install -r "$APK"
adb shell am start -W -n "$APP/.MainActivity"
sleep 30
adb shell pidof "$APP"
adb shell uiautomator dump /sdcard/ui.xml && adb exec-out cat /sdcard/ui.xml | tee "$OUT/ui.txt"
echo
grep -q 'text="idle"' "$OUT/ui.txt"
