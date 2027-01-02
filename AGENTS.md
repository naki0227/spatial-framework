# AGENTS.md

AIエージェントと開発者向けの作業規則。

## 現在の段階

主な開発は、three-liveへの貢献に移した（[ADR 0011](docs/adr/0011-shift-to-contribution.md)）。このリポジトリのCoreとアダプターには新しい機能を足さず、不具合と安全の直しだけを続ける。デモ、貢献の前の実験、Viconと2Dグラスの口は、ここで続ける。

Core・Web・SceneCore・visionOSの試作が動く。Android XRはエミュレータで掴む操作まで、visionOSもシミュレーターで箱を運ぶところまで確認した。実機では何も確かめていない。CIの変更と機能の変更はコミットを分ける。

## 最初に読むもの

1. `docs/todo.md` — 今の状態
2. `docs/design/architecture.md` — 設計案と判断待ちの項目
3. `docs/adr/` — 判断の理由
4. `docs/research/` — 根拠。各文書の冒頭にある訂正の注記を優先する

## 守ること

- **検証段階を偽らない。** `documented / simulated / emulated / device-verified` を使い分ける。機種・OS版・日付の記録がないものを「対応」と書かない。
- 外部の事実には出典・版・確認日を付ける。SDKの挙動は記憶で書かず、一次資料で確かめる。
- Coreは依存ゼロ。DOM、React Native、JSエンジン、描画APIを持ち込まない。
- OSの差を黙って隠さない。満たせなかった要求は診断として返す。
- 共通契約から漏れた差異は、回避コードで埋める前に記録する。

## 公開リポジトリとしての注意

- 秘密情報、個人情報、Private Vaultの内容を書かない。
- Apple・Meta・ViconなどのSDK、ヘッダ、サンプルの写しを入れない。

## 文書

- ADRは `docs/adr/NNNN-<名前>.md`。状態は `Proposed / Accepted / Superseded`。`Accepted` にできるのは本人だけ。ただし2026-12-26に、おすすめの案での承認をAIに任せた。その場合は状態に「本人の委任による」と書く。
- 作業報告は `docs/reports/`、残作業は `docs/todo.md`。別の管理台帳を増やさない。

## コマンド

| 目的 | コマンド |
|---|---|
| 準備 | `npm ci --ignore-scripts` |
| 整形・型・テスト・ビルド・Coreの大きさ | `npm run check` |
| 公開してはいけないもの・依存ライセンス・対応表の検査 | `npm run check:repo` |
| 対応表（`docs/support.md`）を `adapters/*/support.json` から作り直す | `npm run support` |
| 実ブラウザとWebXR模擬環境 | `npm run build && npm run build:site && npm run e2e`（手元のChromiumを使うなら `CHROMIUM_PATH`） |
| 画面で試す | `npm run dev`（箱を運ぶ）、`npm run dev:room`（部屋の模様替え）、`npm run dev:dust`（ほこりとり60）、`npm run dev:guide`（計測とグラス） |
| 公開するデモのページ（`dist-site/`） | `npm run build:site`。mainに入ると `pages.yml` が公開する |
| Viconの橋渡し（Python 3） | `npm run test:vicon` |
| SceneCoreとAndroidアプリ（JDK 21、Android SDK 36） | `npm run build:native && cd adapters/scenecore && ./gradlew testDebugUnitTest lintRelease assembleRelease` |

| visionOS（Mac、Xcode 27） | `npm run build:native` の後、`examples/visionos/Samples.xcodeproj` を開く。試験は `cd adapters/realitykit && xcodebuild test -scheme SpatialRealityKit -destination 'platform=visionOS Simulator,name=Apple Vision Pro'` |

`comparisons/` は比較用の使い捨てで、上の検査の対象外。

Androidの依存は、SHA-256を `adapters/scenecore/gradle/verification-metadata.xml` と照合する。合わないとビルドは止まる。
依存の版を変えたら、このファイルを消し、Linuxの**空のキャッシュ**で作り直す。キャッシュが残っていると、取りに行かなかった物が記録から抜ける。作り直したら、版を変えていない行に差が出ていないかを確かめる。照合に失敗しただけの時は、作り直さずに原因を調べる。

```sh
GRADLE_USER_HOME=$(mktemp -d) ./gradlew --no-daemon --write-verification-metadata sha256 testDebugUnitTest lintRelease assembleRelease assembleDebug
```
