# 0002 言語と実行方式

- 状態: **Accepted**（2026-12-24、本人の回答による）。項目3のホストは、AndroidをQuickJS（2026-12-25、本人が承認）、visionOSをOS同梱のJavaScriptCore（2026-12-26、本人の委任による）に決定
- 日付: 2026-12-24

## 条件
同じアプリコードがブラウザ・visionOS・Android XR・Questで動く。個人＋AIで保守できる。ブラウザに余計なランタイムを持ち込まない。

## 候補
詳細は[07](../research/07-core-runtime-and-licensing.md)、反証は[09 §2](../research/09-cross-review-reasoning.md)。

| 案 | 判断 | 理由 |
|---|---|---|
| Kotlin Multiplatform / C# | 外す | 公式ターゲットにvisionOSがない |
| Wasm VMの組込み | 外す | Rust/C++なら直接ネイティブにでき、VMを挟む利点が薄い |
| C++ Core | 外す | メモリ安全性と個人保守の負担 |
| Swift共通 | 注視 | Android・Wasmの公式SDKは出たが、WebXR / Jetpack XRの実例が見つからない |
| Rust Core | 保留 | 技術的には堅いが、共有する論理が掴みの状態遷移程度しかない。各OSの言語でアプリを書くなら同一コードにもならない |
| 各言語へのコード生成のみ | 補助 | 型には有効。挙動まで生成しない |
| WebView＋ブリッジ | 比較対象 | WebSpatialがこの方式 |
| **TypeScript（アプリ＋Core）** | **採用** | ブラウザで追加物なし。ネイティブでもJSを動かす手段が複数ある |

## 決定
1. アプリとCoreはTypeScript。Coreは依存ゼロで、エンジンにもReact Nativeにも依存しない。
2. アダプターは各OSの言語（Swift / Kotlin / TypeScript）。
3. **ネイティブでJSを動かすホストは、AndroidではQuickJSにする**（理由は下の2026-12-25の追記）。visionOSではOS同梱のJavaScriptCoreにする（2026-12-26の追記）。

調査07はHermes自前埋込を推していたが採らない。RNのvisionOS版が止まっているという却下理由は誤りで、別のforkが0.88系で続いている（09 §1.1）。Hermes本家は単体埋込みを案内しJSIを安定APIとしているため（08 項目10c）、自前埋込は技術的に可能である。ただしイベントループやデバッグなど差別化にならない部分の保守を背負う。

## 試作で分かったこと（2026-12-24）
CoreとKotlinのアダプターは、JSON文字列の往復だけでつながった（`adapters/bridge`）。CoreもアプリもJSエンジンを知らないので、ホストの選択を後に延ばしても作り直しは起きない。試験ではQuickJSを使った。JVM上の試験用で、製品のホストとして選んだものではない。

2026-12-25: 起動できるAndroidアプリでも、同じ版のQuickJSを使った（arm64で0.99 MB、Kotlinのつなぎは34行）。早く動かすための仮の選択で、**項目3の決定ではない**。React NativeとHermesとの比較、実機での速度は未測定。Android用のネイティブライブラリはテストを動かすJVMで読み込めないため、テストではJVM用に差し替えており、Android用のQuickJSはテストでは動かしていない。

2026-12-25追記: Android用のQuickJSも、x86_64のエミュレータでは動いた（[実験05](../experiments/05-xr-emulator.md)）。arm64の実機は未確認。

2026-12-25追記（**決定、本人が承認**）: 項目3のAndroid側は、QuickJSにする。React Nativeは圧縮後で5.6 MB以上増え、画面の部品は使わない。Hermes単体はC++のつなぎを自作する必要がある。公式の `javascriptengine` は、試した環境に必要な機能がなかった（[実験08](../experiments/08-js-hosts.md)）。visionOS側は未決のまま。

2026-12-26追記（**決定、本人の委任による**）: 項目3のvisionOS側は、OS同梱のJavaScriptCoreにする。

| 案 | 判断 | 理由 |
|---|---|---|
| **JavaScriptCore** | **採用** | アプリに足す物がない。visionOS 1.0から公開API。つなぎはSwiftの1ファイルで済んだ |
| QuickJSを持ち込む | 外す | Androidと同じエンジンになるが、C言語のつなぎと更新を自分で抱える。同じにする利点は、今のところ見つかっていない |
| React Native / Hermes | 外す | Androidで外した理由（大きさ、使わない画面部品、C++のつなぎ）がそのまま当てはまる。visionOS版は1社のfork頼み |

欠点: AndroidとvisionOSでエンジンが違い、JSの新しい機能の対応時期もずれる。アプリのJSは `es2022` に変換してそろえる。エンジンに触れるのは `ScriptHost` だけなので、困ったら1ファイルの差し替えで済む。

見直す条件: 片方のエンジンだけで起きる不具合が続く、または実機でイベントの処理が1フレームに収まらない。速度は実機がないため測っていない。

## 欠点とリスク
- RNのvisionOS版は、競合でもあるViroの開発元1社のforkに依存し、実績は約3か月半。
- RNからSceneCoreを使う実例は見つかっていない。
- visionOSではJSのJITを前提にできない。Entity全件の毎フレーム更新を禁じる。

## 逆転条件
- 自前埋込へ: fork版RNが本家から2マイナー以上遅れて止まる、またはRN導入の増分サイズが許容できず、かつ自前ホストを小さく保てると測定で確認できた。
- Rustへ: Swift / Kotlinのネイティブアプリから直接使う目標が加わる、または高頻度の共通計算がCoreに必要になった。
