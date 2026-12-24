# 01. Web基盤（WebXR / WebGPU / `<model>` / エミュレーション）

> **相互レビューによる訂正（2026-12-24）** — 本文は調査時の記録として残し、食い違う箇所はこちらを優先する。
> - WebSpatialの公式対応一覧はvisionOSのみ。PICOはCLIに起動手順がある段階で、「PICO OS 6対応済み」とは書けない。本体内蔵のAndroidアダプターは削除され、外部シェルに委ねる方針（08 項目14、09 §1.1）

確認日: 2026-12-24（UTC）。**実機検証はしていない**。対応状況はすべて文書・ソース・公開データ上のもの。例外は [S29] で、手元のヘッドレスChromiumによる機能検出だけを実行した。

## 結論（設計への含意）

| # | 発見 | 設計への含意 |
|---|---|---|
| 1 | **事実**: visionOS Safari 27のWebXRは `immersive-vr` のみ。Appleは2026年5月、AR用の実験フラグもvisionOSから外す修正を入れた [S10][S11][S12] | 「WebXRで書けばvisionOSでもMRが動く」は成立しない。Web実装だけでvisionOSのパススルー・共有空間は扱えず、ネイティブAdapterかWebview+ブリッジが必要 |
| 2 | **事実**: Metaが `@iwer/native`（2026-11初公開、実験的alpha）を出した。未改変のWebXRバンドルを、ブラウザなしでQuest上のAPKとして動かす（V8 + OpenXR + GLES） [S20] | 「WebXR APIを共通IFとし、下をネイティブに差し替える」方式は既に実装例がある。同じものを作る価値は薄い。本構想の差分は、visionOS・Android XRの共有空間とネイティブ固有機能に置くべき |
| 3 | **事実**: WebSpatial SDK 2.0は、Webview+ネイティブシェルでvisionOSとPICO OS 6のwindow / volumeを扱い、`supports(name, tokens)` の能力照会も持つ [S21][S22] | Webview+ブリッジとCapability Systemは直接重複する。採用・連携・差別化のどれかをADRで決める |
| 4 | **事実**: 入力モデルが根本的に違う。QuestとAndroid XRは手やコントローラーが常時見えるが、visionOSはつまんだ間だけ `transient-pointer` が現れ、視線は開始時の1本のレイしか得られない [S1][S13] | Common APIの入力は「hoverの継続」や「入力源の常在」を前提にしない。`grab開始 → 移動 → 終了` の意図イベントを基本単位にする |
| 5 | **事実**: 描画バインディングは割れている。WebXR×WebGPUはSafari 26.2とQuest Browser 156で提供済み、Chrome 159では既定で無効 [S5][S9][S14][S29] | WebのAdapterは当面WebGL2を既定とし、WebGPUはcapabilityで選ぶ。Coreに描画APIの型を漏らさない |
| 6 | **事実**: IWER+Playwrightのヘッドレス検証は、IWER自身のCIが行っている [S19]。ただし `transient-pointer` 入力の生成、visionOS / Android XRのデバイス設定、user activationの検査はない [S18] | 論理とWebGL描画の回帰はCIで検証できる。visionOS入力の差、権限、実描画時刻、性能は自前のフェイクか実機に残る |

**推奨（判断）**: WebXRは「最初に作るAdapterの1つ」とし、Coreの抽象そのものにはしない。WebXRのセッションは排他的で、毎フレーム自前で描く。一方、visionOSのvolumeなどはOSが合成する保持型の世界で、前者のモデルを共通IFにすると後者を表現できない。

## 1. 仕様の状態

W3Cで勧告（REC）になったWebXR関連仕様はない。

| 仕様 | 段階 | 最新日付 | 出典 |
|---|---|---|---|
| WebXR Device API | Candidate Recommendation Draft | 2026-12-04 | [S1] |
| AR Module L1 | Candidate Recommendation Draft | 2025-04-25 | [S2] |
| Hand Input L1 | Working Draft | 2026-10-29 | [S2] |
| Hit Test | Working Draft | 2025-12-11 | [S2] |
| Layers L1 | Working Draft | 2026-12-18 | [S2] |
| Depth Sensing | Working Draft | 2026-08-25 | [S2] |
| Lighting Estimation L1 | Working Draft | 2025-12-11 | [S2] |
| DOM Overlays | Working Draft | 2024-09-24 | [S2] |
| Gamepads L1 | Working Draft | 2025-07-07 | [S2] |
| Anchors | Editor's Draft（TR未発行） | 2026-04-27 | [S3] |
| Plane Detection | Editor's Draft（TR未発行） | 2026-03-30 | [S3] |
| Mesh Detection | CG Draft | 2026-02-02 | [S3] |
| Body Tracking L1 | CG Draft | 2026-11-10 | [S3] |
| Marker Tracking | CG Draft | 2026-12-09（最終コミット） | [S3] |
| WebXR/WebGPU Binding | Editor's Draft（TR未発行） | 2026-12-15（最終コミット） | [S4] |
| `<model>` element | CG Draft（「作業中」と明記） | 2026-12-17 | [S6] |
| WebXR Test API | Editor's Draft | 2026-11-17 | [S7] |
| WebGPU / WGSL | Candidate Recommendation Draft | 2026-11-16 / 2026-11-28 | [S8] |

Anchorsは配置の永続化に直結するが、標準化段階は低い。型を安定APIとして公開しない方がよい。

## 2. 実装状況

凡例: ○=既定で有効、旗=フラグまたは実験扱い、×=なし、?=確認できず。数字は対応開始版。QuestとChromeは主にBCD [S9]、visionOSはApple資料とWebKitソースから判断した。BCDのSafari欄にはvisionOSが反映されておらず、WebXRが全項目「なし」なので、visionOSの判断に使ってはいけない。

| 機能 | Quest Browser（最新158 [S14]） | Chrome 159（Android / Android XR） | Safari visionOS 27.3 | Safari iOS / macOS 27.3 | Firefox 162 |
|---|---|---|---|---|---|
| WebXR本体 | ○ | ○ 79 | ○ visionOS 2から [S15] | × [S9] | × [S9] |
| immersive-vr | ○ | ○ | ○ | × | × |
| immersive-ar | ○ [S16] | ○ [S17] | **×** [S10][S11] | ×（iOS用の試作コードのみ [S12]） | × |
| Hand input | ○ 15.1 | ○ 131 | ○ 別途の同意が必要 [S13] | × | × |
| transient-pointer | ?（未確認） | ?（未確認） | ○ 既定の入力 [S13] | × | × |
| Hit test | ○ 9 | ○ 81 | ?（下記） | × | × |
| Anchors | ○ 12 | ○ 85 | ×（公開ソース上は無効 [S12]） | × | × |
| 永続アンカー | ○ 31.2 | × | × | × | × |
| Plane | ○ 31.2 | ○ 147 | ×（同上） | × | × |
| Mesh | ○ 31.2 | 旗 148 | × | × | × |
| Depth sensing | ○ 16 | ○ 90 | × | × | × |
| Layers | ○ 16.1 | ○ 147 | 一部（projection layerの記載あり [S15]、quad等は?） | × | × |
| DOM overlay | ○ 10（APIとして） | ○ 83 | ?（根拠なし） | × | × |
| Body tracking | ○ 40.2 | × | × | × | × |
| WebXR×WebGPU | ○ 156（2026-11） | 旗（`experimental` [S5]） | ○ 26.2 [S15] | × | × |
| `predictedDisplayTime` | ○ 31.2 | **×**（[S29]でも不在） | ? | × | × |
| WebGPU本体 | ○ | ○ 121 | ○ 26 | ○ 26 | 141から、一部環境 |
| `<model>` | × | × | ○ 26 | ○ 27 | × |

補足:

- Android XR公式ページが挙げる対応機能は、Device API / AR / Gamepads / Hit Test / Hand Input / Anchors / Depth / Light Estimation [S17]。PlaneとLayersはChrome 147で出荷済み [S5][S9] だが、このページにはない。Android XR実機で使えるかは未確認。
- visionOSのhit testは資料が食い違う。公開WebKitでは `ENABLE_WEBXR_HIT_TEST` が既定0 [S12]、一方Safari 27.3は「WebXR hit testing の回帰を修正」と記す [S15]。Appleの非公開設定で有効な可能性がある（推測）。
- visionOSの `isSessionSupported('immersive-ar')` は、非対応なのに `true` を返す不具合が2026-01に修正された [S11]。**能力検出はAPIの返り値だけに頼れない**実例である。仕様も、この関数の偽陽性を一定程度許容している [S1]。
- Chrome Platform StatusはWebXR×WebGPUを「No active development」とする [S5]。一方でソースには `WebXRGPUBinding: experimental` が残る。Chromeでの出荷時期は不明。

### `<model>` とImmersive API

- iOS / iPadOS / macOS 27でも使えるようになった。Chrome系とFirefoxは未対応 [S9][S15]。
- visionOS 27では `requestImmersive()` により、モデルをページの周囲に環境として開ける。ユーザー操作が必須で、Digital Crownでいつでも閉じられる。WebXRと違い、元のページは残る [S23]。
- inline時は原点がレイヤー中央でCSS基準の縮尺、immersive時は原点が足元の床で実寸になる [S23]。**同じ要素でも座標系が切り替わる**。
- 紹介例は環境や展示が中心。複数の独立オブジェクトを掴んで動かす用途の根拠は見つからず、PoC「箱を掴んで運ぶ」の土台には弱い（推測）。

## 3. 座標・時間・入力・権限・ライフサイクル

| 項目 | WebXRの規定 [S1] | 共通化での注意 |
|---|---|---|
| 座標 | 単位はメートル、床基準の空間はYが上、レイの向きは-Z。poseは常に「あるXRSpaceから見た別のXRSpace」。グローバルな世界座標はない | Coreのposeは必ず基準空間を伴う型にする |
| reference space | `viewer` / `local` / `local-floor` / `bounded-floor` / `unbounded` | `local` の原点は開始時の頭の近く、向きは基盤の慣習に従う。`unbounded` は原点が時間とともに流れうる |
| 床の高さ | 不明なら推定値。フィンガープリント対策で丸められる（1cmの丸めを推奨） | 床を正確な基準面として扱わない |
| 原点の変更 | `reset` イベントで通知 | 保存済み座標の扱いをAdapterの契約に含める |
| 時刻 | `DOMHighResTimeStamp`（ms）。`predictedDisplayTime` は表示予定の平均時刻 | Chromeでは未提供。rAFの時刻で代替し、精度の区分を付ける |
| 速度 | `linearVelocity` 等は `null` がありうる | 投げる動作は自前の推定を用意する |
| 主操作 | `selectstart → select → selectend`。`squeeze*` は別系統 | 「掴む」をsqueezeに固定しない。visionOSのつまみはselectで届く |
| targetRayMode | `gaze` / `tracked-pointer` / `screen` / `transient-pointer` | 列挙値の分岐をアプリへ漏らさない |
| 開始条件 | immersiveは原則としてユーザー操作（transient activation）が必要 | 起動直後の自動入場を共通APIで約束しない |
| 権限 | requiredFeatures / optionalFeaturesをセッション開始時に宣言。Permissions Policyは `xr-spatial-tracking` | 能力は起動前に宣言する形にする。途中追加は原則できない前提で設計 |
| 状態 | `visible` / `visible-blurred` / `hidden` | blurred中は入力が処理されず、入力poseも `null`。hidden中はフレームが来ない |
| 排他性 | immersiveセッションは同時に1つで、デバイスの表示を排他利用 | 共有空間の抽象とは両立しない。別のscene種別にする |

visionOSの `transient-pointer` の挙動 [S13]:

- 何もしていない間、`inputSources` は空。つまむと追加され、離すと削除される。
- `targetRaySpace` は開始時の視線方向で初期化され、その後は手の動きで変わる。視線そのものは追従しない。
- `gripSpace` はつまんだ指の位置で、近くの物の操作に使う。
- `hand-tracking` を許可した場合、手は先頭2件の常在入力として届くが、イベントは発火しない。
- したがって、注視中の強調表示（hover）をアプリが描くことは、WebXR経由では原理的にできない（視線が渡らないことからの帰結）。

「箱を掴んで運ぶ」の共通化は可能（判断）: 開始時の `targetRaySpace` で対象を決め、`gripSpace` の相対移動で運ぶ。この方式はQuestのコントローラーや手にも当てはまる。

Android XRのChromeでは、WebXR利用に3Dマッピングとカメラ追跡の権限が必要で、手・顔・目は別の権限になる。許可はドメイン単位で保存され、複数あれば1件ずつ尋ねられる [S17]。

## 4. ライブラリの現状

| 名前 | 版 / 公開日 | ライセンス | 要点 | 出典 |
|---|---|---|---|---|
| three.js | 0.188.0 / 2026-12-21 | MIT | `XRManager` がWebGPUセッションに対応し、`webgpu` featureを要求する。`transient-pointer` の専用処理は配布物の `src` と `examples/jsm` に見当たらない | [S24] |
| Babylon.js core | 9.40.0 / 2026-12-14 | Apache-2.0 | WebGPU用のprojection / compositionレイヤー実装あり。平面・メッシュ・アンカー・深度・手・身体など機能モジュールが広い | [S24] |
| @react-three/xr | 6.6.32 / 2026-10-13 | MIT相当の本文（npm表記は `SEE LICENSE IN LICENSE`） | `transient-pointer` を処理し、IWERに依存 | [S24] |
| IWSDK（Meta） | 1.3.0 / 2026-12-22 | MIT | three.js + ECS。掴む・移動・空間音響・物理を内蔵し、AIエージェント向けの操作・検査ツールを持つ | [S24][S25] |
| IWER | 2.10.0 / 2026-12-22 | MIT | WebXRのJSエミュレーション。縮小版は約424KB | [S18][S24] |
| WebSpatial SDK | 2.0.0 / 2026-08-21 | MIT | React向け。Webview+ネイティブシェル | [S21][S24] |
| webxr-polyfill | 2.0.3 / 2020-05-13 | Apache-2.0 | 6年以上更新なし。採用しない | [S24] |

**構想に不利な点**: 「AIが使いやすい空間フレームワーク」はIWSDKが前面に出しており、Web・Quest領域では先行者がいる。IWERにはコーディングエージェント向けMCPブリッジもある [S18]。AI対応だけでは差別化にならない。

## 5. Webがネイティブに対して得られないもの

| 項目 | 状態 | 性質 |
|---|---|---|
| 他アプリとの共存（shared space / volume） | WebXRのimmersiveは排他利用 [S1]。3D物体だけを他アプリの隣に置く手段はない | 仕様上の限界。WebSpatialのような独自シェルが要る |
| visionOSのパススルーMR | `immersive-ar` 非対応 [S10] | 実装上の限界で、将来変わりうる |
| 視線データ | `transient-pointer` で開始時の方向のみ [S13] | プライバシー設計による。visionOSはネイティブ側でも視線をアプリに渡さない（この点は本調査の範囲外。visionOS担当の資料で確認すること） |
| パススルー映像の画素 | WebXR層からは取得不可 [S16]。別APIのカメラ取得は環境依存 | 設計による制限 |
| OSによる照明・影・遮蔽の合成 | アプリが自前で描くため、深度や光推定から近似する | 描画方式の差 |
| バックグラウンド動作 | `hidden` 中はフレームが来ない [S1] | 仕様上の限界 |
| ストア配布 | QuestはPWAとして可能（TWA、Bubblewrap）。WebXRへ直接入る形も選べる [S26] | Questでは不利が小さい |

逆にWebの利点は、URL配布、審査が不要なこと、1つのコードでQuest / Android XR / visionOS（VRのみ）に届くことである。

## 6. Webview+ブリッジの余地

| 方式 | 実例 | 利点 | 難点 |
|---|---|---|---|
| A. HTMLをネイティブの面・体積として配置 | WebSpatial（visionOS、PICO OS 6） [S21][S22] | 共有空間で共存できる。3DはOS側のエンジンが描く | 毎フレームのJS往復を前提にしにくい。React必須の構成が中心。対応環境ごとにシェルが要る |
| B. WebXR互換ランタイムをネイティブで提供 | `@iwer/native`（Quest 3 / 3Sで試験、arm64のみ） [S20] | 既存のthree.jsコードがそのまま動く | DOM・CSS・WebGPUなし。APKに約47MB追加。visionOS非対応。alphaで本番非推奨と明記 |
| C. WebviewのJSを論理だけに使い、描画はネイティブ | 本調査では確立した実例を未確認 | 共通コードをTypeScriptで書ける | 手の追従など高頻度処理で遅延が出る恐れ（未測定） |

- 埋め込みWebviewでのWebXR利用は当てにできない。BCDではAndroid WebViewは `XRSystem` 非対応 [S9]。visionOSの `WKWebView` は、Safariでは動くが `WKWebView` では動かないという開発者報告がある（検索抜粋のみ [S27]）。
- 推測: Aで「箱を掴んで運ぶ」なら、ドラッグ中の追従をネイティブ側に任せ、開始・終了と間引いた位置だけをJSへ返す設計が現実的。**意図をCoreで宣言し、実行を各環境へ委ねる**という本構想の方針とも合う。往復遅延はPoCで測る必要がある。

## 7. CIでのヘッドレス検証

手元の確認 [S29]: Linuxのヘッドレス Chromium 159で `navigator.xr` は存在するが、対応は `inline` のみで、`immersive-vr` / `immersive-ar` は `false`。`navigator.xr.test` もない。WebGL2は動作し、WebGPUのadapterは既定で `null`、SwiftShader用の起動引数を付けると取得できた。つまり**IWERなどの注入が必須**である。

IWER自身のCIは `ubuntu-latest` 上でPlaywright + ヘッドレスChromium + SwiftShaderを使い、セッション、フレーム、入力、手、アンカー、平面、メッシュ、hit test、WebGPUバインディングのテストを置いている [S19]。

| 検証項目 | CIで可能か | 手段・理由 |
|---|---|---|
| 開始・終了、featureの要求と拒否 | ○ | IWER |
| 頭・手・コントローラーのposeを与えて「掴む→運ぶ→離す」 | ○ | IWER（操作の記録・再生機能もある） |
| 平面・メッシュ・hit test | ○ | `@iwer/sem` の合成環境 |
| WebGL / WebGPU描画の画像比較 | △ | ソフトウェア描画。実GPUとの差と、速度の低さがある |
| visionOS型の `transient-pointer` 入力 | **自作が必要** | IWERに型の定義はあるが、これを生成する入力デバイスがない [S18] |
| user activationが必須であること | × | IWERの `requestSession` に検査がない [S18]。本物より甘く通る |
| 権限ダイアログ、OSによる中断、Digital Crown | × | 実機のみ |
| Quest以外の機種設定 | △ | 同梱の設定はMeta機のみ。自作の設定を渡す |
| 遅延・フレームレート・発熱・追跡品質 | × | 実機のみ |
| Safari固有の挙動 | × | PlaywrightのWebKitはvisionOS Safariではない。visionOS Simulatorが別途必要（macOS） |

- **WebXR Test API** は、ブラウザ実装の検証に使う `navigator.xr.test` の仕様。入力、平面、深度、アンカー、可視状態の変化まで模擬できる [S7] が、通常版Chromiumには露出していない [S29]。アプリの検証ならIWERが現実的。ただし、このAPIの「フェイクデバイス」の形は自前Contract Testの手本になる。
- **WPT**: `webxr` 配下は184ファイル。2026-12-24のEdge 161の実行では、小テスト1371件中733件が合格し、156ファイルがエラー終了だった [S28]。CI環境にXRランタイムがない影響も考えられ、この数字を実装品質と読んではいけない。

推奨するテスト層（判断）:

1. Coreは純粋な論理テスト（ブラウザ不要、時刻とposeを注入）。
2. 全Adapter共通のContract Test。`常在入力型` と `一時入力型` の2種のフェイクを必須にする。
3. Web AdapterはPlaywright+IWERで結合テスト。
4. 実機項目は手動の検証表に分け、機種・OS版・日付を記録する。

## 未確認・要実機検証

- visionOS 27.3で実際に許可されるfeatureの一覧（hit test、quad layer、`unbounded`、`predictedDisplayTime`、DOM overlay）。
- Android XR実機のChromeでのPlane / Layers / 視線系入力の挙動と、`transient-pointer` を使うかどうか。
- `WKWebView`（visionOS 27）とAndroid WebView（Android XR）での `navigator.xr` の有無。前者は開発者報告、後者はBCDのみが根拠。
- Quest BrowserのWebXR×WebGPUの安定性と性能。156は2026-11公開で新しく、foveation等は8月時点で実験扱いだった [S14]。
- `@iwer/native` がAndroid XR機で動くか。開発元はQuest 3 / 3S以外を未試験と記す [S20]。
- WebSpatialのJS⇔ネイティブ往復遅延と、連続ドラッグの追従性。
- iOS Safariの `immersive-ar`。公開ソースに試作があるが、出荷予定は不明。
- Quest BrowserのDOM overlayの実表示（APIの有無と表示は別問題）。
- [S14] のリリースノートは、Meta自身がAIによる要約と記しており、細部の正確さに限界がある。
- [S16] はQuest 2 / Pro時代の記述を含み、アンカー数の上限などが現行機に当てはまるか不明。

## 出典

確認日はすべて2026-12-24。

| 番号 | URL | 版・更新日 | 取得方法 |
|---|---|---|---|
| S1 | https://www.w3.org/TR/webxr/ 、 https://github.com/immersive-web/webxr （16c384c） | CRD 2026-12-04 | 仕様ソース本文確認（該当節） |
| S2 | https://www.w3.org/TR/webxr-ar-module-1/ 、 /webxr-hand-input-1/ 、 /webxr-hit-test-1/ 、 /webxrlayers-1/ 、 /webxr-depth-sensing-1/ 、 /webxr-lighting-estimation-1/ 、 /webxr-dom-overlays-1/ 、 /webxr-gamepads-module-1/ | 表に記載 | 段階と日付を本文確認 |
| S3 | https://immersive-web.github.io/anchors/ 、 /plane-detection/ 、 /real-world-meshing/ 、 /body-tracking/ 、 https://github.com/immersive-web/marker-tracking | 表に記載 | 段階・日付をソースで確認 |
| S4 | https://github.com/immersive-web/WebXR-WebGPU-Binding （explainer.md） | 7e71178 / 2026-12-15 | 本文確認 |
| S5 | https://chromestatus.com/feature/5077077997649920 、 /6634466544058368 、 /5177993049800704 、 Chromium main `runtime_enabled_features.json5` | 2026-10-26更新（WebGPU項目） | 公開APIとソースを確認 |
| S6 | https://immersive-web.github.io/model-element/ | 2026-12-17 | ソースの状態欄と変更履歴を確認 |
| S7 | https://immersive-web.github.io/webxr-test-api/ | 2026-11-17 | IDLを確認 |
| S8 | https://www.w3.org/TR/webgpu/ 、 https://www.w3.org/TR/WGSL/ | 表に記載 | 段階と日付を本文確認 |
| S9 | https://www.npmjs.com/package/@mdn/browser-compat-data | 8.1.14 / 2026-12-17 | データを機械抽出 |
| S10 | https://developer.apple.com/videos/play/wwdc2026/8004/ | WWDC26 | 書き起こしと要約を確認 |
| S11 | https://bugs.webkit.org/show_bug.cgi?id=305459 、 https://bugs.webkit.org/show_bug.cgi?id=315157 | 2026-01-14 / 2026-05-21修正 | 本文確認 |
| S12 | https://github.com/WebKit/WebKit （`PlatformEnable.h`、`PlatformEnableCocoa.h`、`UnifiedWebPreferences.yaml`、`PlatformXRARKit.mm`） | main、確認日時点 | ソース確認。Apple製品の非公開設定は含まれない |
| S13 | https://webkit.org/blog/15162/introducing-natural-input-for-webxr-in-apple-vision-pro/ | 2024-03-19 | 本文確認。古い記事のため現行版での再確認が必要 |
| S14 | https://developers.meta.com/horizon/documentation/web/browser-release-notes/ | 158.0 / 2026-12-14 | 本文確認 |
| S15 | https://developer.apple.com/documentation/safari-release-notes （18、26、26.2、27、27.3） | 27.3 / 2026-12-14 | 本文確認 |
| S16 | https://developers.meta.com/horizon/documentation/web/webxr-mixed-reality/ | 更新日不明 | 本文確認 |
| S17 | https://developer.android.com/develop/xr/web | 2026-12-10 | 本文確認 |
| S18 | https://github.com/meta-quest/immersive-web-emulation-runtime （packages/iwer、sem、extension-bridge） | a0d256a / 2026-12-23 | ソース確認、実行なし |
| S19 | 同上（`.github/workflows/test.yml`、packages/e2e） | 同上 | ソース確認、実行なし。合否の結果は未確認 |
| S20 | 同上（packages/native/README.md）、 https://www.npmjs.com/package/@iwer/native | 2.10.0 / 2026-12-22、初公開2026-11-21 | 本文確認、実行なし。READMEは未公開の次版の構成を含む |
| S21 | https://github.com/webspatial/webspatial-sdk | 347d6ab / 2026-12-17 | READMEと能力仕様を確認 |
| S22 | https://webspatial.dev/docs/introduction/getting-started | 更新日不明 | 本文確認 |
| S23 | https://developer.apple.com/videos/play/wwdc2026/320/ | WWDC26 | 書き起こしを確認 |
| S24 | https://registry.npmjs.org/ （three、@babylonjs/core、@react-three/xr、@pmndrs/xr、@iwsdk/core、iwer、@webspatial/react-sdk、webxr-polyfill） | 表に記載 | レジストリ情報を確認。前6件は配布物も展開して確認、実行なし |
| S25 | https://iwsdk.dev/ 、 https://github.com/facebook/immersive-web-sdk | 確認日時点 | 本文確認 |
| S26 | https://developers.meta.com/horizon/documentation/web/pwa-overview/ | 2026-07-22 | 本文確認 |
| S27 | https://developer.apple.com/forums/thread/749924 | 不明 | **検索抜粋のみ** |
| S28 | https://wpt.fyi/results/webxr | Edge 161.0.4465.0 / 2026-12-24 | 公開APIを集計。同時に取得した他ブラウザの実行には結果がなかった |
| S29 | 手元での機能検出（自作HTML、Chromium 159ヘッドレス、Linux） | 159.0.8154.112 | 実行して確認 |
