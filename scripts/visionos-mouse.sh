#!/bin/bash
# visionOSシミュレーターで、窓のボタンを本当に押し、場面を閉じて開き直し、箱を本当につまんで運び、広げ、中断する。
# scripts/visionos-simulator.sh で2つのアプリを入れた後に使う。使い方: scripts/visionos-mouse.sh <出力先>
set -euo pipefail
out=$1 log=$1/mouse.log

# 記録には文字でないデータが混ざることがあり、grepは -a がないと中身を出さない
start() { # <bundle idの末尾> <出るべき文字> [起動の引数…]
  # 前の回が残っていると、同じ記録に書き続ける
  xcrun simctl terminate booted "io.github.naki0227.spatial.$1" 2>/dev/null || true
  sleep 2
  xcrun simctl launch --terminate-running-process --console-pty booted "io.github.naki0227.spatial.$1" \
    -raise 0.3 -ahead 0.6 "${@:3}" >"$log" 2>&1 &
  for _ in $(seq 120); do
    grep -aq "$2" "$log" && break
    sleep 1
  done
  sleep 60 # 窓と立体が出そろうまで
}

capture() {
  for _ in $(seq 12); do
    screencapture -x "$out/host.png" && return
    sleep 5 # 混んでいると失敗することがある
  done
  return 1
}

# シミュレーターの窓。Xcode 27では Device Hub が映す
open -a "${DEVELOPER_DIR%/Developer}/Applications/DeviceHub.app"

# --- 部屋のアプリ: ボタンを押すと、JSを通って家具が増え、元に戻る
start room "room-layout: state"
# 最後に届いた、家具の数と、押せないボタン
room() {
  local state glance
  state=$(grep -a "room-layout: state" "$log" | tail -1)
  glance=$(grep -a "room-layout: glance" "$log" | tail -1)
  echo "$(grep -o '"col":' <<<"$state" | wc -l | xargs) $(grep -oE '"id":"(undo|redo)","label":"[^"]*","disabled":true' <<<"$glance" | cut -d'"' -f4 | xargs)"
}
press() { # <シミュレーターの画面での位置> <押した後の room>
  capture
  xcrun simctl io booted screenshot "$out/device.png"
  click "$1" "$2"
}
click() { # 撮ってある画面をもとに押す
  swift scripts/simulator-mouse.swift press "$out/host.png" 125,48,35 "$out/device.png" "$1"
  for _ in $(seq 20); do
    [ "$(room)" = "$2" ] && break
    sleep 1
  done
  echo "room after $1: $(room)"
  [ "$(room)" = "$2" ]
}
[ "$(room)" = "4 undo redo" ]
# 窓は毎回同じ場所に出る。GitHubのMacでは日本語の文字認識が動かないので、測った位置を押す。
# 窓の大きさやボタンの並びを変えたら、測り直す
press 0.404,0.554 "5 redo" # ソファを足す（1段目の1番目）
press 0.532,0.591 "4 undo" # 元に戻す（2段目の3番目）

# ホームへ戻ると、立体だけが閉じて窓は残る。窓のボタンから、同じ配置で開き直せる。
# 最初の配置（4つ）と見分けられるよう、1つ足してから閉じる
click 0.404,0.554 "5 redo"
swift scripts/simulator-mouse.swift home
for _ in $(seq 30); do
  grep -a "room-layout: glance" "$log" | tail -1 | grep -q '"id":"open"' && break
  sleep 1
done
grep -a "room-layout: glance" "$log" | tail -1 | grep '"id":"open"'
xcrun simctl launch booted io.github.naki0227.spatial.room # 動いているアプリに戻る
sleep 20
click 0.404,0.5725 "5 undo redo" # 部屋を開く。家具が消えて位置を合わせられないので、前に撮った画面を使う
sleep 20
xcrun simctl io booted screenshot "$out/device.png"
sips -Z 900 -s format bmp "$out/device.png" --out "$out/device.bmp" >/dev/null
node scripts/has-color.mjs "$out/device.bmp" 125,48,35
if grep -a "room-layout: \(diagnostic\|failed\)" "$log"; then exit 1; fi
xcrun simctl terminate booted io.github.naki0227.spatial.room

# --- 箱のアプリ: つまんで、目標まで運ぶ
states() { grep -ao "box-carry: .*" "$log" | tr -d '\r' | sed 's/box-carry: state //' | xargs; }
box() { # <操作> [量…]。箱の色を探して操作する
  capture
  swift scripts/simulator-mouse.swift "$1" "$out/host.png" 150,88,37 "${@:2}"
}

# 机の面に沿う規則。先に上へ約15 cm引く。制約が効かなければ、箱は浮いて目標から外れる（実験10）
start boxcarry "box-carry: state idle" -rule table
box drag 0 -200
# 目標は右へ0.5 m。160ポイントで約0.125 m動く。シミュレーターの手は弧を描いて手前へ寄り、
# ずれは引く長さの2乗で増えるので、短く何度も引く（実験10）
for _ in $(seq 6); do
  box drag 160 0
  echo "states: $(states)"
  [[ $(states) == *placed ]] && break
done
# 途中に置いて掴み直し、最後に目標へ着くこと。取消（idleへ戻る）や診断が混ざれば失敗
[[ $(states) =~ ^idle\ (held\ dropped\ )+held\ placed$ ]]

# 両手で広げる。拡縮を許す規則でだけ、大きくなる
for rule in resize free; do
  start boxcarry "box-carry: state idle" -rule $rule
  before=$(box width)
  box stretch 60
  after=$(box width)
  echo "$rule: width $before -> $after, states: $(states)"
  [[ $(states) == "idle held dropped" ]]
  if [ $rule = resize ]; then ((after * 100 > before * 115)); else ((after * 100 < before * 108)); fi
done

# 掴んだままホームへ戻ると、中断になり、場面が閉じる
box leave 60 0
sleep 10
echo "states: $(states)"
[[ $(states) == "idle held dropped held idle closed" ]]
xcrun simctl terminate booted io.github.naki0227.spatial.boxcarry
