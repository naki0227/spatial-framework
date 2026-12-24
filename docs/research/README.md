# 調査資料（Phase 0）

確認日は2026-12-24（UTC）。文書・ソース・配布物の調査で、**実機とSDKビルドの検証はしていない**。各文書の末尾に出典（URL・版・確認日・取得方法）と未確認事項がある。

| # | 主題 | 設計を最も左右した発見 |
|---|---|---|
| [01](01-web-platform.md) | WebXR / WebGPU | visionOSのSafariは `immersive-vr` のみ |
| [02](02-openxr-quest.md) | OpenXR / Quest | 有界と没入を切り替える標準拡張が批准された。Khronosは宣言的な描画を検討中 |
| [03](03-apple-visionos.md) | visionOS | 掴みはOSがtransformを直接書く。視線はアプリに渡らない |
| [04](04-android-xr-glasses.md) | Android XR / グラス | SceneCoreが安定版に。2D表示のグラスに3Dの世界モデルは使えない |
| [05](05-tracking-and-testing.md) | 外部計測・テスト | fakeの合格はOS挙動の証明にならない |
| [06](06-existing-frameworks.md) | 既存技術 | 単独の要素に新規性はない |
| [07](07-core-runtime-and-licensing.md) | 言語・実行方式・ライセンス | KMPとC#はvisionOSで脱落 |
| [08](08-cross-review-facts.md) | 相互レビュー: 事実 | three-liveを発見。独自性の主張を縮小 |
| [09](09-cross-review-reasoning.md) | 相互レビュー: 論理 | 2つの目標の衝突を特定。07の推奨を不採用に |

01〜07は別々の担当が並行して調べ、08と09は書いた本人ではない担当が検証した。調査・検証とも担当はAIで、人によるレビューはまだである。食い違いは各文書の冒頭に訂正として記した。
