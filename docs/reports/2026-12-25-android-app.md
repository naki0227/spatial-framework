# 作業報告: 両手の拡縮とAndroidアプリ

作成日時: 2026年12月25日 07時58分32秒 JST

## 目的
Three-Liveとの役割分担（ADR 0008）の承認を受け、Android側に残っていた差を裏側で吸収し、起動できるアプリにする。

## 変更
- `adapters/scenecore`: 入力から位置と大きさを求める掴み方を追加（`HandGrab.kt`）。`scale: true` の時だけ自動で選ばれる。
- `adapters/web`: 片手が残っていれば掴みを続ける。両手が重なって始まると倍率が跳ぶ不具合を修正。
- `spec/cases/stretch.json`: 拡縮の計算をTypeScriptとKotlinで共有して検査。
- `examples/box-carry/android`: Webと同じ `box-carry.ts` を動かすアプリ。
- 比較の数字を訂正（減ったコードは134行でなく38行）。

## 設計の意図
- OS標準の移動は手を区別しないため、拡縮時は使わず入力から全部を求める。混ぜると位置を取り合う。
- アプリは `adapters/scenecore` のGradleビルドに含めた。版を1か所で管理し、CIのコマンドを増やさないため。
- JSの実行は1つずつ順に行い、JSの実行中に再びJSへ入らない。

## 確認
| 対象 | 結果 |
|---|---|
| `npm run check` | 成功（58件、対象外1件） |
| `npm run e2e` | 11件成功 |
| `./gradlew testDebugUnitTest lintRelease assembleRelease` | 成功（アダプター15件、アプリ1件） |

## 未確認
- 実機・エミュレータでの起動。この作業環境では仮想化が使えず、エミュレータを動かせない。
- Android用のQuickJS本体（テストではJVM用に差し替え）。
- 2つの手の入力が同じ物体に届くか、片手と両手の切り替わりが200 msに収まるか。

## 次に読むもの
`docs/todo.md`、`examples/box-carry/android/src/main/kotlin/`。
