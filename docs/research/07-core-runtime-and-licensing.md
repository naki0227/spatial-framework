# 07 Coreの実装言語・実行方式・AI向けAPI・ライセンス

> **相互レビューによる訂正（2026-12-24）** — 本文は調査時の記録として残し、食い違う箇所はこちらを優先する。
> - **結論1の「Hermes自前埋込を推奨」は採用していない。** 判断は [ADR 0002](../adr/0002-language-and-runtime.md)
> - React NativeのvisionOS版が停止しているという記述は誤り。`@reactvision/react-native-visionos` 0.88.3（2026-11-16）が続いている（09 §1.1）
> - Hermesは単体埋込みを案内し、JSIを安定APIと明記している。visionOS単体利用の手順と保証はない（08 項目10c）
> - `grab.started → attach` の流れは、OSが先に物体を動かす環境では成立しない（09 §3）

確認日: 2026-12-24 (UTC)。実機・Xcode・Androidでのビルドは一切していない。「可」は断りがない限り「文書・配布物の上では可」の意味。

## 結論（設計への含意）

1. **推奨（提案）: アプリとCoreはTypeScript。ネイティブではHermes V1を埋め込み、契約（意図・イベント・Capability）だけを機械可読スキーマから TS / Swift / Kotlin へ生成する。** 方式(1)と(8)の組合せ。ブラウザで追加ランタイムが要らず、4環境すべてに配布物または標準エンジンの根拠があり、個人+AIで書きやすい。
2. **「Core言語」と「アプリ言語」は別の問い。** Rust CoreをUniFFIでSwift/Kotlinへ出しても、アプリ本体は各言語で書くことになり「同じアプリコード」にはならない。アプリ言語になれる現実的な候補は TypeScript / Rust / Swift / C++ に絞られる。
3. **Kotlin MultiplatformとC#は現時点で脱落。** Kotlin 2.5.0のターゲット一覧にvisionOSがなく、加えてAndroid NDK向けKotlin/Nativeも2.5.0で非推奨になった [S1][S2]。.NET Native AOTの対応表にもvisionOSがない [S9]。
4. **毎フレームのトラッキング値は、既定ではアダプター内に閉じる。** Coreへは意図イベント、アダプターへは「この手に追従せよ」のような宣言を渡す。生データは、権限とCapabilityを伴う明示的な別チャネルにする。主因は転送コストではなく、OSのプライバシー設計・遅延・スレッドである（後述）。
5. 意図境界にすればFFIの往復は1フレーム数回で済み、FFI方式の速度差は選定の決め手にならない。逆に全関節・全Entityを1件ずつ渡す設計は、どの言語でも避ける。
6. **不利な事実**: 1はReact Native / WebSpatialと土台が重なる。エンジン約2.6〜6.3MB（非圧縮）と独自ホスト層の保守が加わり、「Honoの12kB未満」という軽さはブラウザでしか成立しない。Hermesは単体SDKとしての安定版規約（semver）を示しておらず、React Native側の都合で変わり得る。
7. **撤退条件を先に決める。** 実機でJS実行のp99がフレーム予算の10%を超える、またはホスト層が利用者のアプリコード削減分を上回る場合は、Rust Coreか「契約生成のみ」へ切り替える。Core APIはエンジン非依存の狭い境界（数関数）に保つ。
8. ライセンスは **Apache-2.0単独** を推奨（明示の特許許諾）。CLAなし、DCOのみ。Meta SDKとApple SDKはリポジトリへ同梱せず、利用者が公式経路で取得する。

## 1. 方式比較

### 1.1 実現可否と成熟度

| 方式 | Browser | visionOS | Android XR | Quest | 確認した版 | 判定 |
|---|---|---|---|---|---|---|
| (1) TS + 埋込JSエンジン | そのまま | 可: Hermes公式配布物にxros-arm64、またはOS標準JavaScriptCore [S3][S4][S5] | 可: Hermes prefab `.so` [S3] | 可: 同じAndroid arm64 | Hermes 260318099.0.9 (2026-11-30) | **第一候補** |
| (2) Rust Core | wasm32 | 可: Tier 2、std要SDK [S6] | 可: NDK/JNI | 可 | UniFFI 0.33.0、wasm-bindgen 0.2.130 [S20] | **対抗案** |
| (3) Kotlin Multiplatform | Kotlin/Wasm Stable、JS Stable [S7] | **不可（公式ターゲットなし）** [S1][S2] | 可（JVM） | JVM可。NDK直は非推奨ターゲット | 2.5.0 (2026-12-02) | 脱落 |
| (4) Swift共通 | 公式Wasm SDK [S8] | 最良（第一言語） | 公式SDK（6.3で初の正式版） [S10] | 同左＋C相互運用（推測） | 6.4.4 (2026-12-14) | 注視 |
| (5) C++ Core | Emscripten | 可（Swift/C++相互運用かObjC++） | 可 | 最良（OpenXRがC API） | ― | 性能用途のみ |
| (6) Wasm Core + 組込みVM | ブラウザ標準 | 限定: 下記 | 可 | 可 | Wasmtime 52.0.1、WASI 0.3.3 | 見送り |
| (7) C#/.NET | 可（Blazor系、未調査） | **対応表に記載なし** [S9] | Native AOTは実験的・Java相互運用なし [S9] | 同左 | 11.0.1 | 脱落 |
| (8) 契約から各言語へ生成 | 可 | 可 | 可 | 可 | 生成器次第 | **(1)と併用** |
| (9) WebView + ブリッジ | そのまま | 可: WebSpatial 2.0.0が実例 [S11] | WebViewは可、空間機能は自作 | 同左 | 2.0.0 (2026-08-21) | 比較対象 |

「可」はCoreの実行可否であり、RealityKitやJetpack XRのアダプターは全方式で各OSの言語による実装が別に要る。

### 1.2 大きさ・境界・保守

| 方式 | 大きさ（根拠） | 1フレームの境界 | デバッグ | ビルド | 個人保守 | AIでの書きやすさ（評価は推測） |
|---|---|---|---|---|---|---|
| (1) Hermes | Android arm64 `.so` 2.62MB（ZIP内1.10MB）、visionOS device 6.30MB [S3] | JSIまたはC++経由。まとめて数回なら小 | ブラウザで大半を再現可。ネイティブ側はInspector接続が必要 | JSバンドル + `hermesc` + 各ネイティブ | 中 | 高: 型・例・実行環境が豊富 |
| (1') JavaScriptCore | visionOSは0（OS同梱） | ObjC/C API | Safari Web Inspector | 最小 | 低。ただしAndroid側と二重エンジン | 高 |
| (1'') QuickJS | x86で367KiB（公式、hello world） [S12] | C API | 弱い | Cファイル数点 | 中（visionOS公式配布なし） | 高 |
| (2) Rust | wasm実測 6.2〜9.2kB gzip（後述。依存なし・wasm-bindgenなし） | UniFFIは複雑な値を直列化 [S13]、BoltFFIは固定構造体を直接共有 [S14] | 3言語のデバッガを跨ぐ | xcframework + AAR + wasmの三重 | 中〜高 | 中: 型検査は強いが、生成境界の失敗を直しにくい |
| (4) Swift | Android SDK内の `libswiftCore.so` 11.7MB、`lib_FoundationICU.so` 45.8MB（未strip・SDK内の値） [S15] | swift-java (0.7.0) | Androidで未成熟（推測） | SDK 341MB取得 | 中 | 中 |
| (5) C++ | 小 | 最小 | メモリ不正を自分で追う | 高 | 高 | 低〜中 |
| (6) Wasm VM | Wasmtime C API 既定19MB→最小化2.1MB以下（2024-12の公式値） [S16]、WAMR 59K(fast interp) [S17]、Wasm3 64KB [S18] | 線形メモリへ書込み | 弱い | 高 | 高 | 中 |
| (8) 生成のみ | 共通ランタイム0 | なし | 各OS標準 | 低〜中 | **意味の移植がN倍** | 高（個別には）。挙動の一致はテスト頼み |
| (9) WebView | OS同梱 | 非同期ブリッジ。毎フレームには不向き（推測） | Web Inspector [S11] | 低〜中 | 中 | 高 |

### 1.3 各方式の決め手

**(1) TypeScript + JSエンジン**
- React Native 0.84 (2026-02-11) でHermes V1が既定になった [S19]。配布物の `hermesvm.xcframework` を展開し、`xros-arm64` と `xros-arm64_x86_64-simulator` の実在を確認した [S3]。**visionOS対応を自前移植しなくてよい**のが決定的。
- JIT: Hermesのソース文書は、Apple環境ではmacOSとMac Catalyst以外でJITを無効にすると明記する [S21]。Appleの `allow-jit` entitlementの対象OSはmacOSのみ [S22]。visionOSでは**インタプリタ（バイトコード）前提**で見積もる。V8は不利。
- 規約: App Review 2.5.2は、機能を導入・変更するコードのダウンロード・実行を禁じる [S23]。開発者契約 3.3.1(B) は、主目的を変えない等の条件付きで解釈型コードのダウンロードを認める [S24]。**JSをアプリに同梱する構成は通常の範囲と読める（推測）**。遠隔更新を売りにしないこと。
- 静的型付きコンパイル（typed Hermes）は「開発中で利用できる段階ではない」と本家が書いている [S25]。ネイティブ化はあるが、型による高速化は設計の前提にしない。
- `androidx.javascriptengine` は別プロセスのエンジンに接続する非対話評価用 [S26]。毎フレーム用途に使わない。
- React Native本体は採らない。visionOS版のforkは0.79.6 (2025-08-23) で止まっており、本体0.89.1と10マイナー離れている [S27]。
- 落とし穴: 素のエンジンにDOM・`fetch`・タイマー等のWeb APIはない。Coreは純粋なECMAScriptに限定し、時刻や乱数もホストから渡す。

**(2) Rust**
- visionOSの `aarch64-apple-visionos` はTier 2 [S6]。技術的には最も堅い共通Core。
- 弱点はアプリ言語。Rustでアプリも書かせれば同一コードになるが、Honoのような入りやすさから離れる。
- 先行例はCrux（副作用のないCore + 各OSのShell、型生成あり）。現在はBoltFFIでSwift/Kotlinへ配布する [S28]。**本構想の「Core＋Adapter」と構造が重なる**ので、空間固有の価値を示す必要がある。
- UniFFI公式の完全対応はKotlin/Swift/Python。JS/WASMは外部プロジェクト `uniffi-bindgen-react-native` が担う [S13][S29]。UniFFIは「1.0は遠い」と自称 [S29]。
- 速度: BoltFFIは自社計測でUniFFI 1回 約1.4µs、自分は1ns未満と主張 [S14]（第三者検証なし）。1.4µsでも意図イベント10件なら14µsで、決め手にならない。
- その他: cxx 1.0.206はC++専用、Diplomat 0.18.1は多言語生成。いずれも活発 [S20]。

**(3) Kotlin** — ソースの `KonanTarget` 定義にもvisionOSはない [S2]。Swift exportは2.5.0でBeta、対象はiOS/tvOS/macOS/watchOS [S30]。visionOS対応の公式計画は確認できない。

**(4) Swift** — 1年で大きく前進した。Android SDKは6.3 (2026-03-24) で初の正式版、6.4 (2026-09-15) でWasm SDKがswift.org配布になり、JavaScriptKitの橋渡しも最大40倍高速化と発表 [S10][S8]。visionOS優先なら有力。ただしAndroid側にSwiftランタイムが乗り、小さなWasmに必要なEmbedded Swiftはまだexperimental [S31]。WebXR/Jetpack XRの実例は未発見。SkipはSwiftUI→Composeの先行例 [S32]。

**(6) Wasm** — ネイティブで使う理由が弱い。Rust/C++ならネイティブに直接コンパイルできるため、VMは速度と配布量を足すだけになる。WasmtimeはiOS/AndroidともTier 3（CI試験なし）、visionOSは一覧にない [S33]。Pulleyインタプリタはポータブル [S16]。Component ModelはW3C CGで標準化作業中で、ブラウザはjcoによる変換が必要 [S34][S35]。第三者プラグインを隔離して動かす要件が出たら再検討する。

**(8) 生成のみ** — 型・定数・イベントには有効。状態遷移や衝突判定まで生成しようとすると、小さなプログラミング言語を作ることになる。**生成対象はデータ契約に限定**する。

**(9) WebView** — WebSpatialはvisionOSで動作し、アプリ束として配布できる。Android XR向けは確認できず、文書上は他環境が「coming soon」[S11]。HTMLのUIには優れるが、RealityKitの細かな操作はJSブリッジの向こう側になる。App Review 4.2は「ウェブサイトの詰め直し」を不可とする [S23]。

**基準線**: 「WebXRだけで書き、ネイティブを作らない」案が最小コスト。PoCでは必ずこの案とも比べ、差がネイティブ固有機能の価値で説明できるかを見る。

## 2. ローカル実測（参考値）

条件: Linux x86_64仮想マシン、Intel Xeon 2.30GHz、4 vCPU。Node 22.24.0 (V8 12.4)、Rust 1.97.0、rquickjs 0.15.0。自作の小コード、1000 Entity（位置+回転）、暖機後2000〜3000回。中央値 / p99。**Quest・Vision Proの値ではない。** `--jitless` はJIT禁止環境の代用で、Hermesそのものの計測ではない。

| 処理 | V8 JIT | V8 `--jitless` | QuickJS |
|---|---|---|---|
| `Map` の1000件をその場で更新 | 3.1 / 7.0 µs | 60 / 167 µs | 99 / 140 µs |
| `Map` の1000件を不変オブジェクトで置換 | 51 / 474 µs | 236 / 1004 µs | **922 / 1564 µs** |
| `Float32Array` 1000件更新 | 1.2 / 1.5 µs | 42 / 271 µs | 62 / 96 µs |
| 両手52関節をJSON往復 | 24 / 54 µs | 25 / 66 µs | ― |
| 1000 PoseをJSON往復 | 468 / 958 µs | 485 / 1148 µs | ― |
| JS→ホスト関数を1000回 | ― | ― | 70 / 195 µs |
| ホスト→JSへ意図1件 | ― | ― | 0.1 / 0.8 µs |
| 両手52関節(416 float)をコピー + 1回呼出 + 走査 | ― | ― | 2.9 / 4.0 µs |

- Rust→wasm（`opt-level=z`、LTO、`panic=abort`、`gzip -9`、wasm-optなし）: 固定配列のみ 14.4kB / gzip **6.2kB**。`HashMap`と文字列つきの掴む・離す処理 20.8kB / gzip **9.2kB**。wasm-bindgenやJS接着コードは含まない。
- wasmへ1000回の個別呼出 2.5µs、7000 floatを一括コピー+更新 1.0µs（V8 JIT）。
- QuickJSのRuntime+Context生成と初回評価 0.33ms。

読み取り:
- 90Hzの予算は11.1ms。QuickJSの不変置換はp99で1.56ms、約14%を使う。仮に端末が5倍遅ければ約7割に達する。**Entity全件の毎フレーム不変更新は禁止**し、差分コマンドか固定配列にする。
- JSONは意図イベントにはよいが、毎フレームの大量データには使わない。
- 両手分を固定配列で1回渡すだけなら数µs。つまり「JSでは手の生データを扱えない」は正しくない。閉じる理由は次節の別要因にある。

## 3. 毎フレームのトラッキング値をCoreに通すべきか

| 観点 | 全部Coreへ通す | アダプターに閉じ、意図だけ通す |
|---|---|---|
| 可用性 | visionOSでは成立しない場面が多い。OSは視線・手を直接渡さず、手の位置はImmersive Spaceと許可が必要で、拒否もあり得る [S36] | OSのジェスチャーだけでも同じ意図を作れる |
| 遅延 | 追従がアプリコードを往復し、1フレーム遅れやすい（推測） | OS/エンジンのフレーム内で追従 |
| スレッド | RealityKitの`Entity`は`@MainActor` [S37]。JSを別スレッドにすると同期か遅延が要る | 更新をアダプター内で完結 |
| GC | 毎フレームの割当てがp99を悪化（実測でも中央値とp99が乖離） | 割当ては意図の発生時だけ |
| 再現性 | 入力列を記録すれば完全再生できる | 追従の微差はOSごとに残る |
| 表現力 | 独自ジェスチャーを共通コードで書ける | アダプターが知らない操作は作れない |
| 実装量 | アダプターは薄い | 掴み・追従の実装がアダプター数だけ増える |

**推奨は3層。**

1. **意図層（既定）**: `grab.started / moved / ended`、`activate` など。`moved` は毎フレーム保証せず、間引き可。`source`（手・コントローラー・視線+つまみ・外部）と `timestamp` を付ける。
2. **宣言層（Core→アダプター）**: `attach(entity, interactor, offset)`、`constrain(...)`。追従はアダプターが表示フレームで解く。箱の運搬はこれで足り、離した時に最終Poseを1回返す。
3. **標本層（任意）**: `hands.joints` のようなCapabilityと許可がある時だけ、固定レイアウトの `Float32Array` + 予測時刻 + 有効ビットを**1フレーム1回**一括で渡す。非対応環境では存在しない。黙って偽値を作らない。

- WebXRは元々アプリのフレームで生Poseを扱い、`fillPoses(…, Float32Array)` という一括APIを持つ [S38]。Web側では標本層が追加コストほぼなしで成立する。Android公式もJNIではデータ量と頻度を減らすよう求める [S39]。
- Viconも同じ規則に載せる。物体の追従はアダプター（または専用プロセス）で行い、Coreには「追跡開始/喪失/領域進入」を渡す。記録・解析は標本層か別経路。
- 注意: 意図層だけだと差がアダプターに隠れ、掴み判定の挙動がOSごとに変わる。**入力標本→期待意図の共通Contract Testをアダプター全部に課す**。独自判定が必要な環境でだけ共通ロジックを使う。

## 4. 境界の具体形（提案）

ホスト側がエンジンに見せる面を次の程度に絞る。

```
init(manifest) → capabilities
dispatch(events[])  → commands[]     // 意図。JSON可、発生時のみ
sample(kind, buffer, count, time)    // 標本層。任意、1フレーム1回
suspend() / resume() / dispose()
```

- `commands` は `create / update / attach / destroy / native(ns, payload)`。適用はアダプターの所有スレッドで行う。
- 同期戻り値で取れるのは静的な情報だけ。許可要求などは非同期の結果イベントにする。
- エンジンAPI（JSI、JavaScriptCore）に触れるのは1ファイルに閉じる。HermesからJavaScriptCoreやRustへ替えられる。
- visionOSの最初の縦切りはJavaScriptCoreで始めてもよい（追加バイナリ0）。ただし二重エンジンを恒久化しない。

## 5. AIが扱いやすい機械可読API

### 5.1 単一正本の前例

| 前例 | 正本 | 生成物 | 学ぶ点 |
|---|---|---|---|
| OpenXR | `xr.xml`（約2.6万行、extension要素999件、うち738件は`supported="disabled"`） [S40] | ヘッダ、loader、仕様の一部 | 名前・版・依存・拡張を1か所に。拡張ごとの断片を結合する方式 |
| WebXR | WebIDL（仕様書内） [S38] | ブラウザのbinding、型定義 | 型は正確だが、振る舞いは散文に残る |
| MCP | スキーマ + JSON Schema 2020-12 [S41] | 各言語SDK | 版を日付で固定、12か月以上の非推奨期間 |
| WebSpatial | OpenSpecのCapability仕様。未知キーは必ず`false` [S42] | 実装・試験 | 「要件+シナリオ」形式はAIに渡しやすい |

### 5.2 正本の形式

| 候補 | 長所 | 短所 |
|---|---|---|
| **JSON + JSON Schema 2020-12** | 依存ほぼなし、検証器が豊富、MCPでそのまま使える [S41][S43] | 手書きは冗長 |
| TypeSpec 1.19.0 | 書きやすく、JSON Schemaを出力できる [S44] | 生成基盤ごと依存。Swift/Kotlinの純粋な型生成は未確認 |
| TypeScriptの型 | 学習不要 | 実行時検証・範囲・単位を表せない。TS 7.0はコンパイラAPIを同梱せず、7.1で別の新APIになる予定 [S45]。生成器の土台に不向き |
| WIT | 型と境界が明確 | Component Model採用と一体 |

**推奨**: `spec/*.json`（Capability、意図、コマンド、診断コード）を正本とし、JSON Schemaで検証。数百行以内の自作生成器でTS型・Swift `Codable`・Kotlin data class・対応表・文書を出す。CIで「再生成して差分なし」を確認する。種類が増えて手書きが苦しくなったらTypeSpecへ移す（出口がJSON Schemaなので後戻りしない）。

各項目に必須: `id / since / stability / unit / coordinateSpace / permission / 対応環境ごとの status(verified|documented|unsupported) / 根拠 / 代替手段`。**`verified` は実機記録がなければ付けられない**検査を入れる。

### 5.3 文書・診断・道具

- **AGENTS.md**: Linux Foundation傘下のAgentic AI Foundationが管理する単なるMarkdown。近い階層が優先 [S46]。命令・禁止事項・検証コマンドを短く書き、`CLAUDE.md` はそこを指す。
- **llms.txt**: 提案段階の慣習（現行v2.1） [S47]。生成物として出す価値はあるが、正本にしない。読まれる保証はない。
- **構造化診断**: rustcのJSON診断はコード・位置・修正候補・適用確度を分ける [S48]。同様に `{code, severity, message, target, path, fix?, docs}` を定義し、`--json` で出す。CI連携が要ればSARIF 2.1.0へ変換 [S49]。
  - 例: `CAP_UNGUARDED`「`hands.joints` を `supports()` で確認せず使用」。`SPACE_MISMATCH`、`NATIVE_ONLY_ON(visionos)`。
- **MCP**: 現行は2026-07-28版。セッションと`initialize`が廃止されステートレス化、Roots/Sampling/Loggingは非推奨 [S41]。変化が大きいので**初期は作らない**。`check --json` / `capabilities --json` のCLIを先に作れば、後から薄いMCPサーバーで包める。
- AIにとって最も効くのは、実機なしで動く記録入力のSimulatorと短い失敗出力だと考える（推測）。

## 6. ライセンス

### 6.1 自作コード

| | MIT | Apache-2.0 |
|---|---|---|
| 特許許諾 | 明文なし | 貢献者から明示の許諾。特許訴訟を起こすと失効（第3条） [S50] |
| 貢献の扱い | 別途決める | 第5条で、投稿は同条件とみなす |
| 義務 | 著作権表示 | 表示、変更の明示、NOTICEの継承 |
| GPLv2との結合 | 可 | FSFは非互換とする（GPLv3は可） [S51] |
| 周辺の例 | Hono、Hermes、WebSpatial、React Native | Kotlin、AndroidX XR、TypeScript |

- **推奨: Apache-2.0**。XRは特許が関わりやすく、外部貢献からの許諾を明示できる。依存候補のMITとも両立する。
- 代替: `Apache-2.0 OR MIT`（Khronosのヘッダと同じ [S52]）。GPLv2にも使えるが、MITを選んだ受領者には明示の特許許諾がない。単独なら説明も短い。
- **CLAは不要**。再許諾の予定がなく、個人OSSでは参加障壁と管理が増える。DCO 1.1の`Signed-off-by`で出所を確認する [S53]。署名者は人間とし、AI生成部分も署名者が確認する。

### 6.2 SDKの再配布（要約であり法的助言ではない）

| 対象 | 確認した条件 | 本プロジェクトの扱い |
|---|---|---|
| Khronos OpenXR | ヘッダ・`xr.xml`・loader源は `Apache-2.0 OR MIT`、仕様書本文は別条件 [S52] | 同梱・生成元利用可。適合試験なしに「準拠/conformant」と名乗らない [S54] |
| AndroidX XR | POMはApache-2.0（SceneCore 1.0.1） [S55] | Google Mavenから依存取得 |
| Android SDK/NDK | SDKの複製・再配布は原則禁止。OSS部分は各OSSライセンス [S56] | CI・利用者が公式取得 |
| Meta Spatial SDK 0.15.0 | 独自契約 [S57]。Meta承認製品向け。SDKをOSS条件に服させる利用・再配布を禁止（1.2.8）。改変禁止、サンプルは別扱い [S58] | **AAR/ヘッダをリポジトリに置かない**。別パッケージの任意アダプターとし、Gradleで利用者が取得。Android XR用成果物にリンクしない |
| Meta経由を避ける道 | Khronos loader + OpenXR | Questアダプターの第一候補。独自契約への依存を減らせる |
| Apple | Xcode/SDKの再配布・Apple製以外の機器での利用を禁止 [S59]。FOSSはその条件を守り、Appleソフトに義務を及ぼさないこと [S24] | Swiftソースと自作バイナリのみ配布。ビルドはMac必須。コピーレフト依存は入れない |
| Vicon DataStream SDK 1.13 | 公式ページは、ソースを提供しMITと記載 [S60] | 別プロセス/別パッケージ。同梱バイナリの条件は配布物内のLICENSEで要確認 |
| Hermes / QuickJS / BoltFFI等 | Hermes・QuickJSはMIT [S25][S12]。`uniffi-bindgen-react-native`はMPL-2.0 | 表示を`THIRD_PARTY_NOTICES`へ。MPLは生成器利用時に範囲を確認 |

CIには、依存ライセンス検査と「`*.aar`、`*.xcframework`、Meta SDK由来の`.so`の混入拒否」を入れる。

## 7. 名前候補の軽い衝突調査

npmとcrates.ioの**単独名は9候補すべて使用済み**。商標は調べていない。

| 候補 | npm（最終版日） | crates.io | 気になる点 |
|---|---|---|---|
| Ma | 使用（2023） | 使用（メール保管） | 2文字で検索不能に近い |
| Nagi | 使用（2022） | 使用（0.0.1、言語の構想） | GitHub検索はNagiosに埋もれる。衝突は比較的軽い |
| Sora | 使用（2014） | 使用（source map） | OpenAIの動画生成と同名、避ける |
| Kiri | 使用（2014） | 使用（key remapper） | 同名の`libracoder/kiri`が約1.9万star |
| En | 使用（2015） | 使用 | 検索不能に近い |
| Toki | 使用（2017） | 使用（async runtime、2026-02） | Rustの`tokio`と紛らわしい |
| Kaze | 使用（2023） | 使用（HDL） | 衝突は比較的軽い |
| Mote | 使用（2012） | 使用（2017） | 同名の小規模repoあり |
| Span | 使用（2013） | 使用（Raft） | HTML要素・トレース用語と衝突、避ける |

`nagi-xr`、`kaze-xr`、`mote-xr`、`kiri-xr` などの `-xr` 形はnpm・crates.ioとも未登録だった。軽い調査の範囲では **Nagi か Kaze を `@scope/…` で使う**のが無難。GitHub組織名・ドメイン・npm scopeの取得可否は未確認。

## 8. PoCでの確認順と切替基準

1. WebだけでCore + 契約 + 記録入力のContract Test。Coreは依存0、gzip 12kB以下を目標にする（`hono/tiny`の公表値「12kB未満」[S61]に合わせた仮目標）。
2. visionOS: 同じJSを埋め込み、`grab → attach → release` を往復。初回起動、常駐メモリ、p99、JS例外の位置表示を測る。
3. Android XR、次にQuest(OpenXR)。同じホスト境界のC++部分を共有できるか確認。
4. 並行して、同仕様のネイティブ版とWebXRのみ版。
5. **Rustへ切替**: p99がフレーム予算の10%超、またはエンジンを含むサイズが許容外。**契約生成のみへ縮小**: ホスト層+アダプターの保守量が、アプリ側の削減量を2回の仕様変更後も上回る。

## 未確認・要実機検証

- Hermes V1をReact NativeなしでvisionOS/Android XR/Questに埋め込んだ際のビルド、起動時間、メモリ、審査通過。配布xcframeworkの利用側制約と、版間のJSI/ABI互換。
- visionOSのJavaScriptCoreをアプリ内で使う時のJIT有無（Apple公式の明文は未発見。インタプリタ前提で見積もるべき）。
- 実測はx86仮想マシンのみ。ARM端末、発熱時、RealityKit更新との競合、JNI/JSIの実コストは未測定。Hermes自体も未測定。
- 追従をCore往復させた時の体感遅延。1フレーム遅れるという記述は推測。
- Swift for AndroidからJetpack XR/OpenXRを呼ぶ実用性、最終APK増分。SDK内サイズはstrip・分割前の値。
- KotlinのvisionOS対応計画。2.5.0の公式一覧にない事実のみ確認。
- Wasmの静的C変換（wasm2c等）をvisionOSに組み込む案は未調査。
- BoltFFIの性能値は作者発表のみ。0.x系で更新が速い。
- Android XR / Quest上のWebSpatial、WKWebView内でのWebXR利用可否（担当外、別資料で確認）。
- Meta・Apple・Vicon条件の法的解釈。配布前に原文全体と同梱LICENSEの再確認が必要。名前の商標調査。

## 出典

取得方法: 「本文」= 該当ページ/ファイルを取得し該当箇所を確認。「実物」= 配布物・リポジトリを取得/照会。確認日はすべて2026-12-24。

| # | URL | 版・更新日 | 方法 |
|---|---|---|---|
| S1 | https://kotlinlang.org/docs/native-target-support.html | ページ表記 2026-12-17 | 本文 |
| S2 | https://github.com/JetBrains/kotlin/blob/v2.5.0/native/utils/src/org/jetbrains/kotlin/konan/target/KonanTarget.kt | v2.5.0 | 実物 |
| S3 | https://repo1.maven.org/maven2/com/facebook/hermes/ （hermes-android / hermes-ios） | 260318099.0.9、2026-11-30 | 実物（展開してサイズ確認） |
| S4 | https://github.com/facebook/hermes/blob/static_h/utils/build-apple-framework.sh | 2026-12-24 HEAD | 実物 |
| S5 | https://developer.apple.com/documentation/javascriptcore/jscontext | visionOS 1.0+ | 本文（文書JSON） |
| S6 | https://doc.rust-lang.org/rustc/platform-support/apple-visionos.html | 現行 | 本文 |
| S7 | https://kotlinlang.org/docs/components-stability.html | Kotlin 2.5.0時点 | 本文 |
| S8 | https://www.swift.org/blog/swift-6.4-released/ | 2026-09-15 | 本文 |
| S9 | https://learn.microsoft.com/en-us/dotnet/core/deploying/native-aot/ | .NET 8 / 9+ の表 | 本文 |
| S10 | https://www.swift.org/blog/swift-6.3-released/ | 2026-03-24 | 本文 |
| S11 | https://webspatial.dev/docs/introduction/getting-started | SDK 2.0.0 (npm 2026-08-21) | 本文・実物 |
| S12 | https://bellard.org/quickjs/ | 2026-06-04版 | 本文 |
| S13 | https://mozilla.github.io/uniffi-rs/latest/ （internals/lifting_and_lowering を含む） | 0.33系 | 本文 |
| S14 | https://github.com/boltffi/boltffi/blob/main/README.md | tag v0.33.2 | 本文（作者計測値） |
| S15 | https://download.swift.org/swift-6.4.4-release/android-sdk/swift-6.4.4-RELEASE/swift-6.4.4-RELEASE_android.artifactbundle.tar.gz | 6.4.4、2026-12-14 | 実物（一覧でサイズ確認） |
| S16 | https://docs.wasmtime.dev/examples-minimal.html 、examples-pulley.html | 数値は2024-12-12更新 | 本文 |
| S17 | https://github.com/bytecodealliance/wasm-micro-runtime/blob/main/README.md | main | 本文 |
| S18 | https://github.com/wasm3/wasm3/blob/main/README.md | main。最小限の保守と自称 | 本文 |
| S19 | https://reactnative.dev/blog/2026/02/11/react-native-0.84 | 2026-02-11 | 本文 |
| S20 | https://crates.io/ （uniffi, wasm-bindgen, cxx, diplomat, wasmtime 等のAPI） | 2026-12-24時点 | 実物 |
| S21 | https://github.com/facebook/hermes/blob/static_h/doc/JIT.md | 2026-08改訂の記載 | 実物 |
| S22 | https://developer.apple.com/documentation/bundleresources/entitlements/com.apple.security.cs.allow-jit | macOS 10.7+のみ | 本文（文書JSON） |
| S23 | https://developer.apple.com/app-store/review/guidelines/ | 更新日は未取得 | 本文（要約取得、2.5.2/4.2） |
| S24 | https://developer.apple.com/support/terms/apple-developer-program-license-agreement/ | 2026-10-29 | 本文（該当条項） |
| S25 | https://github.com/facebook/hermes/blob/static_h/README.md 、LICENSE | 2026-12-24 HEAD | 実物 |
| S26 | https://developer.android.com/develop/ui/views/layout/webapps/jsengine | 現行 | 本文 |
| S27 | https://www.npmjs.com/package/@callstack/react-native-visionos 、/package/react-native | 0.79.6 / 0.89.1 | 実物 |
| S28 | https://github.com/redbadger/crux/blob/master/README.md | crux_core 0.20.0 (2026-08-07) | 本文 |
| S29 | https://github.com/mozilla/uniffi-rs/blob/main/README.md | 0.33.0 | 本文 |
| S30 | https://kotlinlang.org/docs/native-swift-export.html 、whatsnew25.html | 2.5.0、2026-12-02 | 本文 |
| S31 | https://www.swift.org/documentation/articles/wasm-getting-started.html | 6.4.4 | 本文 |
| S32 | https://skip.dev/ | 現行 | 本文 |
| S33 | https://docs.wasmtime.dev/stability-tiers.html | 現行 | 本文 |
| S34 | https://github.com/WebAssembly/component-model/blob/main/README.md | WASI 0.3.3まで記載 | 本文 |
| S35 | https://github.com/bytecodealliance/jco/blob/main/README.md | 1.44.0 (2026-12-18) | 本文 |
| S36 | https://developer.apple.com/documentation/visionos/adopting-best-practices-for-privacy | 現行 | 本文（文書JSON） |
| S37 | https://developer.apple.com/documentation/realitykit/entity | 現行 | 本文（宣言部） |
| S38 | https://www.w3.org/TR/webxr-hand-input-1/ | TR版 | 本文 |
| S39 | https://developer.android.com/training/articles/perf-jni | 現行 | 本文 |
| S40 | https://github.com/KhronosGroup/OpenXR-SDK-Source/blob/main/specification/registry/xr.xml | main（SDK最新tag 1.1.65） | 実物 |
| S41 | https://modelcontextprotocol.io/specification/2026-07-28/changelog | 2026-07-28 | 本文 |
| S42 | https://github.com/webspatial/webspatial-sdk/blob/main/openspec/specs/runtime-capabilities/spec.md | main | 本文 |
| S43 | https://json-schema.org/specification | 2020-12 | 本文 |
| S44 | https://typespec.io/docs/emitters/json-schema/reference/emitter/ | 1.19.0 (2026-12-09) | 本文・npm |
| S45 | https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/ | 2026-07-08（npm最新は7.1.2） | 本文 |
| S46 | https://agents.md/ | 現行 | 本文 |
| S47 | https://llmstxt.org/ | v2.1 | 本文 |
| S48 | https://doc.rust-lang.org/rustc/json.html | 現行 | 本文 |
| S49 | https://docs.oasis-open.org/sarif/sarif/v2.1.0/sarif-v2.1.0.html | 2.1.0 Errata 01、2023-08-28 | 本文（表題部） |
| S50 | https://www.apache.org/licenses/LICENSE-2.0 | 2.0 | 本文 |
| S51 | https://www.apache.org/licenses/GPL-compatibility.html | 現行 | 本文 |
| S52 | https://github.com/KhronosGroup/OpenXR-SDK-Source/blob/main/COPYING.adoc | main | 実物 |
| S53 | https://developercertificate.org/ | 1.1 | 本文 |
| S54 | https://www.khronos.org/conformance/adopters | 現行 | 本文 |
| S55 | https://dl.google.com/android/maven2/androidx/xr/scenecore/scenecore/1.0.1/scenecore-1.0.1.pom | 1.0.1（alphaは1.1.0-alpha03） | 実物 |
| S56 | https://developer.android.com/studio/terms | 現行 | 本文（3.4/3.5付近） |
| S57 | https://repo1.maven.org/maven2/com/meta/spatial/meta-spatial-sdk/ | 0.15.0、2026-11-03 | 実物（POM） |
| S58 | https://developer.meta.com/horizon/licenses/oculussdk/ | 発効 2022-10-25 | 本文（1.1〜1.3） |
| S59 | https://www.apple.com/legal/sla/docs/xcode.pdf | EA2002 | 本文（2.7） |
| S60 | https://www.vicon.com/software/datastream-sdk/ | 1.13 | 本文（ライセンス全文は未確認） |
| S61 | https://github.com/honojs/hono/blob/main/README.md | npm 5.0.5 (2026-12-22) | 本文 |
