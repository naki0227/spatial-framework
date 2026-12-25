#!/usr/bin/env bash
# Android XRエミュレータでサンプルのアプリを起動し、画面とログを集める。
# 使い方（例は .github/workflows/xr-emulator.yml）: scripts/xr-emulator.sh <出力先> <サンプル名> <パッケージの末尾> <ログの名前> <起動した印>
set -euo pipefail
OUT=$1
NAME=$2
TAG=$4
READY=$5
mkdir -p "$OUT"
IMAGE="system-images;android-34;android-xr-v3-playstore;x86_64"
APP=io.github.naki0227.spatial.$3
APK="examples/$NAME/android/build/outputs/apk/debug/$NAME-debug.apk"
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

emulator -avd xr -no-window -no-audio -no-boot-anim -no-snapshot -no-metrics -verbose -gpu software -grpc 8554 >"$OUT/emulator.txt" 2>&1 &
EMULATOR=$!
finish() {
  echo "== emulator"; grep -v "^$" "$OUT/emulator.txt" | grep -E 'INFO|WARNING|ERROR|FATAL' | tail -25
  timeout 30 adb logcat -d >"$OUT/logcat-full.log" 2>/dev/null || true
  echo "== app"; grep -E " $(adb shell pidof "$APP" 2>/dev/null || echo none) |AndroidRuntime.*(FATAL|Exception)" "$OUT/logcat-full.log" | grep -v "non-JNI local reference" | cut -c1-240 | tail -90 | tee "$OUT/app.txt"
  ls -l "$OUT"
  kill "$EMULATOR" 2>/dev/null || true
  # 画面は小さくしてログに残す。取り出し方: 印の間をbase64で戻す
  for image in "$OUT"/*.png; do
    identify "$image" || continue
    convert "$image" -resize 1000x1000 -quality 75 "$OUT/small.jpg"
    echo "SCREEN-BEGIN $image"; base64 -w 4000 "$OUT/small.jpg"; echo "SCREEN-END"
  done
}
trap finish EXIT

# 固まったアプリにデバッガーをつなぎ、各スレッドが止まっている場所を出す
stacks() {
  adb forward tcp:8700 "jdwp:$(adb shell pidof "$APP" | tr -d '\r')"
  (sleep 3; echo suspend; sleep 3; echo "where all"; sleep 8; echo resume; echo quit) |
    timeout 60 jdb -attach localhost:8700 >"$OUT/stacks.txt" 2>&1 || true
  adb forward --remove tcp:8700 || true
  awk '/^ *(main\[1\] )?[^ \[].*:$/{p = /main:|DefaultDispatcher/} p' "$OUT/stacks.txt" | cut -c1-150 | head -160
  echo "（全部で$(wc -l <"$OUT/stacks.txt")行）"
  head -5 "$OUT/stacks.txt"
}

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
# 比べるために、起動前の画面も撮る
sleep 15
adb exec-out screencap -p >"$OUT/1-before.png"
adb install -r "$APK"
# 部屋アプリだけが、床を探す許可を求める
adb shell pm grant "$APP" android.permission.SCENE_UNDERSTANDING_COARSE 2>&1 | head -2 || true
ready() {
  for _ in $(seq 30); do
    adb logcat -d -s "$TAG":V | grep -q "$READY" && return
    sleep 2
  done
  return 1
}
# 遅さで結果が変わるので3回起動し、それぞれ2回撮る
for run in 1 2 3; do
  adb shell am force-stop "$APP"
  adb logcat -c
  adb shell am start -W -n "$APP/.MainActivity"
  if ! ready; then
    # 起動直後のOSは、後からホームを前に出すことがある。前へ戻せば開けるはず
    echo "$run回目: 60秒で開かない。前へ戻す"
    adb logcat -d -b events | grep -E "wm_(on_|set_)?(paused|resumed|stop|restart)" | tail -12 | cut -c1-200 || true
    adb shell am start -W -n "$APP/.MainActivity"
    ready || true
  fi
  for shot in 1 2; do
    sleep 25
    # adbのscreencapには立体が写らず真っ黒になるので、エミュレータ側から撮る
    adb emu screenrecord screenshot "$PWD/$OUT/run$run-$shot.png" || true
  done
  adb shell pidof "$APP"
  adb logcat -d -s "$TAG":V | cut -c1-600 | tee "$OUT/state.txt"
  grep -q "$READY" "$OUT/state.txt" || echo "$run回目: 開かなかった（調査用に続ける）"
  # 空間の状態と、画面が作り直された理由
  adb logcat -d -b all | grep -E "spatial callback|SpatialStateAvail|Creating Subspace|elaunch|onfig changes" | grep -E "$APP|Subspace" | cut -c1-700 || true
done
if [ "$TAG" = RoomLayout ]; then
  # 調査用: 起動の途中でホームへ移り、戻す。60秒で開かなければ固まったとみなす
  FROZEN=0
  for n in $(seq 16); do
    adb shell am force-stop "$APP"
    adb logcat -c
    adb shell am start -n "$APP/.MainActivity" >/dev/null
    WAIT=$(awk -v n="$n" 'BEGIN { print 1 + (n % 8) * 0.5 }')
    sleep "$WAIT"
    adb shell input keyevent HOME
    sleep 2
    adb shell am start -n "$APP/.MainActivity" >/dev/null 2>&1
    if ready; then
      echo "試行$n: $WAIT秒でホームへ → 開いた"
    else
      echo "試行$n: $WAIT秒でホームへ → 開かない"
      adb logcat -d -s "$TAG":V | cut -c1-260 | tail -25
      adb shell dumpsys window | grep -E "mCurrentFocus|mFocusedApp" | head -4 || true
      adb shell dumpsys activity activities | grep -E "topResumedActivity|ResumedActivity:" | head -4 || true
      stacks
      FROZEN=$((FROZEN + 1))
      [ "$FROZEN" -lt 3 ] || break
    fi
  done
  echo "開かなかった回数: $FROZEN"
  exit 0
fi
# 「視野に入った」の通知は変化した時だけなので、見えていても来ないことがある。掴めたかで判定する
scripts/xr-input.sh "$OUT" "$TAG"
