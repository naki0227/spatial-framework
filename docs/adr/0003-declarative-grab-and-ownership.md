# 0003 掴みは事前宣言とし、所有権をアダプターへ移す

- 状態: **Proposed（本人確認待ち）**
- 日付: 2026-12-24

## 背景
`ManipulationComponent`（visionOS）と`MovableComponent`のSystem方式（SceneCore）は、OS側が物体を直接動かす。OpenXRとWebXRでは、アプリが判定も移動も行う。4環境の対応表は[09 §3](../research/09-cross-review-reasoning.md)。

## 選択肢
| 案 | 判断 |
|---|---|
| 手の関節をCoreに渡し、共通ロジックで掴みを判定する | 外す。visionOSの固有操作を失い、許可とImmersive Spaceが必須になる |
| `grab.started` を受けてアプリが `attach` を返す | 外す。OSは応答を待たない |
| **`grabbable` を事前に宣言し、掴んでいる間はアダプターが所有する** | **推奨** |

## 決定（案）
- イベントは `began → updated* → finished`。任意で `releasing` を挟む。
- 掴み中のアプリからの書込みには診断を返す。
- 終了理由が分からなければ `unknown`。推測で `released` にしない。
- 制約とOSの操作感が両立しないときは `prefer` で選ばせ、外したものを `dropped` で返す。
- OSの既定値が契約と違えば、アダプターが必ず上書きする（`releaseBehavior`、`scaleInZ`）。

## 影響
共通に保証できるのは「移動の宣言・開始・終了・最終位置」まで。回転・制約・両手はCapability付きになる。これが狭すぎると感じるなら、構想の範囲を見直すべき箇所である。

## 未確認
visionOSで追跡を失ったときの `wasCancelled`、SceneCoreが必ずENDを出すか、VolumeでのManipulationの許可要否。
