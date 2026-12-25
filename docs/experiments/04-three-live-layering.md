# 実験04: Three-Liveの上に載せられるか

日付: 2026-12-24。対象: `three-live` 2.0.1、google/three-live `eefabb7`。
Webは実ブラウザで動かした。visionOS / Android XRは**ソースの読解だけ**で、実機では確かめていない。

## 結論

**使える。ただし「描画アダプター」としてではなく、形を作る道具として。** Three-Liveが物体（GLB）を作り、このフレームワークが掴みの契約とOS標準の操作への接続を受け持つ。役割は重ならない。

## 3つの載せ方

| 載せ方 | 判定 | 根拠 |
|---|---|---|
| A. Three-Liveで物体ごとにGLBを作り、既存のアダプターで置いて掴む | **Webで動作を確認**。**Android XRのエミュレータでも確認**（2026-12-25）。実機は未確認 | `comparisons/three-live-layer` |
| B. visionOSで、Three-Liveが作ったRealityKitの物体に `ManipulationComponent` を付ける | 作れそう。Macが必要 | `XRLiveRealityKitSession.entity(forNode:)` が公開。移動・終了の通知はないので、こちらで受ける |
| C. Android XRで、Three-Liveの場面描画に載せる | **今は不可** | 下記 |

Cが不可な理由:

- リポジトリ全体に `androidx.xr.scenecore` への依存がない。あるのは、利用者が実装する空の `SceneCoreComponentApplier` だけ。
- `applyTraitsFromGlb` は、どのノードの特性でも**場面全体の根**を渡す。素直に `MovableComponent` を付けると、箱でなく場面ごと動く。
- SceneCore 1.0.1の `GltfModelNode` は `Entity` ではないため、GLBの中の1ノードにOS標準の移動を付けられない。**掴む物は1つずつ別のGLBにする必要があり、結局Aになる。**

## 試したこと（A）

`mug.scene.js` に形だけを書き、`three-live convert` でGLBにし、`World` に置いて掴んだ。

| 確認 | 結果 |
|---|---|
| GLB | 約27 KB、必須の拡張なし |
| 机の面だけで動かす | 高さを保って移動した |
| 離す / 取り消す | `released` / `cancelled` を区別できた |

最後の行は、Three-Live単体では31行の補いが要った（[実験01](01-existing-oss.md)）。

### Android XRのエミュレータ（2026-12-25）

箱のアプリの箱を、同じGLBに差し替えた。APKの `assets` に `mug.glb` を入れ、箱を足す行を `{ kind: "glb", uri: "mug.glb" }` に変えただけで、アダプターは変えていない。

| 確認 | 結果 |
|---|---|
| 表示 | 3回の起動とも、形も大きさも正しく出た |
| 掴んで運び、目標で離す | `placed` になった |
| 掴んだままホームへ移る | 中断になり、元の場所へ戻った。戻った後にまた掴めた |
| 色 | 背景が出る前は正しい赤茶色。出た後は黒い。箱の側面と同じで、背景の照明による（[実験05](05-xr-emulator.md)） |

### GLBの色替えは、今は足さない

Coreの `setColor` は箱だけで、GLBに使うと `COLOR_NOT_BOX` を知らせる。SceneCoreには素材を差し替える `GltfModelNode.setMaterialOverride` があり、作ることはできそう（未検証）。ただし素材が丸ごと替わり、元の模様や質感が消える。掴んでいる印だけなら、隣に箱を置いてその色を変えれば足りる。GLB自体の色を変えたいアプリが出たら見直す。

## 構想との重なり

| 項目 | Three-Live | ソースで見た実態 |
|---|---|---|
| 描画・形・素材・物理・AI生成・MCP | あり | こちらでは作らない |
| Capability | あり | 通信・カメラ・スクリプトなど9種の**許可**。「この端末は回転できるか」といった操作の能力ではない |
| 入力の抽象化 | 宣言（`userData.xr.grab`）は共通 | ネイティブの移動・離し・中断は利用者が書く |
| 掴みの終わり方の契約 | なし | こちらに残る価値 |
| 表示のないグラス、Vicon等 | README・docsを検索して記載なし | 同左 |

発表記事には「Google Antigravityが全体を書いた」「Googleの正式サポート製品ではない」とある（[Google Open Source Blog, 2026-11-03](https://opensource.googleblog.com/2026/11/introducing-three-live-ai-generated-3d-ar-webxr.html)）。

## 依存するときのリスク

- 変化が速い。2.0.1（12月20日）でも、選択のAPIに破壊的変更が入った。版を固定し、**受け渡しはGLBという標準形式だけ**にする。やめてもアプリの掴みは変わらない。
- 大きい（公開から約2か月でSwiftの実行部だけで約5万行）。Coreからは依存しない。

## 再現

```bash
npm ci --ignore-scripts
(cd comparisons/three-live && npm ci --ignore-scripts)
node comparisons/three-live-layer/run.mjs   # CHROMIUM_PATH で実行ファイルを指定できる
```

CLIは初回に実行ファイルを取得する。
