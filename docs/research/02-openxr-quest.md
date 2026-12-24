# 02. OpenXR とネイティブ Meta Quest

- 確認日: 2026-12-24 (UTC)。実機・ビルド・シミュレーターの検証はしていない。以下はすべて「文書・ヘッダ・配布物の静的確認上は」の記述である。
- 基準版: OpenXR **1.1.65 (2026-10-16)** [S1][S2]。1.1.64 は欠番 [S2]。

## 結論（設計への含意）

| # | 判断材料 | 種別 |
|---|---|---|
| 1 | OpenXR は「公開APIの差」は吸収するが、「描画」と「アプリのUI」は吸収しない。描画は swapchain へアプリが行う。visionOS / RealityKit や Jetpack SceneCore のように OS 側がシーンを描く方式とは、共通化できる層が違う | 事実＋解釈 |
| 2 | **OpenXR の「没入アプリが画面を独占する」前提は 2026年に崩れた**。`XR_EXT_spatial_container`（1.1.63, 2026-09-01、批准済み）が有界ボリュームと没入の切替を標準化した [S2][S3]。ただし実装確認は Android XR（Spatial API Level 4以上、Full Space Managed のみ）だけで [S4]、Quest での対応は確認できない | 事実 |
| 3 | Khronos WG は retained mode の **System Rendering**（宣言的な状態を提出しOSが描画）と、XR状態を扱う **MCPブリッジ**を「検討中」と公表した [S5]。本構想の中核2点（宣言的な共通シーン、AI向けIF）と方向が重なる。独自仕様を固めすぎると後発の標準と競合する | 事実＋推測 |
| 4 | action system は「意図と手段の分離」の実績ある先例。ただし抽象化は **ボタン／軸／姿勢** の粒度で止まる。「掴む」「対象に注目する」はアプリかツールキットの仕事であり、フレームワークが価値を出せるのはその上の層 | 事実＋解釈 |
| 5 | Capability は真偽値1個では足りない。少なくとも「API有無」「この機器での対応」「権限」「現在有効か」「方式・制約値」を分ける（後述） | 解釈 |
| 6 | 共通アンカー・平面は `XR_EXT_spatial_entity` 系を第一候補にできる。Quest 3 / Android XR / PICO 4 Ultra の公開データに載る。ただし SteamVR / HTC / Monado には無く、メッシュ等は未普及 [S6] | 事実 |
| 7 | Quest 向けは「OpenXR直接（C/C++/Rust＋自前描画）」と「Meta Spatial SDK（Kotlin＋ECS＋描画込み）」の二択。後者は独自ライセンス、Horizon OS専用、左手系で、共通Coreの土台には不向き。Native Adapter の一つとしては有力 | 解釈 |
| 8 | CI で確実なのは、ビルド、`xr.xml` からの生成物差分、モック契約テスト。Monado の simulated＋null compositor によるヘッドレス実行は有望だが未検証。Meta XR Simulator はGPU付き Win/macOS 前提で考える | 解釈 |

**構想への反論材料**: Quest・Android XR・PICO・PC VR の間だけなら OpenXR と既存エンジン（Godot / Unity / StereoKit）で移植性の大半が既にある。Unity・Godot・StereoKit は `EXT_spatial_entity` 系、Godot は spatial container まで対応表に載る [S6]。独自性が残るのは「OpenXR非対応の visionOS / Web と、OpenXR系を同じアプリコードで跨ぐ」部分であり、OpenXRの薄いラッパーを作り直すことには価値が薄い。

## 1. 仕様の現況

- コアAPIは小さい（`xr.xml` 上、1.0で55コマンド、1.1の追加は実質1）。実際の機能差は拡張側にある。レジストリの有効な拡張は261で、うち EXT 46、KHR 29。残りはベンダー系（FB 41、META 34、ANDROID 27、BD 19 など）[S1]（件数は自前集計）。
- 2026年の仕様更新は1.1.57→1.1.65。WG自身の集計で新規55拡張、うち EXT 14＋KHR 1、ベンダー名前空間40 [S5]。**ベンダー拡張の増加速度は標準化より速い**ため、Adapterの保守費は継続的に発生する。
- WGの別資料では次版1.2の候補として手・身体追跡の統合、触覚・Spatial Entities拡張、複数アプリの3D合成が挙がる [S7]（検索抜粋のみ）。

## 2. 基本モデルと、共通化で揃えるべき差

| 項目 | OpenXR の規則 [S8] | フレームワークへの影響 |
|---|---|---|
| 座標系 | 右手系。基準空間は +Y上、+X右、−Z前。物理距離はメートル。姿勢は quaternion＋位置（スケールなし） | WebXR と同系統。Meta Spatial SDK は左手系・+Z前なので変換が必要 [S9] |
| 空間 | `XrSpace` は不透明ハンドル。座標は「どの空間を基準に、いつ」を指定して `xrLocateSpace` で得る。VIEW / LOCAL / LOCAL_FLOOR / STAGE 等 | 「世界座標が一つある」前提は不可。**Pose は必ず space と time を伴う型**にする |
| 有効性 | 位置・向きそれぞれに valid / tracked のフラグ | nullable な Pose 1個では情報が落ちる |
| 時刻 | `XrTime` は int64 ナノ秒。単調増加で壁時計ではない。OS時刻との変換は拡張 | 外部トラッキングとの融合には時計変換を明示する |
| 予測 | `xrWaitFrame` が `predictedDisplayTime` を返す。全段で同じ表示時刻を使うべき | シミュレーション時刻＝予測表示時刻。壁時計の読み取りは禁止する |
| フレーム | `xrWaitFrame → xrBeginFrame → 描画 → xrEndFrame(layers)`。`shouldRender=false` なら描画を省く | ランタイムがペースを決める。`requestAnimationFrame` 型のコールバックに写像できる |
| スレッド | 全関数は並行呼び出し可。ただし「外部同期」と指定された引数は呼び出し側が排他する。wait は begin/end と別スレッド可、wait同士の並行は不可 | Coreは単一論理スレッド、描画は別スレッドの分離が成立する。GC言語をフレーム経路に置く場合は要計測 |
| ライフサイクル | IDLE→READY→SYNCHRONIZED→VISIBLE→FOCUSED→（逆順）→STOPPING→IDLE / EXITING / LOSS_PENDING。遷移はランタイム主導のイベント | 「見えるが入力は来ない」（VISIBLE≠FOCUSED）を公開状態に残す |
| 描画 | Vulkan / GLES / D3D / Metal 等を拡張で束縛し、swapchain に描いて composition layer（projection / quad 等）を提出 | Core が描画APIを持つ必要はないが、**誰かが描画器を用意しないと箱1個も出ない** |
| 透過 | environment blend mode（OPAQUE / ADDITIVE / ALPHA_BLEND）を列挙して選ぶ。加算型ARでは黒が透明になる | 「背景に現実が見えるか」と「加算表示か」を別 capability にする |

### Spatial Container が変えること [S3][S10]

- セッションは有効中ずっと IDLE（＝実行中）で、可視・操作可能・閉鎖は**コンテナ単位**のイベントになる。`xrBeginSession` 等は使えずエラーを返す。
- コンテナの位置と大きさはシステムが決める。アプリの希望寸法は無視されうる。表示・bounds mode の変更要求は非同期で、**拒否されうる**。
- 原点はコンテナ中心で、世界固定ではない（ユーザーが動かす、追従させる）。bounded では箱の外がクリップされる。
- 仕様上、従来のOpenXRアプリは「immersive のコンテナ1個」とみなせる。
- 含意: 共通モデルの最上位は「アプリ＝1つの没入空間」ではなく **「アプリが0個以上の Presentation（bounded / immersive）を持ち、それぞれが状態・境界・ローカル空間を持つ」** が妥当。visionOS の volume / immersive space とも対応づけやすい（後者は推測。01/03系の担当文書と要照合）。
- 注意: Android 公式ガイドのC++例 [S4] は、1.1.65 ヘッダに無い型名（`XrSpatialContainerConfigurationSelfRenderingEXT`）と関数名（`xrRequestSpatialContainerVisibilityEXT`。ヘッダは `...VisibleEXT`）を使う。旧草案の名残の可能性があり、実装時はヘッダを正とする。

## 3. 入力: 「意図と手段の分離」の先例としての評価

仕組み [S8]: アプリは `menu_select` のような **action** を宣言し、テスト済みの機器ごとに interaction profile と suggested binding を提案する。ランタイムは提案を**ヒント**として扱い、利用者設定・アクセシビリティ・未知機器のために別の割当へ変えてよい。

| 観点 | 良い点 | 限界 |
|---|---|---|
| 意味の宣言 | action名、ローカライズ名、action set を先に登録し、OS側の再割当UIが使える | 意味は人間向けの文字列で、機械が解釈できる語彙ではない |
| 型 | bool / float / vector2 / pose / haptic。閾値やヒステリシスはランタイムの責任 | 「対象を掴む」「候補に注目」など対象を伴う意図は表現できない |
| 未知機器 | ランタイムが既知profileに見せかけて動かせる | `xrGetCurrentInteractionProfile` は実機の種類や接続有無を保証しない。**profile名での機能分岐は不可** |
| 固有機能 | `binding_modification` 等の拡張で追加可能 | profileごとの提案表が増え続ける（レジストリ上39 profile）[S1] |
| 時期 | — | action set は一度 attach すると変更不可。実行時の自由な action 追加には向かない |

- `XR_EXT_hand_interaction` は aim / grip / pinch / poke の4姿勢と、pinch / grasp / aim_activate の値・ready を定義する。4姿勢はコントローラー系 profile でも必須で、コントローラーを持つランタイムも hand profile を提供すべきとされる [S8]。**共通入力の下敷きとして最有力**。「pinch / grasp / 指差し確定」を手とコントローラーの両方から得られる。
- ただし視線＋pinchで遠くの物を選ぶ操作では、`XR_EXT_eye_gaze_interaction` がアプリへ生の視線姿勢を渡す。visionOS のように「OSが注視対象を決め、アプリには確定後だけ通知する」方式とは**プライバシー境界が逆**である。共通 `gaze` API を姿勢として定義すると visionOS で実装不能になる（visionOS側は別担当の結果と照合）。
- 視線対応は機器差が大きい。Quest では公開データ上 Quest Pro のみ `eye_gaze_interaction` あり、Quest 3 / 3S はなし [S6]。Meta VR Glasses（Horizon OS、2027年春予定）は視線＋手が主入力で、コントローラーは任意 [S11]。

**提案**: 三層に分ける。(a) 意図 `Select/Grab/Move(target)`、(b) 操作方式 `near-pinch / ray / gaze+pinch / OS提供ジェスチャー`、(c) profile と binding。OpenXR adapter は (c) を生成し、(b) の当たり判定を自前で持つ。OSが当たり判定を持つ環境では (b) を OS に委ねる。結果には必ず「どの方式で成立したか」を添える。OpenXR の設計から借りるべき点は「割当はヒント」「テスト済み機器の明示」「OSの再割当を尊重」の3つ。

## 4. 環境理解・アンカー・passthrough

### Spatial Entities [S8]
`XR_EXT_spatial_entity` は環境側の情報を **Entity-Component** で表す。capability（plane / marker / anchor / image / mesh / object）を列挙し、capability ごとの component と feature も列挙してから context を**非同期**に作る。発見は snapshot 単位。コントローラーや視線は対象外と明記される。

- 「能力を列挙→構成→部分的に有効化」という形は、本構想の Capability System の参照設計に適する。
- 永続化は `spatial_persistence`（取得）と `_operations`（保存・削除）に分かれる。クロスデバイス共有は EXT に無く、Meta / Android / PICO の各ベンダー拡張。
- 旧系統は整理が進む。`XR_EXT_plane_detection` は `EXT_spatial_plane_tracking` により非推奨、`XR_ANDROID_trackables` も EXT 群により非推奨。一方 `XR_FB_spatial_entity` / `XR_FB_scene` に非推奨指定は無い [S1]。
- 半透過: コアの blend mode が共通手段で、`XR_FB_passthrough`（レイヤー、スタイル、投影）や `XR_HTC_passthrough` は固有手段。FB版は PICO 4 Ultra / Swan の対応表にも載る [S6]。「背景透過」を共通、「部分透過・色変換」を拡張に置くのが妥当。

### 対応差（Khronos OpenXR-Inventory 2026-12-14 時点 [S6]）

| 拡張 | Quest 3/3S | Android XR (Galaxy XR) | PICO 4 Ultra / Swan | HTC Focus 3 | SteamVR (Win/Linux/Frame) | Monado Linux |
|---|---|---|---|---|---|---|
| EXT_hand_tracking | ○ | ○ | ○ | ○ | ○ | ○ |
| EXT_hand_interaction | ○ | ○ | ○ | — | ○ | —（※1） |
| EXT_eye_gaze_interaction | —（Pro ○） | ○ | ○ | ○ | ○ | —（※1） |
| EXT_spatial_entity / anchor | ○ | ○ | ○ | — | — | — |
| EXT_spatial_plane_tracking | ○ | ○ | ○ | — | — | — |
| EXT_spatial_persistence | ○ | ○ | ○ | — | — | — |
| EXT_spatial_mesh_tracking | — | —（※2） | — | — | — | — |
| EXT_spatial_container | — | —（※2） | — | — | — | — |
| FB_passthrough | ○ | — | ○ | —（HTC版） | — | —（※1） |
| ALPHA_BLEND | ○ | ○ | ○ | — | Frameのみ ○ | 機器依存 |

○は「公開表に記載あり」の意味で、品質・権限取得・機器状態は保証しない。Quest の行はランタイム 205.206.0 で採取。
※1 Monado の main ソースには対応コードがある [S12] が、有効化は機器とビルド条件による。
※2 Android 公式一覧では Spatial API Level 4 で対応 [S13]。Inventory の表が古いと読める。**二次表だけで判定しない例**。

### 適合性（conformance）
Khronos の一覧に Quest 3 / 3S（2026-01-18、1.0と1.1）、PICO Project Swan（2026-04-10）、Android XR "Aura"（2026-09-12）等が載る [S14]。Monado は Linux の simulated device のみ正式適合 [S6]。Inventory 上、SteamVR (Steam Frame / Linux) には適合提出番号の記載が無い。適合はコアと宣言済み拡張の試験であり、**同じ拡張が使えることも、同じ操作感も意味しない**。

### visionOS
適合製品一覧にも公開ランタイム表にも Apple のランタイムは無い。あるのは NVIDIA CloudXR による Vision Pro への**ストリーミング**だけ [S14]。visionOS 上でネイティブ動作するOpenXRランタイムは確認できず、OpenXRをCoreの共通基盤に据えると visionOS は原理的に外れる。

## 5. 能力の列挙で区別すべき段階

1. **API有無**: `xrEnumerateInstanceExtensionProperties`（インスタンス作成前）。API layer の差し替えで結果は変わりうる [S8]。
2. **この機器での対応**: `xrGetSystemProperties` に構造体を連鎖（例 `supportsHandTracking`、`supportsBounded`）。Google は「ランタイムが対応しても現在のハードでは使えない」問題のため `XR_ANDROID_enumerate_system_extension_properties` と**変更イベント**を別途用意した [S15]。つまり起動時の1回判定では不足する。
3. **OS権限**: Quest は `com.oculus.permission.*`、Android XR は `android.permission.HAND_TRACKING` 等と名前が違う [S9][S13]。統一名 `org.khronos.openxr.permission.ACCESS_DETAILED_HAND_DATA`（1.1.65）が批准されたが、実装の普及は未確認 [S2]。`hand_interaction` はこの権限の対象外 [S8]。**関節データより pinch/grasp を先に使えば権限要求を減らせる**可能性がある。
4. **現在の状態**: action の `isActive`、位置の valid / tracked、周辺機器の接続。
5. **制約値**: 上限数、対応 blend mode、更新頻度。

加えて Meta はアプリの**ビルド時OpenXR版**で挙動を切り替える。例: 1.1.54以降向けビルドで STAGE 姿勢を修正 [S16]。Adapterは `apiVersion` を依存の一部として固定し、版上げを挙動変更として試験する必要がある。

## 6. xr.xml とコード生成

- `xr.xml`（約1.95MB）は型・コマンド・成功/失敗コード・ハンドル親子関係・拡張の依存/非推奨・**interaction profile の全 component** を機械可読で持ち、RELAX NG と Schematron で検査される [S1]。ヘッダ、リフレクション用ヘッダ、仕様書の一部、loader / validation layer のコードがここから生成される。
- 先例: Rust の `openxrs` は独自ジェネレーター（約2,400行）で `sys` 約24,800行と高水準層の一部を生成する。それでも**安全で使いやすいAPIは手書き**（action、session、swapchain、hand_tracker 等）[S17]。
- 含意: 「定義→生成」は低水準の束縛、capability表、profile別 binding 表、対応表、契約テストの雛形には有効。非同期・寿命・スレッド・意味の差は生成できない。自前の定義ファイルにも検査スキーマ、`deprecatedby`、`depends`、出典版を最初から持たせるとよい。
- ライセンス: `xr.xml` とヘッダは SPDX `Apache-2.0 OR MIT`、仕様本文は CC-BY-4.0 [S1]。生成利用に障害は見当たらない（法的助言ではない）。

### 言語バインディング

| 言語 | 状況 |
|---|---|
| C / C++ | 公式ヘッダとloader。Maven `org.khronos.openxr:openxr_loader_for_android` 1.1.65（2026-10-16）[S18]。C++ラッパー OpenXR-Hpp は稼働中 |
| Rust | `openxr` 0.23.0 / `openxr-sys` 0.15.0、MIT/Apache。ヘッダ版は **1.1.58** で本家より遅れる。spatial entities は sys 層と拡張関数表まで、安全なラッパーは無い。CIで Android arm64 をビルド。crates上の自己申告は `maintenance = experimental` [S17] |
| C# | Silk.NET.OpenXR 2.23.0 [S19]、StereoKit（自前束縛） |
| Kotlin / Swift | 公式バインディングは確認できず。Kotlin は JNI、Swift は C import が必要（Apple 端末にはそもそもランタイムが無い） |

## 7. ネイティブ Meta Quest

### OpenXR 直接
- Quest では Khronos 標準 loader を使う。独自 loader は不要と明記 [S20]。つまり**公開済み拡張だけなら Khronos ヘッダ＋標準loaderで足り、Meta SDK への依存を避けられる**（解釈）。
- `Meta-OpenXR-SDK` は v85（2026-02、OpenXR 1.1.53基準）。中身は実験的・先行ヘッダと試料 [S16]。Khronos 側に昇格した拡張はそちらを使う。

### Meta Spatial SDK

| 項目 | 内容 |
|---|---|
| 版 | **0.15.0**（Maven 2026-11-03 公開、リリースノート 10-28）[S18][S21]。1.0未満で、0.15でも階層スケール既定変更、物理を Bullet→Jolt、旧API削除と破壊的変更がある |
| 形 | Kotlin の Android ライブラリ。ECS（Entity / Component / System）、glTF・PBR・物理、Compose パネル、2Dパネルと没入のハイブリッド [S22] |
| 対象 | Horizon OS。試料の宣言は Quest 2 / Pro / 3、minSdk相当は Horizon OS 69、arm64-v8a のみ [S9][S18] |
| OpenXR関係 | AAR に `libopenxr_loader.so` を同梱し、バイナリ内の拡張名は FB/META 系中心（`EXT_spatial_*` は見当たらない）。`Scene` クラスは `getOpenXrInstanceHandle` / `getOpenXrSessionHandle` を公開 [S18]。**固有機能へ降りる脱出口の先例** |
| 座標 | 左手系、+Z前、メートル [S9]。OpenXRとは Z 反転の変換が要る |
| AI向け | 試料リポジトリに AGENTS.md、MCP設定、CLIが置かれ、文書は `llms.txt` を提供 [S9]。AI向けIFだけでは差別化にならない |

評価: 「小さな箱を掴む」ネイティブ比較実装には最短に見える（描画・掴み操作込み）。ただし比較時に OpenXR 直接実装と混ぜないこと。描画器込みか否かでコード量の意味が変わる。

（Meta Wearables Device Access Toolkit は別文書の担当。Horizon OS / OpenXR とは別系統として扱う。）

### ライセンス・再配布

| 対象 | 条件 | OSS本体での扱い |
|---|---|---|
| OpenXR SDK / loader / xr.xml | Apache-2.0 系 [S1] | 依存・同梱とも可能と読める |
| Meta-OpenXR-SDK（先行ヘッダ含む） | Oculus / Meta Platform Technologies SDK License [S16] | **ヘッダをコピーしない** |
| Meta Spatial SDK (AAR) | 同上、2022-10-25版（AAR同梱のLICENSEで確認）[S18] | リポジトリに同梱せず、任意モジュールから Gradle 依存で参照 |
| Spatial SDK Samples | MIT [S9] | 参照可。依存先SDKは別条件 |
| Monado | BSL-1.0 [S12] | テスト用途に障害は見当たらない |

MPT License の要点 [S18]: 取消可能・サブライセンス不可。原則 **MPT承認製品向けアプリ**に限定（文書が明示的に広い利用を認める場合を除く）。SDKの改変・リバースエンジニアリング禁止。**SDKがOSSライセンスに服する形での利用・再配布を禁止**。組込み用ライブラリはアプリの一部として配布可。定義上 engine / tool も "Application" に含まれるが、OSSフレームワークからの依存がどこまで許されるかは条文だけでは確定しない。

## 8. テストと CI

| 手段 | 内容 | CI適性 |
|---|---|---|
| Androidビルド | Khronos は ubuntu runner で loader AAR と hello_xr APK を生成 [S1]。openxrs も Android arm64 をビルド [S17]。Meta試料は AGP 8.11.1 / JDK 17 / Gradle 9.4.1 [S9] | **可**（ビルドのみ）。Spatial SDK のシーン書出しには Meta Spatial Editor のCLIが別途必要（Linux版あり）[S21] |
| Monado | `SIMULATED_ENABLE` の仮想HMD、`XRT_COMPOSITOR_NULL`。null compositor は Mesa ソフトウェア Vulkan を使うCI用と変更履歴に明記 [S12]。描画なし接続は `XR_MND_headless` | **有望**。session・frame loop・拡張列挙・空間の検証向け。手で掴む入力の再現方法は要検証。`EXT_spatial_*` は無い |
| Meta XR Simulator | 210.0（2026-12-23）。Windows / macOS。Vulkan・D3D・Metal対応で **GLES非対応**。Android層もOSイメージも無い API水準の模擬 [S23][S24]。VRS記録の再生で自動試験、合否はCI側が判定 [S25] | 条件付き。207.0でCLI経由のヘッドレス利用に言及があるが、Linux・GPUなしrunnerでの可否は未確認 [S24] |
| OpenXR-CTS | ランタイムの適合試験 | アプリやフレームワークの試験には使えない。契約テストの構成の参考 |
| 実機 | Quest / Android XR | 掴みやすさ、遅延、熱、passthrough、権限UI、アンカー復元は代替不能 |

推奨順: ①生成物差分＋モックruntimeの契約テスト → ②Androidビルド → ③Monado headless（非必須ジョブから） → ④Simulator の手動または self-hosted → ⑤実機チェックリスト。

## 9. 共通化できる／しにくい（本担当範囲の暫定）

| 共通に置ける | 適応が必要 | 固有のまま残す |
|---|---|---|
| Pose＋space＋time、予測時刻、可視/操作可能状態、背景透過の有無、pinch/grasp相当の意図、アンカー作成・復元（非同期・失敗あり） | 没入/有界、視線（姿勢 or OSホバー）、平面の意味ラベル、手の関節、権限、触覚 | 部分passthrough、環境深度、microgesture、身体/表情追跡、共有アンカー、foveation、composition layer、Spatial SDK のパネル |

## 未確認・要実機検証

- Quest での `XR_EXT_spatial_entity` 系の実挙動（権限、復元率、FB系との併用可否）。Inventory の記載のみで、Meta公式の説明は見つけられなかった。
- Horizon OS の `XR_EXT_spatial_container` 対応予定。Khronos発表でMetaは賛意を示したが時期の明言は確認できない [S10]。
- PICO OS 6 が共有空間で OpenXR 標準コンテナを実装済みか。二次報道は独自の Spatial Engine / Spatial SDK に触れるのみ（検索抜粋のみ）。
- Monado の null compositor＋simulated device が GitHub Actions 標準runnerで動くか。手入力の注入手段も含む。
- Meta XR Simulator の Linux / GPUなし動作、利用条件の本文。
- MPT License 下のSDKへ、Apache/MITのOSSアダプターが任意依存する形の可否。必要なら専門家に確認。
- Spatial SDK の `getOpenXr*Handle` を使った拡張追加時の制約（有効化済み拡張、スレッド、寿命）。
- System Rendering と MCPブリッジは「検討」段階で、採否・時期とも未定。
- `XR_ANDROID_enumerate_system_extension_properties` は Google の文書にあるが、確認した `xr.xml` 1.1.65 には見当たらない。
- Rust / Kotlin / C++ のフレーム経路性能差は未計測。

## 出典

確認日はすべて 2026-12-24。

| 番号 | URL | 版・更新日 | 取得方法 |
|---|---|---|---|
| S1 | https://github.com/KhronosGroup/OpenXR-SDK-Source （および OpenXR-SDK） | 1.1.65、commit b9f4d0e / 85a3937 (2026-12-23) | clone、ヘッダ・xr.xml・CI・COPYING 本文確認、集計は自前 |
| S2 | https://github.com/KhronosGroup/OpenXR-Docs/blob/main/CHANGELOG.Docs.md | commit 18ebc03 (2026-10-16) | clone、本文確認 |
| S3 | OpenXR-Docs `ext_spatial_container.adoc` / `ext_spatial_container_self_rendering.adoc` | rev.1、2026-08-06 | clone、本文確認 |
| S4 | https://developer.android.com/develop/xr/openxr/spatial-containers | 更新日表示なし | 本文確認 |
| S5 | https://www.khronos.org/assets/uploads/developers/presentations/OpenXR_BOF_SIGGRAPH_Asia_Kuala_Lumpur_Dec26_1.pdf | 2026-12-01 | PDFのテキスト抽出で本文確認 |
| S6 | https://github.com/KhronosGroup/OpenXR-Inventory | commit 578eed5 (2026-12-14)、有志保守 | clone、JSON確認 |
| S7 | https://www.khronos.org/developers/linkto/openxr-from-xr-portability-to-spatial-computing-platform-slides | 2026 | **検索抜粋のみ** |
| S8 | OpenXR-Docs `fundamentals` / `spaces` / `session` / `input` / `rendering` / `instance` / `ext_hand_interaction` / `ext_spatial_entity` / `ext_aosp_hand_tracking_permission` 各 adoc | 1.1.65 | clone、該当節を本文確認（状態遷移の全体と永続化の細部は通読していない） |
| S9 | https://github.com/meta-quest/Meta-Spatial-SDK-Samples （座標系は https://developers.meta.com/vr/documentation/spatial-sdk/spatial-sdk-scene/ ） | commit 4f0baa3 (2026-12-18) | clone 本文確認。座標系のみ**検索抜粋のみ** |
| S10 | https://www.khronos.org/blog/openxr-spatial-containers | 2026-10-19 | WebFetch の要約で確認 |
| S11 | https://developers.meta.com/vr/discover/meta-vr-glasses/ | 日付表示なし | WebFetch の要約で確認 |
| S12 | https://gitlab.freedesktop.org/monado/monado | main 7016022 (2026-12-24)、安定版 25.1.0 (2025-12-09) | clone、ソース・変更履歴確認 |
| S13 | https://developer.android.com/develop/xr/openxr/extensions | 更新日表示なし | 本文確認 |
| S14 | https://www.khronos.org/conformance/adopters/conformant-products/openxr | 最新掲載 2026-12-03 | WebFetch の要約で確認（2025–2026年分） |
| S15 | https://developer.android.com/develop/xr/openxr/extensions/XR_ANDROID_enumerate_system_extension_properties | rev.1、2026-03-17 | 本文確認 |
| S16 | https://github.com/meta-quest/Meta-OpenXR-SDK 、 https://developers.meta.com/vr/downloads/package/oculus-openxr-mobile-sdk/ | v85 (2026-02) | clone 本文確認／挙動変更は WebFetch の要約 |
| S17 | https://github.com/Ralith/openxrs 、 https://index.crates.io/op/en/openxr | 0.23.0、commit 8da9f5d (2026-12-14) | clone、索引確認 |
| S18 | https://repo1.maven.org/maven2/com/meta/spatial/meta-spatial-sdk/0.15.0/ 、 https://repo1.maven.org/maven2/org/khronos/openxr/openxr_loader_for_android/ | 0.15.0 (2026-11-03) / 1.1.65 (2026-10-16) | POM・AAR内のLICENSE、クラス名、公開文字列を確認（実行・逆コンパイルなし） |
| S19 | https://www.nuget.org/packages/Silk.NET.OpenXR | 2.23.0 | NuGet 索引で確認 |
| S20 | https://developers.meta.com/vr/documentation/native/android/mobile-openxr/ | 2025-01-23 | WebFetch の要約で確認（記載loaderは1.0.34で古い） |
| S21 | https://developers.meta.com/vr/documentation/spatial-sdk/release-notes | 0.15.0 (2026-10-28) | WebFetch の要約＋検索抜粋 |
| S22 | https://developers.meta.com/vr/documentation/spatial-sdk/spatial-sdk-overview | 2026-11-20 | WebFetch の要約で確認 |
| S23 | https://developers.meta.com/vr/documentation/native/xrsim-intro/ | 2026-11-02 | WebFetch の要約で確認 |
| S24 | https://developers.meta.com/vr/downloads/package/meta-xr-simulator-mac-arm/210.0/ （および 207.0） | 210.0 (2026-12-23) / 207.0 (2026-09-24) | WebFetch の要約で確認 |
| S25 | https://developers.meta.com/vr/documentation/native/xrsim-native-automated-testing/ | 2026-09-03 | WebFetch の要約で確認 |
