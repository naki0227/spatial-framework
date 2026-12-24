# 04. Android XR / Jetpack XR とスマートグラス

> **相互レビューによる訂正（2026-12-24）** — 本文は調査時の記録として残し、食い違う箇所はこちらを優先する。
> - `scaleInZ` の既定 `true` は `createSystemMovable` だけ。`createCustomMovable` は必須引数、`createAnchorable` は `false` 固定で、`SCENE_UNDERSTANDING_COARSE` の許可が要る（08 項目5b・5c）
> - hoverが届かないのは `GAZE_AND_GESTURE` と `HEAD`（08 項目5d）
> - OpenXRアプリでも spatial container を使う場合はFull Space Managedが必須（09 §1.1）

確認日: 2026-12-24 (UTC)。文書・配布物・公開ソースの調査のみで、ビルド・エミュレータ・実機では何も動かしていない。以下の「できる」はすべて「文書上は」の意味。【推測】は筆者の判断。

## 結論（設計への含意）

1. **Android XR向けアダプターは安定版APIの上に作れる段階にある。** XR Runtime 1.0.0、SceneCore 1.0.1、ARCore for Jetpack XR 1.0.0 が安定版。ただし Compose for XR は 1.0.0-rc02、眼鏡向けの Projected / Glimmer / XR用Material3 はalphaのまま [S1][S2]。
2. **描画アダプターは「自前で描く」型と「OSのシーングラフに預ける」型の両方を許す必要がある。** Jetpack XR(SceneCore)では、アプリはEntityを登録し、描画はライブラリ/OSが担う。OpenXRではアプリが全フレームを描く。両者はマニフェストで managed / unmanaged として区別される [S3][S9]。Coreが毎フレーム描画ループの所有を前提にすると、SceneCore経路が成立しない。
3. **共通化しやすいのは空間の数値表現、しにくいのは操作の主導権。** SceneCoreは右手系・メートル・Y上・Pose=Vector3+Quaternionで、WebXR/OpenXRとほぼ同じ慣習 [S4][S5]。一方「掴んで運ぶ」には、OS任せ・OS提案・レイ入力・手関節の4段階があり、入力データの種類が異なる(§A-5)。
4. **「World Core + 3D transform」はスマートグラス全般には適用できない。** 適用できるのは Android XR の有線XRグラス(XREAL AURA)、Snap SPECS、旧XREAL(Unity経由)だけ。Meta Ray-Ban Display、Android XR display glasses、Even G2 は2D UIの遠隔表示、Ray-Ban Meta とaudio glassesは表示なし(§B-2)。
5. 推奨【推測】: 「スマートグラス」を1つの対象にせず、**空間型 / 2D投影型 / 音声・センサー型**に分ける。最初のCoreは空間型だけを対象とし、後の2つは「状態・意図・通知」を共有する別プロファイルにする。transformを2Dへ落とす自動変換は約束しない。
6. SPECSへの最短経路は専用アダプターではなく **WebXRアダプターの再利用**。公式文書はSPECSブラウザのWebXR対応を明記している [S20]。

## A. Android XR / Jetpack XR SDK

### A-1. 版と安定度（Google Maven実データ）

| グループ | 最新安定版 | 最新版 | 最新版の公開日 | 対象機器 |
|---|---|---|---|---|
| `androidx.xr.runtime` | 1.0.0 (2026-10-21) | 1.1.0-alpha04 | 2026-12-16 | 全種 |
| `androidx.xr.scenecore` | 1.0.1 (2026-12-16) | 1.1.0-alpha03 | 2026-12-16 | ヘッドセット、有線XRグラス |
| `androidx.xr.arcore` | 1.0.0 (2026-10-21) | 1.1.0-alpha03 | 2026-12-16 | 全種(機能差あり) |
| `androidx.xr.compose` | なし（1.0.0-rc02） | 1.1.0-alpha01 | 2026-12-16 | ヘッドセット、有線XRグラス |
| `androidx.xr.compose.material3` | なし | 1.0.0-alpha18 | 2026-11-18 | 同上 |
| `androidx.xr.projected` | なし | 1.0.0-alpha16 | 2026-12-16 | intelligent eyewear |
| `androidx.xr.glimmer` | なし | 1.0.0-alpha24 | 2026-12-16 | display glasses、有線XRグラス |

出典 [S1]。日付は安定版がリリースノートと配布ファイル、最新版が配布ファイルの更新日時。安定版化は公式ブログ(2026-11-06)とも一致する [S2]。

- **公式文書に古い記述が残る。** SDK概要ページは現在もDeveloper Previewと説明している [S6]。版の判断はMavenとリリースノートを優先する。
- 安定版までに非推奨APIの削除が続いた。Compose for XRはrc01でもAPIを削除している [S7]。アダプターは安定版に固定し、alphaは隔離する。
- `arcore-projected` は 1.0.0-alpha14 (2026-05-19) が最後で、1.0系の安定版には含まれない [S1]。眼鏡側の追跡は安定版の範囲外とみるべき【推測】。
- 実行時には、ライブラリの版とは別に端末の **Spatial API version** がある。SceneCore 1.1 alphaにはv4必須の機能がある [S4][S7]。能力判定は「ライブラリ版 × 端末のAPI版 × 現在の空間モード」の3軸になる。

### A-2. 実行モードとライフサイクル

| 項目 | 内容 |
|---|---|
| Home Space | 既定。他アプリと並ぶ。空間化は不可 [S3] |
| Full Space (managed) | 空間化・3D表示が可能。システムがシーングラフを描画 [S3][S9] |
| Full Space (unmanaged) | OpenXRアプリ用。アプリ自身が描画し、シーングラフを管理 [S9] |
| 切替 | `requestHomeSpace()` / `requestFullSpace()`、またはマニフェストの開始モード [S3] |
| 能力の変化 | `SPATIAL_UI`, `SPATIAL_3D_CONTENT`, `PASSTHROUGH_CONTROL`, `APP_ENVIRONMENT`, `SPATIAL_AUDIO`, `EMBED_ACTIVITY`。利用中に変わるため購読が必要 [S8] |
| Session | Activity等のContextごとに1つ。生成はsuspend関数で、ディスクI/Oと重い処理を伴う。ON_RESUME/ON_PAUSEに連動 [S4] |
| Config | plane, hand, device, depth, anchor, face, geospatial, eye, 画像, QR等を個別に有効化。**既定はすべて無効** [S4] |

含意: Capabilityは起動時の真偽値ではなく **変化するストリーム** にする。Home Spaceでは3Dが消えるのが正常系であり、エラー扱いにしない。

### A-3. 権限

| 権限（`android.permission.*`、すべてdangerous） | 用途 |
|---|---|
| `HEAD_TRACKING` | 頭部姿勢。**unmanaged(OpenXR)では不要** |
| `HAND_TRACKING` | 手関節 |
| `SCENE_UNDERSTANDING_COARSE` / `_FINE` | 平面・アンカー等 / 深度・メッシュ等 |
| `EYE_TRACKING_COARSE` / `_FINE` | 視線 |
| `FACE_TRACKING` | 表情 |

出典 [S9][S10]。同じ「頭部姿勢」でも経路によって許可の要否が変わる。OS標準の移動機能やレイ入力のAPIには `HAND_TRACKING` の要求が記載されていない(手関節には記載がある) [S5][S11]。最小権限で掴むにはOS側の操作を優先する、という選択を共通APIで表せるとよい【推測】。眼鏡のカメラ等は、電話側で許可済みでも**眼鏡用として別途許可**が必要 [S12]。

### A-4. 座標系・単位・時間

- 右手系、X右・Y上・Z手前、単位はメートル。`ActivitySpace` の原点はユーザー操作で動くため、文書は原点基準ではなく物体同士の相対配置を勧めている [S5]。
- 空間の区別は `PARENT` / `ACTIVITY` / `REAL_WORLD`。原点変更のリスナーがある [S4]。
- **Entityのscaleは子の座標単位まで変える**(scale=2なら子の1単位は実世界2m) [S5]。Coreは剛体Poseとscaleを分けて持つべき。
- 入力の時刻は `SystemClock.uptimeMillis` 基準 [S4]。ARCoreの頭部Poseは「システムから得た最新値」で遅延がある、と明記されている [S4]。OpenXRの予測表示時刻のような概念とは対応しない。時刻には基準時計の種類と「予測値か最新値か」を付ける。

### A-5. 入力:「箱を掴んで運ぶ」の実現手段

| 手段 | 主導権 | アプリが得るもの | 注意 |
|---|---|---|---|
| `MovableComponent.createSystemMovable` | OS | 移動イベント | 指してドラッグする操作。`scaleInZ` 既定trueで**距離に応じて大きさが変わる** |
| `createAnchorable` | OS | 同上 + 平面への固定 | 離した時に親がアンカーへ変わり得る |
| `createCustomMovable` | OSが提案、アプリが確定 | 提案Pose | 制約・物理・同期を入れるならこれ |
| `InteractableComponent` | アプリ | レイの原点・方向、DOWN/MOVE/UP/CANCEL、入力源(HEAD, CONTROLLER, HANDS, MOUSE, GAZE_AND_GESTURE) | 手の6DoF Poseではない。視線由来ではhoverが届かない |
| ARCore `Hand` | アプリ | 関節Pose | 権限必須。ピンチ判定は自作 |

出典 [S4][S5][S11]。

含意:
- 共通の意図は `grab`（対象・開始・更新・終了・取消）とし、実現手段は `system-managed` / `system-proposed` / `ray` / `joints` のどれかを**明示的に返す**。
- 「実寸の箱」を扱うPoCでは `scaleInZ=false` が必須。既定値のままだとWebXR版と結果が変わる。
- hoverが来ない入力源があるため、hover前提のUIを共通仕様にしない。
- CANCELを必ず共通状態に含める（入力源の切替や電池切れで発生する）。

### A-6. 描画

- `GltfModel` が受け付けるのは **.glbのみ**(ソース上の記載) [S4]。ガイド本文は .gltf/.glb の書き出しに触れているが [S13]、Coreの配布形式は .glb に統一するのが安全【推測】。
- glTF 2.0のPBRと、Draco、KTX2(basisu)、variants等の拡張に対応 [S13]。`CustomMesh` は早期プレビュー [S5]。
- 任意の独自シェーダーを渡す公開APIは、確認したSceneCore 1.0.1のクラス一覧では見つからなかった(PBR, Unlit, Waterの各マテリアルのみ) [S4]。独自描画が必要ならOpenXRか `SurfaceEntity` になる【推測】。
- 有線XRグラスは**加算表示で黒が透明**。`DisplayBlendMode` は `ADDITIVE` / `ALPHA_BLEND` / `NO_DISPLAY` [S14]。見え方の差は色変換だけでは吸収できないため、共通Capabilityとして公開する。

### A-7. OpenXR on Android XR

- OpenXR 1.1と多数のベンダー拡張に対応。Unity、Unreal、Godotもこの経路 [S15]。
- 主な `XR_ANDROID_*`: `trackables`, `raycast`, `scene_meshing`, `depth_texture`, `device_anchor_persistence`, `hand_mesh`, `light_estimation`, `geospatial`, `spatial_anchor_space`, `unbounded_reference_space` 等。掲載されたすべてが全端末で使えるとは限らず、実行時の照会が推奨されている [S16]。
- `XR_EXT_spatial_entity` 系と `XR_EXT_spatial_container` 系(複数アプリが並ぶ空間ウィンドウ)にも対応 [S15]。Questと共有できる部分があるかは別調査の範囲。
- AOSP main に **`scenecore-openxr`**(SceneCoreのOpenXR実装)が存在する。ただし実験中で、公開端末が未対応のためMaven非公開、とソースに明記 [S17]。将来この2経路が近づく兆候だが、現時点で当てにしてはいけない。

### A-8. エミュレータとCI

| 検証 | Linux CI | 根拠 |
|---|---|---|
| ビルド、Unit Test | 可 | 公式サンプルが `ubuntu-latest` で `gradlew build` / `test` を実行 [S18] |
| 手・平面・Entityの擬似入力 | 可（Robolectric + `arcore-testing` / `scenecore-testing`） | 公式ガイドに手関節を注入する例 [S19]、配布物に多数のFake [S4] |
| XRエミュレータ | **未確定** | 要件ページはmacOS(Apple Silicon)/Windowsのみ [S21]。一方、SDK配布目録にはLinux用x86_64イメージがあり [S22]、リリースノートにもLinux GPU改善の記載 [S23]。公式要件外なので必須ゲートにしない |
| OpenXR / Unity / Godot | **エミュレータ不可** | [S15][S21] |

- XR/眼鏡エミュレータは安定版と発表された [S2] が、セットアップ文書はCanary版Android Studioを要求し [S21]、イメージ名にもDeveloper Previewが残る [S22]。
- エミュレータの手操作は**右手1本のピンチのみ**。両手・握り・突きは未対応 [S24]。両手操作は実機必須。
- 含意: Contract TestはFakeランタイムで毎回CI、Jetpack経路は手動/専用機のエミュレータ、OpenXR経路は実機、の3層にする。

### A-9. 対応機器

| 機器 | 種別 | 状況 |
|---|---|---|
| Samsung Galaxy XR | ビデオ透過ヘッドセット | 販売中。米韓の後、英国が2026-07-08発売 [S25] |
| XREAL AURA | 有線・光学透過XRグラス | 2026-11中旬から米・加・日・韓へ出荷との報道。6DoF、手追跡、視野70度、計算ユニット別体 [S26]。公式ブログも発売を確認 [S2] |
| Gentle Monster / Warby Parker | intelligent eyewear(**音声**) | 2026-12-10に購入可能と発表。Pixel、Samsung、iPhoneで動作。iOS SDKは開発中で2027年に対応拡大予定 [S27] |
| display glasses | intelligent eyewear(表示付き) | 表示関連の文書は「science preview」扱い [S28]。一般販売は確認できず |

### A-10. ライセンス

- `androidx.xr.*` はソース・配布物ともApache-2.0 [S1][S17]。
- SceneCoreの描画部は `com.google.ar:impress`(約5〜8MB/ABIのネイティブ.so)に依存。POMでは**バイナリをApache-2.0で提供**とあり、このライブラリのソース公開は確認できなかった [S29]。`extensions-xr` も同様にバイナリの許諾のみ [S29]。Maven依存として参照し、自前で同梱しない方が単純【推測】。
- システムイメージは専用ライセンス。CI用コンテナに焼き込んで再配布する前に条文確認が必要 [S22]。

### A-11. Flutter / React Native / KMP から使えるか

| 経路 | 事実 | 判定 |
|---|---|---|
| Kotlin/Compose (Android) | 公式経路 | 可 |
| KMP / Compose Multiplatform | 主要3部品(runtime, scenecore, compose)のGradleメタデータはAndroid用だけで、共通ソースやiOS版はない [S1] | Core共通化は可能だが、XR部分は `androidMain` に限られる |
| Flutter | 公式対応は確認できず。第三者の `xr_kit` 0.1.0-dev.1 (2026-12-22) がJetpack XR 1.0.0を包み、XREAL Auraで動作確認と記載。`flutter_xr` 0.0.6はPoCと自称 [S30] | プラグインとしては可。未成熟 |
| Flutter + OpenXR | 第三者の `flutter3d_openxr` 1.0.0-rc.4 (2026-12-09)がQuest、Android XR、Pico、SteamVR対応を称する [S30] | **本構想と直接重なる。** 別途精査が必要 |
| React Native | npm検索の範囲ではJetpack XRを包む有力パッケージは見つからず(網羅的ではない) | 未確認 |
| ブラウザ | ChromeがWebXR(AR, 手, hit test, anchor, 深度, 光推定)に対応 [S31] | 最小コストで届く |

公開APIはsuspend関数・Flow・Javaリスナーが中心 [S4]。Rust/C++等のCoreから使うならJNI + Kotlin製アダプターが必要で、OpenXR経路ならC ABIで直接つながる。**Android XRだけでもCore言語の有利不利が経路によって逆転する。**

## B. スマートグラス

### B-1. 比較表

| 機器 / SDK | 描画 | 6DoF | カメラ | 音声 | 入力 | アプリの実行場所 | 公開条件 |
|---|---|---|---|---|---|---|---|
| **XREAL AURA** (Android XR) | 両眼3D、加算 | あり | あり | あり | 手、タッチパッド、周辺機器 | 付属計算ユニット上のAPK | Android/Google Play |
| **Snap SPECS** (SPECS 27) | 両眼3D | 空間固定・手追跡あり | あり | あり | 手(つまむ・突く・掴む)、電話 | 眼鏡単体。Lens / WebXR / Lens内C++(NDK) | Lens Studio経由の公開。WebXRはURL |
| **旧XREAL** (SDK 3.1.0) | 両眼3D | 機種依存(SLAMカメラ搭載機) | 機種依存 | 未調査 | 手、電話 | 接続したAndroid電話 | Unity前提。Android 16対応は3.1.9 Preview |
| **Android XR display glasses** | 2D(Glimmer) | 安定版では不可。3DoFは実験API | あり | あり | 声、タッチパッド、ボタン | **電話**のprojected Activity | Projectedがalpha。表示はscience preview |
| **Android XR audio glasses** | なし | 同上 | あり | あり | 声、タッチパッド | **電話** | 発売済み。ライブラリはalpha |
| **Meta Ray-Ban Display / DAT** | 単眼2D 600x600、定義済み部品のみ | なし(IMUはbeta) | あり | あり | Neural Band、タッチ | **iOS/Android電話**。Bluetoothで画面記述を送信 | DAT 1.x。申請・本人確認・審査 |
| **Meta Ray-Ban Display / Web Apps** | 単眼。HTML、WebGL可 | なし(加速度・方位のみ) | あり | あり | Neural Band、タッチ | 眼鏡上のWeb実行環境 | 審査制。開発中はURL追加 |
| **Ray-Ban Meta / Oakley Meta** | なし | なし(IMUはbeta) | あり | あり | 撮影ボタン等 | 電話 | DATに同じ |
| **Even Realities G2** | 2D 576x288/眼、緑16階調、コンテナ配置のみ | なし(IMUのみ) | **なし** | マイクのみ | タッチパッド、R1リング | **電話のWebView** | 専用ストア審査、または自前PWA |

出典: AURA [S2][S26]、SPECS [S20][S32][S33]、旧XREAL [S34]、Android XR eyewear [S4][S6][S12][S27][S28]、Meta [S35][S36][S37][S38][S39]、Even [S40]。

### B-2. 判定:「World Core + 3D transform」を適用できるか

| 判定 | 機器 | 理由 |
|---|---|---|
| **適用できる** | Galaxy XR、XREAL AURA | 6DoF + 両眼3D + 3D入力。共通アダプターが使える |
| **適用できる(経路に制約)** | Snap SPECS | WebXRなら共通コードで届く。ネイティブはLens Studioの世界に閉じ、NDKもLens内C/C++用 |
| **技術的には可、優先度は低い** | 旧XREAL | 6DoF機に限る。SDKがUnity前提で、自前ランタイムを載せる公開経路は未確認 |
| **適用できない(2D投影型)** | Meta Ray-Ban Display、Android XR display glasses、Even G2 | 位置追跡がなく、物体を実世界に固定できない。画面は視界に付いて動く2D面 |
| **適用できない(表示なし)** | Ray-Ban Meta、Oakley Meta、Android XR audio glasses | 描画先がない。`DisplayBlendMode.NO_DISPLAY` が公式の状態として存在 |

- WebGLで3Dの絵を出せること(Meta Web Apps [S38])と、空間に置けることは別。前者を「対応」と呼ばない。
- IMU/3DoFがあれば方向に固定した表示は理屈上作れるが、「箱を掴んで運ぶ」は成立しない。
- 2D投影型では実行場所も違う。Android XR eyewearとMeta DATとEvenは**電話側が状態の正本**で、切断・表示消灯・装着状態が通常のライフサイクルに入る [S28][S36][S40]。

### B-3. 個別の重要点

**Android XR projected**
- 眼鏡用Activityは電話で動き、`requiredDisplayCategory=XR_PROJECTED` を宣言する [S41]。表示が消えてもActivityはStarted/Resumedのままで、外すと `onStop` になる [S28]。
- XR Runtimeのソースでは、Scene/Rendering runtimeはActivity contextの場合だけ作られ、6DoFの対応先はOpenXRとPlay Services、`INERTIAL`(3DoF)の対応先はProjectedとされる [S4]。つまり**同じSession APIでも、眼鏡側で3Dシーンが使えることは意味しない**。

**Meta DAT**
- 1.0.0は2026-09-24、最新は1.2.0 (2026-12-17) [S35]。FAQは「preview終了」 [S37]、リポジトリのREADMEは「developer preview」のままで矛盾する。
- **experimental機能(Motion, Inputs, Speech等)を使うアプリは公開できない** [S35]。
- 表示は毎回画面全体を送り直し、部分更新なし [S36]。60/90Hzの追従表示には向かない【推測】。
- **OSSライセンスではない。** 開発者規約は再許諾不可・取消可能で、SDKをOSSライセンスの条件に服させる形の利用・再配布を禁じる [S39]。本リポジトリに同梱せず、別パッケージで利用者自身に取得させる。採用前に条文の専門家確認が必要。
- Web Apps用ツールキットは別物でBSD系ライセンス [S38]。

**Snap SPECS**
- WebXRはWebKit + SPECSのOpenXRランタイム上で動く。AR Module、手入力、hit test、gamepadに対応。anchorは永続化なし。**平面検出、深度、メッシュ、画像追跡、カメラ画像、光推定は未対応** [S20]。これらを `requiredFeatures` に入れると起動できない。
- NDKの開発ホストはmacOS/Windowsのみで、Linux CIでは標準手順のビルドができない [S33]。
- 旧Spectacles(2024)はLens Studio 5.15.4まで、5.22以降はSPECS 27専用 [S32]。
- 2026-06に2,195ドルで予約開始、秋出荷予定と報じられた [S42]。12月時点の出荷実績は未確認。

**Even G2**
- テキスト・リスト・画像の箱を最大12個置く方式で、画像は最大4個 [S40]。公開SDKはMITのnpmパッケージ(0.0.16)で、シミュレータもある [S43]。CIに載せやすいが、共有できるのはアプリ状態と通知まで。

## C. 構想への批判的指摘

- **Google自身がAndroid内の統合を進めている。** Compose for XR、SceneCore、ARCoreが電話・ヘッドセット・有線グラスをまたぐ(電話対応は開発者プレビュー [S44])。Android内だけの共通化では新しい価値が出ない。価値の候補はOS横断の部分だけ。
- **「Flutter + XR」は既に第三者が着手済み** [S30]。差別化は描画ではなく、操作の意味・能力判定・検証の仕組みに置くべき【推測】。
- 2D投影型グラスまで最初から射程に入れると、Coreが「空間」でなくなる。別プロファイルに切り出すか、対象外と明記する。
- 固有機能を残す方針は、版の三重構造(ライブラリ・端末API・空間モード)のため試験の組合せが急増する。初期はSceneCore 1.0系だけに絞る。

## 未確認・要実機検証

1. SceneCoreとOpenXRを1アプリ内で併用・切替できるか。managed/unmanagedの区別は確認したが、併用条件は未確認。
2. SceneCoreに毎フレームのコールバックがあるか、`createCustomMovable` の更新頻度と遅延、回転の扱い。
3. `MovableComponent` を小さなglTFの箱に付けた時の操作感と `scaleInZ=false` の挙動。
4. LinuxでXRイメージがヘッドレス起動するか(GitHub Actionsを含む)。
5. XREAL AURAとGalaxy XRの機能差(コントローラー、視線、深度、Spatial API version)。
6. AURAを含む有線グラスのWebXRで報告されるblend modeと使える機能。
7. SPECSの出荷状況、WebXR実機性能、NDK単体の利用条件。
8. Meta DATのMaven Central配布物とPOMのライセンス(本環境からMaven Centralを参照できず未確認)。規約の法的評価。
9. Android XR display glassesの一般発売時期、表示APIの安定化時期、Google Playでの配布条件。iOS SDKの内容。
10. 旧XREAL SDKのUnity以外の利用経路とライセンス、機種別の6DoF対応。
11. RokidなどのほかのグラスSDKは今回調べていない。

## 出典

確認日はすべて2026-12-24。

| 番号 | URL / 対象 | 版・更新日 | 取得方法 |
|---|---|---|---|
| S1 | https://dl.google.com/android/maven2/androidx/xr/<group>/group-index.xml（親ディレクトリに一覧ページはない）, POM, `.module` | 2026-12-16時点 | 実データ確認 |
| S2 | https://developer.android.com/blog/posts/build-android-xr-devices-tools | 2026-11-06 | 本文確認 |
| S3 | https://developer.android.com/develop/xr/jetpack-xr-sdk/transition-home-space-to-full-space | 日付未確認 | 本文確認 |
| S4 | runtime 1.0.0 / scenecore 1.0.1, 1.1.0-alpha03 / arcore 1.0.0 / scenecore-testing 1.0.1 の `-sources.jar`（S1と同じ配布元） | 2026-10-21〜12-16 | ソース確認 |
| S5 | https://developer.android.com/develop/xr/jetpack-xr-sdk/work-with-entities | 日付未確認 | 本文確認 |
| S6 | https://developer.android.com/develop/xr/jetpack-xr-sdk , /develop/xr/devices | 日付未確認 | 本文確認 |
| S7 | https://developer.android.com/jetpack/androidx/releases/xr-compose , xr-scenecore , xr-runtime , xr-arcore , xr-projected | 2026-12-16 | 本文確認 |
| S8 | https://developer.android.com/develop/xr/jetpack-xr-sdk/check-spatial-capabilities | 日付未確認 | 本文確認 |
| S9 | `androidx.xr.runtime:runtime-manifest:1.0.0` sources（ManifestProperty.kt, ManifestPermission.kt） | 1.0.0 | ソース確認 |
| S10 | runtime 1.0.0 `XrCapabilities.kt` と S16 の権限欄 | 1.0.0 | ソース・本文確認 |
| S11 | https://developer.android.com/develop/xr/jetpack-xr-sdk/arcore/hands | 日付未確認 | 本文確認 |
| S12 | https://developer.android.com/develop/xr/jetpack-xr-sdk/request-hardware-permissions | 日付未確認 | 本文確認 |
| S13 | https://developer.android.com/develop/xr/jetpack-xr-sdk/add-3d-models | 日付未確認 | 本文確認 |
| S14 | https://developer.android.com/develop/xr/jetpack-xr-sdk/display-blend-mode | 日付未確認 | 本文確認 |
| S15 | https://developer.android.com/develop/xr/openxr | 日付未確認 | 本文確認 |
| S16 | https://developer.android.com/develop/xr/openxr/extensions | 日付未確認 | 本文確認 |
| S17 | https://github.com/androidx/androidx `LICENSE.txt`, `xr/scenecore/scenecore-openxr/build.gradle` | main, 2026-12-24 | ソース確認 |
| S18 | https://github.com/android/xr-samples `.github/workflows/ci.yml` | 2026-12-11 | ソース確認 |
| S19 | https://developer.android.com/develop/xr/jetpack-xr-sdk/arcore/testing | arcore-testing 1.1.0-alpha03の例 | 本文確認 |
| S20 | https://docs.lensstudio.com/develop/capabilities/ar/webxr | 日付未確認 | 本文確認 |
| S21 | https://developer.android.com/develop/xr/jetpack-xr-sdk/run/create-avds/xr-headsets-glasses , .../create-avds/glasses | 日付未確認 | 本文確認 |
| S22 | https://dl.google.com/android/repository/sys-img/google_xr/sys-img2-3.xml | 取得時点 | 実データ確認 |
| S23 | https://developer.android.com/studio/releases/emulator | 日付未確認 | 該当箇所のみ本文確認 |
| S24 | https://developer.android.com/develop/xr/jetpack-xr-sdk/run/emulator/xr-headsets-glasses | 日付未確認 | 本文確認 |
| S25 | https://news.samsung.com/uk/samsung-galaxy-xr-arrives-in-the-uk , https://www.sammobile.com/news/samsung-lauches-galaxy-xr-uk-starts-taking-pre-orders/ | 2026-06 | **検索抜粋のみ** |
| S26 | https://www.roadtovr.com/google-ar-glasses-xreal-aura-release-date-price/ （二次資料） | 2026-10-28 | 本文確認 |
| S27 | https://developer.android.com/blog/posts/start-building-audio-experiences-for-intelligent-eyewear-today | 2026-12-10 | 本文確認 |
| S28 | https://developer.android.com/develop/xr/jetpack-xr-sdk/glasses/support-different-types , .../glasses/check-capabilities , .../glasses/physical-input | 日付未確認 | 本文確認 |
| S29 | `com.google.ar:impress:1.0.1`, `com.android.extensions.xr:extensions-xr:1.5.0` のPOMとAAR（Google Maven） | 1.0.1 / 1.5.0 | 実データ確認 |
| S30 | https://pub.dev/packages/xr_kit , /flutter_xr , /flutter3d_openxr | 表中の日付 | API確認。xr_kitとflutter_xrはREADMEも確認、flutter3d_openxrは説明文のみ |
| S31 | https://developer.android.com/develop/xr/web | 日付未確認 | 本文確認 |
| S32 | https://github.com/specs-devs/samples , https://docs.lensstudio.com/get-started/specs | 5.25.0, 2026-11-17 | README・本文確認 |
| S33 | https://docs.lensstudio.com/develop/specs-ndk/get-started/prerequisites-and-layout , https://newsroom.snap.com/snap-launches-new-tools-for-specs-developers | NDK例 1.3.4 / 2026-06-16 | 本文確認（後者は該当箇所のみ） |
| S34 | https://docs.xreal.com/ , https://docs.xreal.com/release-notes/xreal-sdk-3-1-9-preview | 3.1.0 / 3.1.9 Preview | 本文確認 |
| S35 | https://github.com/facebook/meta-wearables-dat-android `CHANGELOG.md`, `README.md`, `LICENSE` | 1.2.0, 2026-12-17 | ソース確認 |
| S36 | https://wearables.developer.meta.com/docs/develop/dat/display-overview/ , .../dat/motion/ | 2026-11-05 / 2026-09-18 | 本文確認 |
| S37 | https://developers.meta.com/wearables/faq/ | 日付未確認 | 本文確認 |
| S38 | https://wearables.developer.meta.com/docs/develop/webapps/ , https://github.com/facebook/meta-wearables-webapp | 2026-12-23 (repo) | 本文・ソース確認。単眼・視野20度は https://www.meta.com/ai-glasses/ の製品ページの**検索抜粋のみ** |
| S39 | https://wearables.developer.meta.com/terms | 2025-10-06 | 該当箇所のみ本文確認 |
| S40 | https://hub.evenrealities.com/docs/get-started/overview , .../architecture , .../build/display , .../build/device-apis | 2026-11-26 (overview) | 本文確認 |
| S41 | https://developer.android.com/develop/xr/jetpack-xr-sdk/glasses/first-activity | 日付未確認 | 本文確認 |
| S42 | https://www.macrumors.com/2026/06/16/snap-specs-ar-glasses/ , https://roadtovr.com/snap-specs-2026-ar-glasses-release-date-price | 2026-06 | **検索抜粋のみ** |
| S43 | https://registry.npmjs.org/@evenrealities/even_hub_sdk , /@evenrealities/evenhub-simulator | 0.0.16 (2026-09-24) / 0.9.5 (2026-09-01) | レジストリ実データ確認 |
| S44 | https://developer.android.com/develop/xr/jetpack-xr-sdk/arcore/mobile | 日付未確認 | 本文確認 |
