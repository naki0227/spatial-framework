# 09 相互レビュー: 矛盾・論理・抽象の漏れ

確認日: 2026-12-24 (UTC)。対象は 01〜07（08は対象外）。文書・配布ソース・仕様の確認のみで、ビルドと実機検証はしていない。[R*] は本書末尾の出典。**[判断]** は本レビューの意見。

## 結論（設計への含意）

1. **共通意図は `grabbable(entity, 制約)` の事前宣言にする。** 07 §4・§8の `grab.started → attach` は、OSが掴みを所有する環境では成立しない。OSはアプリの応答を待たずに物体を動かし始めるからである（§3）。
2. **07がReact Native（RN）を外した根拠は成り立たない。** visionOS版は `@reactvision/react-native-visionos` 0.88.3（2026-11-16）が継続中で [R7]、06も記載している。ホスト方式は再比較が必要。
3. **推す案は段階型。** 先に契約・記録・適合テスト（06のF案）、次にTypeScriptの薄いCore、ネイティブのホストはRNの新アーキテクチャ用モジュールを既定候補にする。Hermesの自前埋込とRust Coreは、逆転条件を満たした時だけ選ぶ（§2）。
4. **最も安い反証は、何も作らずにできる。** ViroReactは5環境で `onDrag` を同じTSコードから扱え、WebSpatialにも `BoxEntity` とドラッグイベントがある [R6][R8]。同じ箱アプリを先に書き、差が出ないなら独自フレームワークをやめる。
5. **既定値だけで結果が逆になる。** visionOSの既定は離すと元の位置へ戻る `reset` [R2]、SceneCoreの既定は距離で大きさが変わる `scaleInZ=true` [R3]。01〜07は前者を見落としている。
6. **最小の2環境は WebXR × Jetpack SceneCore**（Macと実機が未確保の場合）。Macを使えるなら WebXR × visionOS のほうが反証力は高い（§4）。

## 1. 文書間の矛盾・不一致・片方だけが知る事実

### 1.1 裁定したもの

| # | 食い違い | 裁定 | 影響 |
|---|---|---|---|
| 1 | 07: visionOS版RNは0.79.6で停止、ゆえに不採用。06: ReactVisionが0.88系を維持 | **06が正しい** [R7]。07はCallstack版だけを見た。ただし新forkの初公開は2026-09-08で、実績は約3か月半 | 07 §1.3のRN却下を取り消し、再評価する |
| 2 | 04 A-2: OpenXRアプリはFull Space unmanaged。02: spatial containerはFull Space Managedのみ | **両方正しいが、04は不完全**。従来型はunmanaged、spatial containerはOpenXRでもmanagedが必須 [R9] | 「OpenXR = unmanaged」と実装に固定しない |
| 3 | 06: Apple製Godotプラグインの所在・ライセンス不明、Godotは自前描画。03: GodotRealityKit（MIT）がVolumeへ変換 | 03が具体的（03 S27）。本レビューではリポジトリを再取得していない | 06 §4の「OS描画へ委譲するOSSが無い」は、**visionOSとAndroid XRの両方**に限れば残るが、差は06の記述より狭い |
| 4 | 01: WebSpatialはvisionOSとPICO OS 6を扱う。07: 他環境はcoming soon | 公式の対応一覧は**visionOSだけ**。coming soonはJSAR（Rokid等）とIRIS OS。PICOはCLIに起動手順があるのみ [R8] | 「PICO対応済み」と書かず「CLIに経路あり」とする |
| 5 | 06: WebSpatialは「掴む等の世界中心操作は弱い」 | 半分だけ正しい。`BoxEntity` と drag / rotate / magnify はある。`ManipulationComponent` は使っておらず、`position` への反映はJS側 [R8] | 持ち替えと慣性が無く、JS往復の遅延が残る。**貢献候補が具体的になる** |
| 6 | 06: Flutterは `flutter_xr` のみ。04: `xr_kit`、`flutter3d_openxr` もある | 04が広い（本レビューでは再確認せず） | 06の競合表へ追加し、`flutter3d_openxr` は別途精査 |
| 7 | 06: Lens Studioは「Snap OS専用の別世界」。04: SPECSブラウザはWebXRに対応 | 矛盾ではなく対象が違う。SPECSには**WebXR経由なら届く** | 06だけを読むと対応先を1つ落とす |
| 8 | 06: Meta Spatial SDKのライセンス未確認。02・07: 独自契約と確認済み | 02・07を採用 | OSS本体に同梱しない |
| 9 | 03 §6: 右手系Y-upは一般知識で未確認。02・04は仕様で確認済み | ARKit（iOS向け文書）は右手系・Y上・Zが手前と明記 [R5]。visionOSのRealityKitに同じ明文は未発見 | 正規座標は右手系Y-up・mでよい。軸の適合テストを必須にする |

### 1.2 用語と状態数の不一致

| 概念 | 現状 | 統一案 [判断] |
|---|---|---|
| 掴みの事象 | 03 `onGrabStart/onMoved/onReleased`、04 開始/更新/終了/取消、07 `grab.started/moved/ended`。**03と07には取消がない** | `grab.began / updated / finished(reason)`。終端は1種類にし、理由で分ける |
| 能力 | 02は5段階、03は場面・権限・entitlement・実機・OS版、04は3軸＋変化ストリーム、07は `supports()` と対応状況3値、06が参照するWebSpatialはセッション中不変 | **2つに分ける**。静的な対応表（ビルド時）と、実行時の `unsupported / needsPermission / unavailable(理由) / available(制約)`。後者は購読できる。段階を増やすより理由コードを増やす |
| 検証段階 | 05 `simulated/emulated/device-verified`、06 宣言/模擬/実機、07 `verified/documented/unsupported` | 05の3語＋`documented` を検証軸、対応可否を別軸にする。07の3値は2軸が混ざっている |
| テスト判定 | 05 `pass/fail/unsupported/not_run` | このまま採用 |
| 時刻 | 01 ms、02 `XrTime` ns、03 予測時刻が2種類、04 `uptimeMillis`、05 整数ns＋時計ID | 05に寄せる。ただし**掴みイベントには時刻がない環境がある**（§3）。`time.origin: platform｜adapter-received` を付ける |
| 視線 | 02はOpenXRの生の視線姿勢、01・03・04は開始時のrayか非開示 | 共通語彙から `gaze` の姿勢を外す。Android XR内でもSceneCoreの視線由来入力はhoverを送らず [R3]、OpenXR拡張は姿勢を渡す。**OSではなくAPI経路で分かれる** |

### 1.3 推奨同士の衝突

- **製品の範囲**: 06は「フレームワークを名乗らず、意味層＋契約＋テスト」。07はJSエンジンの埋込ホストまで持つ。後者は前者の撤退条件（保守量）を最初から悪化させる。
- **比較対象**: 06はViroとGodotを必須とするが、07 §8のPoC計画には両方ともない。07の順序だけで進めると、最も強い反証を通らない。
- **Core言語**: 03はRustとSwiftの実測比較、07はTSを推す。両者は別の前提（ネイティブ利用者向けか、同一アプリコードか）に立つ。利用者の目標は後者なので、03の比較は最初の必須作業ではない。
- **開始環境**: 07はWeb→visionOS、03はvisionOSネイティブを基準、05はフェイクから。Mac未確保なら07の2番目で止まる。

## 2. 結論の論理の検証

### 2.1 根拠を超えている箇所

| 主張 | 実際に言えること |
|---|---|
| 07「Hermesの配布物にxros sliceがある→自前移植しなくてよいのが決定的」 | ライブラリが在るだけ。ホスト（イベントループ、タイマー、例外位置、デバッグ、開発時の再読込、バンドル）は別作業。07自身も埋込ビルド・起動・審査を未確認とする |
| 07「JS実行のp99が予算の10%超ならRustへ」 | 10%の根拠がない。意図だけを渡す設計ならJSはほぼ動かず、**この条件は発火しにくい**。逆転条件として弱い |
| 07「5倍遅ければ約7割」 | x86上のQuickJSからの仮定の計算。Hermes・ARMの証拠ではない |
| 06「Viroの約36万行 = 5環境を自前描画で支える費用」 | 機能範囲がはるかに広い製品の行数。箱1個の層の費用は推定できない |
| 06「意味層なら既存OSSに採用される可能性がある」 | 採用側の意向を示す証拠はない |
| 02・06「OSS共通の適合テストは見当たらない」 | 不在は価値の証拠ではない。需要がないだけかもしれない。需要は論点外としても、**自分の2アダプターで不具合を見つけた数**で価値を測るべき |
| 03・07「追従をCoreに通すと1フレーム遅れる」 | 推測と明記済み。ただし設計の主柱なので、早期に計測する |

### 2.2 候補の比較 [判断]

◎○△×は5基準での相対評価。「同一コード」は利用者の目標（OS差を意識しない）に対する達成度。

| 案 | 個人+AIの保守 | 軽さ | 同一コード | 固有機能 | 最も強い反論 |
|---|---|---|---|---|---|
| A. TS + Hermes自前埋込 | × OSごとにJSホストを所有 | ○ | ◎ | ○ | RNの基盤部分を作り直す。差別化にならない保守だけが増える |
| B. Rust Core | △ 3系統の配布 | ◎ | △ アプリもRustなら可、そうでなければ各言語 | ○ | 共有する論理は掴みの状態遷移程度。Rustで守る中身がまだない |
| C. スキーマ＋適合テストのみ | ◎ | ◎ | **×** アプリはOSの数だけ書く | ◎ | 利用者の第一目標を定義上満たさない。単独では終点にならない |
| D. RNモジュール（TurboModule / Fabric） | ○ ホスト・道具・コード生成を借りる | △ RN一式 | ◎ | ○ 既存のネイティブ部品も使える | visionOSは競合Viroの開発元1社のforkに依存する |
| E. WebSpatial / Viroへ貢献 | ◎ | ○ / × | ○ | △ 各製品の方針に従う | 受入れは相手次第。Viroは自前描画、WebSpatialはWebView前提 |
| F. Webだけ（WebXR + WebSpatial） | ◎ 自作シェルなし | ◎ | ○ TSの内側で分岐 | × SceneCore等に届かない | 01〜07が個別にしか扱わず**組合せとして見落とした案**。visionOSの共有空間もQuestも、自作ネイティブなしで届く |

補足事実:

- DでExpo Modules APIを使う案は注意が要る。`expo-modules-core` 58.2.4 のpodspecが宣言する対象はiOS・macOS・tvOSで、**visionOSがない** [R7]。Viroは設定プラグインでExpoに対応しているが、任意のExpo moduleがvisionOSで動く証拠ではない。RN標準のTurboModule / Fabricを使う。
- fork版RNのvisionOSは既製バイナリがなく、ソースからビルドする [R7]。CI時間とMacが要る。
- RNからSceneCoreを使う実例は04・本レビューとも未発見。Androidモジュールとして原理上は可能だが未検証。
- 「Honoのような軽さ」はネイティブではどの案でも言えない。**CoreのnpmパッケージをRN非依存**にし、Web利用者にRNを負わせない範囲で守る。

### 2.3 最も反証に強い案

**C → D の段階案**を推す [判断]。

1. `spec/`、意図レベルの記録、適合テストを先に作る。失敗してもViro・WebSpatial・自作のどれにも転用できる。
2. CoreはDOM・RN・エンジンに依存しないTS。07 §4の狭い境界（`init / dispatch / sample`）はそのまま使う。
3. ネイティブのホストはRNモジュールを既定候補にする。PoC用の使い捨てホスト（visionOSのJavaScriptCore等）は許すが、それを製品方針の証拠にしない。
4. Rustは導入しない。

| 逆転先 | 条件 |
|---|---|
| E Viroへ貢献 | Viro版の箱アプリが、変更課題を含めてOS分岐ゼロで済み、欠ける固有機能が利用者にとって不要と判断できる |
| E WebSpatialへ貢献 / F | JS往復のドラッグ追従が実機で許容でき、Android XRの共有空間が不要。最小の貢献は「`ManipulationComponent` を宣言で使えるようにする」 |
| A 自前埋込 | fork版RNが現行RNから2マイナー以上遅れて止まる、**または**RN導入の増分が目標アプリで許容できない。かつホスト部分を測り、小さく保てると確認できた |
| B Rust | Swift / Kotlinのネイティブアプリから直接使う需要が目標に加わる。または、高頻度の共通計算（外部追跡の融合、独自ジェスチャー）がCoreに必要になる |
| Cで止める | 宣言→OS実行の間で漏れが多く、アプリの大半がOS別になる |

**過剰設計として後回しにするもの**: Swift/Kotlinの同時コード生成（アダプターが2つになるまで手書きでよい）、MCAP、外部トラッキングの契約実装、MCPサーバー、`constrain` 等の宣言DSL、汎用ECS、2D型グラスのプロファイル。いずれも箱1個の仮説検証に不要。

## 3. 「箱を掴んで運ぶ」の対応表

| 観点 | visionOS `ManipulationComponent` [R1][R2] | SceneCore `MovableComponent` 1.0.1 [R3] | OpenXR `hand_interaction` [R4] | WebXR [R5] |
|---|---|---|---|---|
| 当たり判定・開始 | OS。`WillBegin` | OS。物体の外枠に付く**移動用の装飾**を指してドラッグ。`onMoveStart` | **アプリ**。pinch / grasp / aim_activateの値としきい値から作る | **アプリ**。`selectstart` 時に `targetRaySpace` で判定 |
| 更新 | `DidUpdateTransform`（反復） | `onMoveUpdate`、親基準のPoseとscale | 毎フレーム、アプリが姿勢を問い合わせる | 毎フレーム、アプリが `gripSpace` 等を問い合わせる |
| 終了 | `WillRelease`（指が離れる）→ `WillEnd`（**静止位置に着く**）の2段階 | `onMoveEnd` の1段階 | 値の低下をアプリが判定 | `select` の後に `selectend` |
| 取消 | `WillRelease.wasCancelled` | **区別なし**（START / ONGOING / ENDのみ）。低水準の `InteractableComponent` にはCANCELがある | 専用イベントなし。セッションが焦点を失うと `isActive=false` | `select` を伴わない `selectend` |
| 追跡喪失 | 専用の理由は文書に見当たらない | 同左 | `ready_ext=false` なら値は**必ず0**。readyを見ないと「離した」と誤認する | 入力源の切断でも `selectend`。pose取得は `null` や推定位置もある |
| 操作中のtransform所有者 | OSが直接書く。独自の変換は子entityに置くよう案内 | System: ライブラリが書く。Custom: 提案だけ受け、アプリが書く | アプリ | アプリ |
| 離した後 | **既定は `reset`（元の位置へ戻る）**。運ぶには `stay` が必要 | その場。Anchorableは**親が変わりうる** | アプリ次第 | アプリ次第 |
| 座標 | entityの親基準。`pivotPoint` の説明は、イベントにより空間が異なる | 親基準のPose、rayはactivity space | 指定した `XrSpace` と時刻 | 指定した `XRReferenceSpace` |
| 時刻 | イベント項目に**見当たらない** | 移動イベントに**ない**（入力イベントには `uptimeMillis`） | 予測表示時刻あり | フレーム時刻あり |
| 回転 | 片手・両手で可。`none / unconstrained` で切替 | 文書上は移動が主。Poseに回転を含む。抑止する引数はない | アプリが実装 | アプリが実装 |
| 拡縮 | 両手で可。切替可 | `scaleInZ` は**距離に応じた自動拡縮**で、両手拡縮とは別物 | アプリが実装 | アプリが実装 |
| 両手・持ち替え | OS提供。`DidHandOff` | 移動イベントに**手の識別がない** | アプリが実装 | アプリが実装 |
| 使った手・方式 | `inputDeviceSet`（左右、直接/間接つまみ、ポインタ） | rayだけ | 左右のaction pathから分かる | `handedness`、`targetRayMode` |
| 視覚・音 | ホバー効果、効果音をOSが提供 | 移動用の装飾をOSが描く | すべて自作 | すべて自作。visionOSでは注視ホバー不可（01） |
| 権限 | 記載なし。不要と解釈（03、未確認） | 手追跡権限の記載なし（04） | 詳細な手データ権限の対象外（02） | 没入開始に利用者操作。手の関節は別許可 |

### 3.1 共通契約として保証できること [判断]

1. `grabbable` を**事前に**宣言する。必須は移動だけ。回転・拡縮・持ち替えは任意能力として、実際に有効になったものを返す。
2. 1物体につき同時に1つの掴み。`began` 1回、`updated` 0回以上、`finished` 1回。順序と回数はアダプターが整える。
3. `finished` で最終Pose（親空間、m、剛体Poseとscaleは分離）を返す。発火は**静止後**とし、離した瞬間は任意の `releasing` で別に知らせる。
4. 掴み中のtransformはアダプターの所有。アプリからの書込みは黙って捨てず、診断を返すか掴みを終わらせる。
5. 終了理由は `released / cancelled / lost / unknown`。SceneCoreのSystem方式は**`unknown` しか返せない**。推測で `released` にしない。
6. `realizedBy: os-managed / os-proposed / app-computed` を返す。
7. アダプターは既定値を必ず上書きする: visionOSは `releaseBehavior=.stay`、SceneCoreは `scaleInZ=false`、音は環境の既定を残す。

### 3.2 保証できないこと・抽象が漏れる場所

| 漏れ | 具体例 | 扱い |
|---|---|---|
| **制約** | 「机の面だけを滑らせる」「1軸だけ」。visionOSの公開設定は `none / unconstrained` で、SceneCoreのSystem方式にも引数がない | 制約を付けるとOS任せから外れ、OSの操作感・持ち替え・音の一部を失いうる。**小さな仕様変更が実現方式を切り替える最大の崖** |
| 手の動きと物体の動きの比 | 慣性、遠距離での増幅、補正がOSごとに違う | 数値一致を契約にしない。最終Poseの一致は同じ入力記録ではなく「目標領域に置けたか」で判定 |
| 離した瞬間 | `WillRelease` と `WillEnd` の差、慣性 | 物理や得点の判定時刻がずれる。上記の2段階で明示 |
| 喪失と解放 | OpenXRの値0、SceneCoreのEND | 前者はアダプターが `ready` を監視。後者は復元不能 |
| 視覚・掴める場所 | SceneCoreは装飾を掴み、visionOSは物体そのものを掴む | 「箱に触れて掴む」という説明文を共通UIに書けない |
| 運べる範囲 | bounded空間の外は切り取られる | 掴みではなくPresentationの能力として公開 |
| 時刻・手 | SceneCoreの移動イベントで両方とも欠ける | 任意項目。07の「sourceとtimestampを付ける」は**必須にできない** |
| 競合 | 掴み中に権限取消、scene終了、別コードの削除 | `finished(cancelled)` を合成し、合成であることを記録 |

**評価**: 保証できるのは「移動を宣言し、始まりと終わりと最終位置を知る」まで。これは有用だが小さい。回転・制約・両手を必須にした瞬間、アプリ計算方式へ統一するか、OS差をアプリに見せるかの二択になる。前者は固有機能を捨て、後者はOS差を隠せない。**構想の2目標（OS差を意識しない／固有機能を失わない）は、この点で実際に衝突する。** 解決策は能力の宣言ではなく、アプリが優先順位を選ぶこと（`prefer: native-feel | constraint`）だと考える。

## 4. PoCの2環境と反証の順序

### 4.1 組合せの比較

| 組合せ | 反証できる仮説 | 制約下での実行性 | 判定 |
|---|---|---|---|
| WebXR × Quest OpenXR | 弱い。どちらもアプリが描き、transformを持つ | Linuxビルド可。`@iwer/native` と重複 | 選ばない |
| WebXR × Android XRのOpenXR | 同上 | 同上 | 選ばない |
| **WebXR × SceneCore** | 所有権、宣言の必要性、描画の委譲、能力の途中変化、終了理由の欠落 | 両方Linuxでビルド・フェイク試験可。`MovableComponentTester` で開始・更新・終了を注入できる [R3] | **Macなしの第一候補** |
| **WebXR × visionOS RealityKit** | 上に加えて視線の非開示、OSの持ち替え、別言語（Swift）、共有空間 | Macが必要。公開リポジトリならGitHubの `xcode-27` でビルドは可能（03）。操作の再現範囲は未確認 | **反証力は最大。Mac確保後の第一候補** |
| SceneCore × visionOS | 両方OS所有なので、所有権の差を試せない | Macが必要 | 3番目の環境として追加 |

重要な限界: **フェイクは自分の理解を試すだけで、OSの実挙動を反証しない。** SceneCoreの `Tester` に渡すPoseは試験側が決める。CIだけで通った段階は「契約が自己矛盾しない」であり、「共通化できた」ではない。

### 4.2 安い順の進め方

| 段階 | 必要なもの | 確かめる仮説 | 中止・変更の条件（提案） |
|---|---|---|---|
| 0 | 文書のみ | 4環境に共通する掴みがある | 本書で実施済み。結果は「移動と終端だけ」。これで狭すぎるなら構想の範囲を見直す |
| 1 | Linux。独自コードなし | 既存OSSでは足りない | 同じ仕様と変更課題3件をViroReact・WebSpatialで書く。OS分岐ゼロで満たせるなら貢献へ転換 |
| 2 | Linux + IWER | 1つの契約で常在入力と一時入力を扱える | `transient-pointer` のフェイクを自作（01）。アプリ側に入力方式の分岐が出たら契約を直す |
| 3 | Linux + SceneCoreフェイク | OS所有とアプリ所有を同じアプリコードで扱える | アプリに所有者の分岐が必要なら、`grabbable` を共通APIから外しOS別にする |
| 4 | Linux（Androidビルド） | RNホストが自前より安い | RNモジュールとしてビルドし、増分サイズと自作ホスト行数を記録。無理なら自前埋込を同条件で測る |
| 5 | GitHubのmacOSランナー | 契約がvisionOSの型とイベントで書ける | `reset` / `wasCancelled` / 2段階終了を写像できなければ、実機の前に契約を直す |
| 6 | 公式対応OSのAndroid XRエミュレータ、visionOS Simulator | 実際のイベント順が契約どおり | 右手1本などの制限（04）を「未検証」として残す |
| 7 | 実機1台ずつ | 操作感、追従、権限、性能 | ネイティブ版より明確に悪い、または固有機能を1つ使うと共通層を全て迂回するなら中止 |

変更課題は実装前に固定する。推奨は「回転を禁止」「机の面だけに制約」「両手で拡縮」。いずれも§3.2の漏れを直接突く。**移動だけの箱で比較すると、共通化に有利な結果が出やすい**ので、この3件を省かない。

段階1〜3の結果が出るまで、Hermes埋込、コード生成器、3つ目のアダプターには着手しない。

## 未確認・要実機検証

- `ManipulationComponent` の掴みで追跡を失った時、`wasCancelled` が真になるか。権限の要否と、Simulatorでの再現範囲。
- SceneCoreの移動イベントが、手の喪失・電池切れ・モード切替で必ずENDを出すか。移動で回転が変わるか。掴み中に外からPoseを書いた時の挙動。
- `ManipulationComponent` で軸制約を付ける実用的な方法（子entityやイベントでの補正）と、失われる操作感。
- fork版RNの保守継続、visionOSでの任意のTurboModule / Fabric部品の動作、RNからSceneCoreを使う構成。
- Viro・WebSpatialで箱アプリを実際に書いた時の行数・分岐数（本レビューではソースと文書の確認のみ）。
- Android XRのChromeとQuest Browserが `transient-pointer` を使うか。
- visionOS上のRealityKitの手系の明文、`GodotRealityKit` の現状（再取得していない）。

## 出典

確認日はすべて 2026-12-24。

| # | URL | 版・更新日 | 取得方法 |
|---|---|---|---|
| R1 | https://developer.apple.com/documentation/realitykit/manipulationcomponent ・ realitykit/manipulationevents（各イベント、`willrelease/wascancelled` を含む） | visionOS 26.0+ | 本文確認 (JSON) |
| R2 | https://developer.apple.com/documentation/realitykit/manipulationcomponent/releasebehavior-swift.property ・ 同 dynamics-swift.struct ・ inputdevice | visionOS 26.0+ | 本文確認 (JSON) |
| R3 | https://dl.google.com/dl/android/maven2/androidx/xr/scenecore/ （`scenecore`、`scenecore-testing` のsources.jar）、https://developer.android.com/develop/xr/jetpack-xr-sdk/work-with-entities | 1.0.1 | ソース・本文確認 |
| R4 | https://github.com/KhronosGroup/OpenXR-Docs （`ext_hand_interaction.adoc`、`input.adoc`） | commit 18ebc03 (2026-10-16) | 本文確認 |
| R5 | https://www.w3.org/TR/webxr/ （§10 Input、§12 Events）、https://developer.apple.com/documentation/arkit/understanding-world-tracking | WebXR CRD、ARKit文書は版表示なし | 本文確認 |
| R6 | https://github.com/ReactVision/viro 、https://viro-community.readme.io/docs/visionos-setup-guide.md | 3.6.0、commit 4121dab (2026-12-22) | ソース・本文確認 |
| R7 | npm: `@reactvision/react-native-visionos` 0.88.3 (2026-11-16)、`@callstack/react-native-visionos` 0.79.6、`expo-modules-core` 58.2.4 (2026-12-22) | 左記 | レジストリ・README・podspec確認 |
| R8 | https://github.com/webspatial/webspatial-sdk 、https://webspatial.dev/docs/introduction/getting-started | commit 347d6ab (2026-12-17) | ソース・本文確認 |
| R9 | https://developer.android.com/develop/xr/openxr/spatial-containers | 更新日表示なし | 本文確認 |
