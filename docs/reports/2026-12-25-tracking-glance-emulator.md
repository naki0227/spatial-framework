# 作業報告: 外部計測・2Dグラス・エミュレータ

作成日時: 2026年12月25日 09時46分42秒 JST

## 目的
Viconと2Dグラスに対応し、AndroidアプリをAndroid XRエミュレータで動かす。

## 変更
- `packages/tracking`・`adapters/vicon`: 計測機の位置を読む口と橋渡し。
- `packages/glance`・`adapters/glance-web`: 短い表示・読み上げ・ボタンの口。
- `examples/box-guide`: 2つを組み合わせ、グラスで箱へ案内する。
- `scripts/xr-emulator.sh` とワークフロー: エミュレータでの起動。
- SceneCoreの箱が黒くなる問題、画面の作り直し、物を置く場所を修正。

理由と不採用案は [ADR 0009](../adr/0009-tracking-and-glance.md)、エミュレータの経過は [実験05](../experiments/05-xr-emulator.md)。

## 未確認
- 計測機・グラス・Android XRの実物。Viconは合成データだけ。
- エミュレータでの掴む操作。

## 次に読むもの
`docs/todo.md`、`docs/experiments/05-xr-emulator.md`。
