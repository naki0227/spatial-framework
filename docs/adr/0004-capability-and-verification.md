# 0004 Capabilityは実行時状態と検証段階を分ける

- 状態: **Accepted**（2026-12-26、本人が承認）。購読の口はCoreにあるが、変化を知らせるアダプターはまだない
- 日付: 2026-12-24

## 背景
能力の有無は、OS版・端末・場面・許可で変わる。Android XRではHome Spaceに戻るだけで3Dが使えなくなる（[04](../research/04-android-xr-glasses.md)）。OSの照会結果が誤っていた実例もある（[01](../research/01-web-platform.md)）。真偽値では表せない。

## 決定（案）
- 実行時状態は `available(制約) / needs-permission / unavailable(理由) / unsupported` とし、購読できる。段階を増やさず、理由コードを増やす。
- 静的な対応表はmanifestから生成する。検証段階は `documented / simulated / emulated / device-verified` の別軸とする。
- `device-verified` は、機種・OS版・日付の記録がなければCIで拒否する。
- 必須能力の欠落は開始前に失敗させる。警告だけ出して何も描かない、という挙動は採らない。
- OS名・機種名・interaction profile名で分岐しない。

## 不採用
WebSpatialの `supports()` と同じ真偽値・セッション中不変の方式。照会の形は参考になるが、許可の取消や場面の変化を表せない。
