# 03 visionOS / RealityKit / ARKit / SwiftUI / Compositor Services

> **相互レビューによる訂正（2026-12-24）** — 本文は調査時の記録として残し、食い違う箇所はこちらを優先する。
> - `ManipulationComponent` は離すと元の位置へ戻る `releaseBehavior = .reset` が既定。運ぶには `.stay` の明示が必要（08 項目3c）
> - 「システムがtransformを直接書く」は公式に明記された事実。競合時の挙動と、Volumeで許可が不要かどうかは未確認（08 項目3b・3d）

確認日: 2026-12-24 (UTC)。文書・公開ソースの確認のみで、ビルドと実機検証はしていない。以下の「できる」はすべて「文書上は」の意味。
表記: **[推測]** は筆者の推論。出典番号のない含意・提案も筆者の判断。

## 結論（設計への含意）

1. **visionOSでは「誰が描くか」がアプリの置き場所を決める。** 他アプリと共存するウィンドウ・ボリュームに立体を出すならRealityKit（または`<model>`等のWeb要素）が必要で、自前Metal（Compositor Services）はImmersive Space専用 [S8][S9][S30]。共通層が自前描画だけを前提にすると、ボリュームという固有機能を失う。
2. **PoCの「箱を掴んで運ぶ」は、手の座標を取らずに実現できる。** `ManipulationComponent`（visionOS 26+）が移動・回転・拡縮・持ち替え・音まで提供し、エンティティのtransformをシステムが直接書き換える [S12]。共通APIは「手の関節で掴みを判定」ではなく「この物体は掴める」という**意図の宣言**にし、結果をイベントで受け取る形が合う。
3. **transformの所有者が操作中はOS側へ移る。** 共通Coreが毎フレームtransformを上書きする一方向同期は、この部品と衝突する **[推測]**。所有権の移譲（core→platform→core）をPlatform Interfaceの契約に入れるべき。
4. **視線は権限の有無にかかわらず取得できない。** `gaze`は「未許可」ではなく「存在しない能力」。ホバー表現は宣言だけを渡し、結果はアプリに届かない [S10][S11]。
5. **Capabilityは真偽値では足りない。** 同じデータでも「場面（Shared/Full）」「権限」「entitlement」「実機/Simulator」「OS版」で変わる。取得不能時に**エラーでなく恒等変換が返る**例もある（頭アンカー）[S15]。状態を型で区別し、無言の偽データを上位へ流さないこと。
6. **CからもARKitとCompositor Servicesを使える。** 両者にC APIがある [S8][S17]。一方RealityKitとSwiftUIはSwift前提。共通CoreをRust/C++にする場合も、**visionOS AdapterはSwift実装が必須**になる。
7. **「共通ロジック＋RealityKit描画」はすでに2例ある。** Unity PolySpatialと、Apple自身のGodotRealityKit（MIT）[S26][S27]。後者は生成コードを除き約3万行。汎用のシーングラフ/マテリアル変換に踏み込むと同規模の保守負担を負う。本構想は変換対象を小さく固定するか、描画をネイティブ側に任せるべき。
8. **WebXRだけでvisionOSを代替できない。** Safariは`immersive-vr`のみ既定で有効。AR moduleは既定無効で、WebKitソースではvisionOS向けにコンパイル対象ですらない [S20][S21]。現実空間に箱を置く体験はネイティブAdapterが必要。
9. **CIは可能だが、検証できる範囲は狭い。** GitHubの`xcode-27` runnerでvisionOS SDKとSimulatorが使える [S23]。ただしARKitの主要providerとアクセサリ追跡は実機専用と考えて計画する。

## 1. 現行版

| 対象 | 現行正式版 | 備考 |
|---|---|---|
| visionOS | 27.3.1 (24N340)、2026-12-21 | 27.4はbeta [S1] |
| Xcode | 27.3 (27C47)、2026-12-14 | macOS Tahoe 26.6以降が必要 [S1][S2] |
| Swift | Xcode 27.3同梱は6.4系。OSS toolchainの最新タグは6.4.4 | [S2][S24] |
| App Store提出条件 | Xcode 26以降＋visionOS 26以降のSDK | [S3] |
| 開発機 | Appleシリコン搭載Mac | [S4] |

visionOS 27の主な追加 [S5][S6]: 物理空間への照明・布シミュレーション等のRealityKit機能、物体追跡の高頻度化とiOSへの展開、他社製の空間アクセサリ対応、`ARKitCoordinateSpaceProviding`によるSwiftUI/RealityKit/ARKit間の座標変換。27.3で空間アクセサリを同時に2個追跡できるようになった [S7]。

**最低対応版の提案**: `ManipulationComponent`とアクセサリ追跡がvisionOS 26.0以降なので、PoCは26.0を下限とし、27固有機能はcapabilityで分ける。

## 2. 場面（Scene）と利用可能データ

| | Window | Volume | Immersive Space (mixed / progressive / full) |
|---|---|---|---|
| 他アプリとの共存 | する (Shared Space) | する | 他アプリのウィンドウは隠れる [S9] |
| 同時数 | 複数 | 複数 | **OS全体で1つ** [S9] |
| 配置の決定権 | システムとユーザー | 同左。表示後にアプリは位置・サイズを直接変更できない [S13] | アプリ |
| スケール | 動的（距離で見かけの大きさを保つ） | 固定（遠いほど小さい）[S13] | 実寸 |
| 立体の描画 | RealityKit | RealityKit | RealityKit、またはMetal |
| 手・平面・メッシュ | 不可 | 不可 | 可（要許可）[S14] |
| 頭（デバイス）姿勢 | 不可 | 不可 | 可（許可不要）[S15] |
| 空間アクセサリ | 未確認 | **可**（要許可、visionOS 26+）[S16] | 可 |

- 一般則は「ARKitデータはFull Spaceでのみ」[S14]。ただしアクセサリ追跡（ボリュームで動く公式サンプル [S16]）と、enterprise向けカメラ（26以降はimmersive space不要 [S19]）は例外。**古い一般則をハードコードせず、provider単位で条件を持つ**必要がある。
- progressive/fullでは開始位置から約1.5 mの境界がある [S11]。広い空間を歩くアプリはmixedを前提にする。
- Quest等の「没入が既定」と異なり、起動時の既定はウィンドウ。最初から没入で開くにはInfo.plist設定が要る [S9]。

## 3. 入力と視線プライバシー

| 手段 | アプリに届くもの | 許可 |
|---|---|---|
| 視線ホバー | **何も届かない**。`HoverEffectComponent`等の表現だけを宣言 | 不要 [S10][S18] |
| 見てつまむ（システムジェスチャ） | 対象エンティティ、3D位置、`selectionRay`、`inputDevicePose`、左右、phase | 不要 [S18] |
| `ManipulationComponent` / `.manipulable` | 操作の開始・持ち替え・更新・解放・終了イベント | 不要と解釈 **[推測]**（許可の記載なし）[S12] |
| `HandTrackingProvider` | 手と関節の姿勢 | 要、Immersive Spaceのみ |
| 空間コントローラ（PS VR2 Sense等） | 姿勢・速度・角速度、aim/grip等の部位、ボタンはGameController経由 | 要 [S16] |

- `selectionRay`は「つまんだ瞬間に狙いを決めた線」で、常時の視線ではない。WebXRの`transient-pointer`も同じ考え方で、`targetRaySpace`は開始時に視線方向、その後は手に追従する [S22]。**「選択開始時のrayと、その後の手の姿勢を持つ一時的な入力源」はWebXRとvisionOSに共通の抽象として使える。**
- 逆に「常に存在するコントローラのray」を前提とする共通APIは成立しない。ホバーをイベントで通知するAPIもvisionOSでは実装できない。
- RealityKitの入力対象には`InputTargetComponent`と`CollisionComponent`が必要 [S18]。無いとイベントが届かないだけなので、Adapterが自動で付けるか検査するとよい。
- 自前Metal描画ではジェスチャ認識器を使えず、`onSpatialEvent`で受けて自分で当たり判定する。通知はmain threadで、描画threadとの同期が必要 [S8]。`ManipulationComponent`はRealityKitの部品なので、Metal経路では掴みを自作することになる。

## 4. ARKit

`ARKitSession`に必要なproviderを渡して`run`し、更新を非同期列で受ける。iOSのARKitとは**同名の別API**で、公式移行ガイドもARKitコードを再利用しないよう述べている [S25]。providerは互いに独立している。

| Provider | visionOS | 許可 / 条件 |
|---|---|---|
| WorldTracking（端末姿勢、WorldAnchor） | 1.0 (macOS 26) | 許可不要 [S14] |
| HandTracking | 1.0 | `NSHandsTrackingUsageDescription` |
| PlaneDetection / SceneReconstruction / ImageTracking | 1.0 | `NSWorldSensingUsageDescription` |
| ObjectTracking / RoomTracking / 環境光推定 | 2.0 | world sensingと解釈 **[推測]**（`requiredAuthorizations`で要確認） |
| AccessoryTracking | 26.0 | `NSAccessoryTrackingUsageDescription` [S16] |
| SharedCoordinateSpace | 26.0 | FaceTime外で使うにはenterprise entitlement |
| BarcodeDetection | 2.0 | enterprise entitlement。無ければ「効果なし」 |
| CameraFrame（メインカメラ） | 2.0 | enterprise entitlement＋`NSMainCameraUsageDescription` [S19] |

- **enterprise APIの条件** [S19]: 業務用途のみ、申請とライセンスファイル（期限あり）が必要、組織アカウント限定、配布は社内または限定配布。**OSSの共通機能には置けない。** 拡張APIの別パッケージとし、カメラ画像を使う機能（独自マーカー認識など）はvisionOSで不可を既定とする。
- 許可は拒否も後からの取り消しもあり得る。代替手段を用意するよう求められている [S14]。`requestAuthorization`で時期を選べるが、呼ばずに`run`するとその場で確認画面が出る。
- WorldAnchorはUUIDと姿勢だけがOSに保存され、意味付けはアプリが保存する。近くのアンカーしか通知されない [S15]。「全アンカー一覧」を前提にしない。
- 簡易経路として`SpatialTrackingSession`（iOS 18 / visionOS 2）がある。未使用時の`AnchorEntity`は追従するがtransformは読めない。`run`の戻り値で「非対応」と「未許可」を区別できる [S15]。**描画追従と座標読み取りは別の能力**として設計する必要がある。
- `SpatialTrackingSession`で読んだアンカー姿勢を別エンティティへ適用すると1フレーム遅れるため、描画は子として付けるよう指示されている [S15]。Coreが姿勢を受けて書き戻す方式は、手や道具への追従で遅延を生む。「何に付けるか」を渡すAPIが要る。

## 5. RealityKit

- ECSを持ち、`Entity`と`RealityView`は`@MainActor` [S28]。**共通Coreを別threadで動かす場合、反映は必ずmain actorへ集約**する。境界はエンティティ単位の細かい呼び出しでなく、1フレーム分の差分をまとめて渡す形がよい **[推測]**。
- 共有空間のアプリは描画サーバーへ変更を送り、最終描画は別プロセスが行う [S29]。アプリは描画パイプラインを直接握らない。
- Metalの独自シェーダーは持ち込めず、MaterialXに置き換える [S25]。**WGSL/GLSLの共通マテリアルは成立しない。** 共通化は基本形状＋PBR程度に限り、独自表現はNative APIへ逃がす。

### iOS / macOSとの共通範囲

| API | iOS | macOS | tvOS | visionOS |
|---|---|---|---|---|
| Entity / System / ModelComponent | ○ | ○ | 26+ | ○ |
| RealityView | 18+ | 15+ | 26+ | 1+ |
| HoverEffectComponent | 18+ | 15+ | – | 1+ |
| SpatialTrackingSession | 18+ | – | – | 2+ |
| ManipulationComponent | **–** | **–** | – | 26+ |
| ARKitSession | – | 26+（Mac→Vision Proの遠隔没入用） | – | 1+ |

出典は各APIのavailability表記 [S12][S15][S18][S28][S31]。`RealityView`の中身の型は、visionOSが`RealityViewContent`、他は`RealityViewCameraContent`と異なる。
**利点**: エンティティ構築とCoreの同期層は、macOS上の通常のユニットテストで検証できる見込み **[推測]**。

## 6. 座標・単位・時刻

| 項目 | visionOS | 共通層での扱い |
|---|---|---|
| RealityKit / ARKit | 1単位 = 1 m。前方は−Z（公式サンプルの配置値から読み取り [S15]）、右手系Y-up（一般知識、今回は仕様文を未確認） | WebXR/OpenXRと揃う見込み。Coreの正規座標に採用可 |
| SwiftUI | point。**visionOSではpointは画素でなく角度として定義** [S11]。Y軸は下向き | 固定係数でmへ換算しない |
| pt↔m | `PhysicalMetric` / `PhysicalMetricsConverter`。Sceneごとに異なり、変化時は再評価。`worldScalingCompensation`で実寸との差を扱う [S32] | 変換器はSceneに属する動的な値とする |
| 空間の変換 | `RealityCoordinateSpaceConverting`、`ARKitCoordinateSpace`（26+）、`coordinateSpace(correction:)`の全アンカー展開（27+）[S6][S33] | 変換はAdapterに閉じる |
| 補正の有無 | `.none`（計測向き）と`.rendered`（表示向き）[S33] | **Vicon等との比較では`.none`、表示では`.rendered`**。姿勢に補正種別を付ける |
| 原点 | Digital Crownの長押しで再センタリングされ、WorldAnchorの値も新原点基準に変わる [S15] | 原点変更イベント（`onWorldRecenter`、26+）が必須。生座標を保存しない |

- 行列名は`originFromAnchorTransform`（変換先From変換元）。共通APIでも同じ命名規則を勧める。
- **時刻**: `CACurrentMediaTime()`は`mach_absolute_time`を秒にした値 [S34]。端末姿勢の予測は表示時刻`presentationTime`で、手・アクセサリは`trackableAnchorTime`で問い合わせる [S34]。つまり**1フレームに「予測対象時刻」が2種類**ある。共通の`frame.time`1個では不足し、用途別の時刻と時計の識別子が要る。
- 予測姿勢の取得は計算負荷が高く、主に自前描画向けとされる [S34]。
- `handAnchors(at:)`は複数threadからの同時呼び出しが安全でない [S34]。

## 7. ライフサイクル

- `scenePhase`はViewで読むとScene単位、Appで読むと全体の集約値 [S35]。**単一の「アプリ状態」に潰すと情報が落ちる。**
- `openImmersiveSpace`は非同期で失敗し得る（既に開いている等）。必ず結果を見る。ユーザーはDigital Crownでいつでも閉じられる [S9][S36]。
- 最後の1つのSceneはプログラムから閉じられない。ウィンドウ→没入の移行は「開いてから閉じる」順にする [S9]。
- Compositor Servicesは別の状態機械（`paused → running → invalidated`）を持つ [S8]。フレーム提出が大きく遅れるとシステムがアプリを終了させる [S29]。
- 没入度はユーザーがDigital Crownで変え、`onImmersionChange`（2.0+）で通知される [S35]。
- 含意: 共通ライフサイクルは「セッション要求は要望にすぎず、拒否・縮小・外部終了がある」モデルにする。WebXRの`requestSession`とは近いが、ウィンドウが並存する点が違う。

## 8. 描画手段の比較

| 手段 | 場面 | 掴み・ホバー | 描画の自由度 | 適性 |
|---|---|---|---|---|
| RealityKit | Window / Volume / Immersive | システム提供 | 低〜中（MaterialX） | **PoCの第一候補** |
| Compositor Services＋Metal | Immersive（1.0からfull、2.0からmixed [S25]） | 自作 | 高 | 既存エンジン移植向き |
| `RealityRenderer` | 既存Metal処理に埋め込む | – | 中 | 補助用途 |
| Safari WebXR | `immersive-vr`のみ | 自作（transient-pointer） | WebGL、WebGPU（26.2+）[S20] | Web共通実装 |
| Safari `<model>` / 没入環境 | ページ内 / サイト提供の没入環境（27+）[S20] | 一部システム提供 | 低 | 宣言的な表示 |
| WKWebView内のWebXR | 公開APIなし（下記） | – | – | 採用しない |

- Metal経路は**C/C++/Rustだけではほぼ完結しない**。入口のSwiftUI `ImmersiveSpace { CompositorLayer }`はSwiftが必要で、以降の描画ループをCへ渡せる [S8]。
- **WKWebView内のWebXR**: WebKitのソースでは、XRセッション開始を`WKUIDelegatePrivate.h`の非公開delegate（`_webView:startXRSession...`）に委譲し、未実装なら`nil`を返して終わる [S21]。公開の`WKPreferences`/`WKWebViewConfiguration`にもXRの項目はない。したがって「WebXRアプリをWKWebViewで包んでネイティブアプリ化」は公開APIでは不可と判断 **[ソースからの推測、実機未検証]**。非公開APIの使用は審査上も避けるべき。
- WKWebViewで公開されているのは`allowsImmersiveEnvironments`（27.0+、既定NO）で、これは没入「環境」の表示でありWebXRではない [S21]。
- Safari 27.3に、CSS PortalsとConnected Volumetric Scenesのプレビュー（要feature設定）が入った [S20]。Web側が宣言的な立体UIへ進む動きで、**本構想のWeb層と将来重複し得る**。
- Vision ProでOpenXRアプリを使う公式経路は、PC等からのFoveated Streaming（26.4+、NVIDIA CloudXR）[S5]。端末上のOpenXR runtimeではない。

## 9. SimulatorとCI

**Simulatorでできること** [S37]: ポインタを視線、クリックをつまみとして模擬、ドラッグ、視点移動、複数の部屋シーン、SharePlayの模擬参加者。頭アンカーと端末姿勢の公式サンプルはSimulatorでも動くとされる [S15]。WebXRの`transient-pointer`も試せる（2024年の記事）[S22]。

**できないこと・信頼できないこと**
- アクセサリ追跡: 公式に非対応と明記 [S16]。
- 手・平面・シーン再構成・画像追跡: 公式フォーラムの複数投稿で非対応とされるが、2023〜24年の**検索抜粋のみ** [S38]。公式文書は「Simulatorのように非対応の文脈でproviderを渡すと`run`が失敗またはassertする」と述べる [S14]。必ず`isSupported`で分岐する。
- 性能の評価: 実機の性能・機能は再現しない [S37]。
- 描画構成: foveation等、実機と利用可能な構成が違う場合がある [S8]。

**GitHub Actions**（2026-12の公開イメージ情報）[S23]

| runner | Xcode | visionOS Simulator |
|---|---|---|
| `xcode-27` (arm64) | 27.0〜27.3（既定27.1。27.3の実体名は`Release_Candidate`だがbuildは正式版と同じ27C47） | 27.0、27.2 のruntimeを確認 |
| `macos-26` = `macos-latest` (arm64) | 26.0.1〜26.6（既定26.6）。**Xcode 27なし** | 26.2、26.4、26.5 |
| `macos-26-intel` | 26系SDKあり | runtimeの記載なし |

- 公開リポジトリでは標準runnerは無料枠の対象。larger runner（`-xlarge`等）は公開でも有料 [S23]。
- `macos-latest`のままではvisionOS 27 SDKでビルドできない。runner名とXcodeの版を固定する。
- 推奨CI: (1) CoreのテストはLinux、(2) Adapterのビルドと単体テストは`xcode-27`のSimulator、(3) 掴み・手・平面は実機チェックリスト。visionOS 27初期版ではSimulatorの起動遅延や停止がリリースノートに載っており [S2]、Simulatorテストを必須判定にする前に安定性を測る。

## 10. ライセンス

Xcode and Apple SDKs Agreement（EA2002）[S39]。以下は要約で、法的助言ではない。

- Appleソフトウェアの実行はApple製ハードウェア上のmacOSに限る。非Apple機での使用、それを他者に可能にすることも禁止。
- SDKの再配布、サブライセンス、サーバーへの掲載は禁止。SDKだけを分離して使うことも明示的に禁止。
- visionOS等のSDKは「対象のApple製品向けアプリ」の開発・テストに限って使える。第三者への配布には別途Developer Programの契約が必要。

**含意**: リポジトリにはSDKのヘッダ、`.swiftinterface`、サンプルコードの写しを入れない。LinuxだけでvisionOS Adapterをビルドする構成は不可で、利用者にもMacが必要。APIメタデータをAI向けに機械生成する場合、**SDK由来の生成物を公開してよいかは要確認**。自作API側から生成すれば問題を避けられる。

## 11. 外部エンジンの参入形と重複

| | 描画経路 | 確認した制約 |
|---|---|---|
| Unity PolySpatial 4.0.1 [S26] | Window / Metal / RealityKit / Hybridから選択 | Pro・Enterprise・Industry契約限定。RealityKitモードは一部機能が非対応、追加負荷あり。ARKitデータはImmersive Spaceのみ |
| Godot 4.8 [S27] | 自前Mobile rendererでCompositor Services | immersiveはMobile rendererのみ。C#はvisionOS非対応 |
| GodotRealityKit 1.2.0（Apple、MIT）[S27] | GodotのシーンをRealityKitへ変換し、Volumeに対応 | GLSL不可（Visual Shaderは変換）、影付き点光源不可。Godotのforkに依存 |

- どちらも同じ結論に達している: **論理は共通、描画は2系統、機能差は表で明示**。Capability設計の先行例として参照できる。
- GodotRealityKitは生成コードを除く本体が約3.0万行（うちSwift約4,100行、残りはObjective-C++等。空行・コメント込みの筆者計測）。Swiftを薄いbridgeにする構成も参考になる。
- **重複の指摘**: Godot 4.8はvisionOS・OpenXR・WebXRを1つのエンジンで扱い、Volumeもプラグインで扱える。「複数XR環境で同じアプリを動かす」だけでは差別化にならない。本構想の独自性は、エンジンを持ち込まず、ネイティブUIと既存アプリに組み込める軽さに置く必要がある **[推測]**。

## 12. Swiftと他言語・他環境

| 経路 | 公式状況 | 評価 |
|---|---|---|
| Swift → C | 標準で可。ARKitとCompositor ServicesにC APIあり [S17] | 最も安定 |
| C → Swift | `@c`属性（Swift 6.3+）でCヘッダを生成 [S24] | Adapter境界に使える |
| Swift ⇔ C++ | 双方向で対応（5.9+）。右辺値参照の関数や可変長templateなどは不可で、「仕様は変わり得る」と明記 [S24] | 公開境界には不向き。C ABIを勧める |
| Rust → visionOS | `aarch64-apple-visionos`と`-sim`はTier 2（rustupで配布。visionOS SDKが必要）[S40] | Core候補として成立 |
| Swift → Android | 公式SDK（6.3で初の正式版、現行6.4.4）。Kotlin/Javaとはswift-javaでJNI連携 [S24] | 可能。Jetpack XRを直接扱う実績は未確認 |
| Swift → Wasm | 公式SDK（6.2+、現行6.4.4）。Windowsホスト未対応、小型化に効くEmbedded Swiftは実験的 [S24] | 可能。配布サイズは要測定 |

**含意**: 「Core = Swift」は2026年時点で非現実的ではない。ただしWebではサイズとDOM/WebXR連携、AndroidではJNIが課題になる。C ABIを持つRust CoreとSwift Coreを、同じPoC仕様で「Wasmサイズ・呼び出し往復コスト・ビルド手順数」により比較してからADRで決めるのがよい。Coreが小さい（状態と意図の記述だけ）なら、言語共有をやめて**スキーマと適合テストだけを共有する案**も比較対象に含めるべき。

## 13. PoCへの提案（visionOS側）

1. 共通の意図: `grabbable(box, allow: translate|rotate)` ＋ `onGrabStart / onMoved / onReleased`。
2. 実装A（ネイティブ基準）: Volume＋RealityKit＋`ManipulationComponent`。許可ゼロ。
3. 実装B（共通層）: 同じ画面をAdapter経由で実装し、Aとのコード量・遅延・失われた機能を比較。
4. 拡張: Immersive Spaceで平面に置く（world sensingの許可・拒否・取り消しを含む）。
5. 固有機能の残存確認: 視線ホバー、両手の持ち替え、システム音がBでも残るか。
6. 注意: Volumeの外へは箱を運べない（境界で切れる）**[推測]**。「運ぶ」距離を仕様に含めるならVolumeとImmersiveで別の受け入れ条件が要る。

## 未確認・要実機検証

- `ManipulationComponent`がShared SpaceのVolume内で許可なしに全操作できるか。操作中にアプリがtransformを書いた場合の挙動。
- `ManipulationComponent`のSimulatorでの再現範囲（両手操作、持ち替え）。
- 手・平面・シーン再構成・画像追跡の、visionOS 27 Simulatorでの`isSupported`の実値。
- `ObjectTracking` / `RoomTracking` / 環境光推定が要求する許可種別。
- WorldAnchorの許可: Appleは「world trackingは許可不要」[S14]、Unityの文書はworld anchorsをWorld Sensingに分類 [S26]。**両者が食い違う**。
- WKWebViewでのWebXR不可（ソースからの推測）、およびSafari 27.3実機のfeature flag既定値。WebKitのmainブランチは出荷版と一致するとは限らない。
- 27.3でWebXR hit testの修正が載っているが [S20]、visionOSでの提供を意味するかは不明（WebKitの既定値は無効）。
- `mach_absolute_time`系の時刻と外部トラッカー（Vicon等）の時刻同期の精度。端末スリープ時の扱い。
- Core→main actor→描画サーバー経路の遅延、C ABI越しの差分反映のコスト。
- GitHub runner上のvisionOS Simulatorの起動時間・安定性、Metal/RealityKit描画の可否。
- 空間アクセサリをWindow型のSceneで使えるか。RealityKitの手系・軸の仕様文。
- SDK由来の生成メタデータの公開可否（法務判断）。

## 出典

確認日はすべて2026-12-24。Apple文書のうち「JSON」は `developer.apple.com/tutorials/data/documentation/<path>.json` の本文を取得したもの（個別の更新日表示なし。対象版はavailability表記による）。

| # | URL | 版・更新日 | 取得方法 |
|---|---|---|---|
| S1 | https://developer.apple.com/news/releases/ | 2026-12-21分まで | 本文確認 |
| S2 | https://developer.apple.com/documentation/xcode-release-notes （xcode-27, xcode-27_3） | 27.0 / 27.3 | 本文確認 (JSON) |
| S3 | https://developer.apple.com/news/upcoming-requirements/ | 確認日時点 | 本文確認 |
| S4 | https://developer.apple.com/documentation/visionos | – | 本文確認 (JSON) |
| S5 | https://developer.apple.com/visionos/whats-new/ ・ documentation/foveatedstreaming | visionOS 27 / 26.4+ | 本文確認 |
| S6 | https://developer.apple.com/documentation/updates/arkit | June 2026 | 本文確認 (JSON) |
| S7 | https://developer.apple.com/documentation/visionos-release-notes （visionos-27, 27_3） | 27.0 / 27.3 | 本文確認 (JSON) |
| S8 | https://developer.apple.com/documentation/compositorservices/drawing-fully-immersive-content-using-metal ・ …/compositorservices | visionOS 1.0+ | 本文確認 (JSON) |
| S9 | https://developer.apple.com/documentation/visionos/presenting-windows-and-spaces ・ swiftui/immersivespace ・ swiftui/immersive-spaces | – | 本文確認 (JSON) |
| S10 | https://developer.apple.com/documentation/visionos/adopting-best-practices-for-privacy | – | 本文確認 (JSON) |
| S11 | https://developer.apple.com/design/human-interface-guidelines/ （eyes, spatial-layout, immersive-experiences） | – | 本文確認 (JSON) |
| S12 | https://developer.apple.com/documentation/realitykit/manipulationcomponent ・ swiftui/view/manipulable(…) | visionOS 26.0+ | 本文確認 (JSON) |
| S13 | https://developer.apple.com/documentation/swiftui/windowstyle/volumetric ・ visionos/positioning-and-sizing-windows | – | 本文確認 (JSON) |
| S14 | https://developer.apple.com/documentation/visionos/setting-up-access-to-arkit-data ・ arkit/arkitsession/run(_:) ・ 各providerの頁 | – | 本文確認 (JSON) |
| S15 | https://developer.apple.com/documentation/visionos/placing-entities-using-head-and-device-transform ・ visionos/tracking-points-in-world-space ・ realitykit/spatialtrackingsession | visionOS 2.0 / 26.0 | 本文確認 (JSON) |
| S16 | https://developer.apple.com/documentation/arkit/tracking-accessories-in-volumetric-windows ・ arkit/accessoryanchor | visionOS 26.0 | 本文確認 (JSON) |
| S17 | https://developer.apple.com/documentation/arkit/arkit-in-visionos-c-api | – | 本文確認 (JSON) |
| S18 | https://developer.apple.com/documentation/swiftui/spatialeventcollection/event ・ realitykit/hovereffectcomponent ・ visionos/adding-3d-content-to-your-app | – | 本文確認 (JSON) |
| S19 | https://developer.apple.com/documentation/visionos/building-spatial-experiences-for-business-apps-with-enterprise-apis ・ visionos/accessing-the-main-camera | visionOS 26 | 本文確認 (JSON) |
| S20 | https://developer.apple.com/documentation/safari-release-notes （18, 26, 26_2, 27, 27_3） ・ https://webkit.org/blog/15865/webkit-features-in-safari-18-0/ | Safari 18〜27.3 | 本文確認 |
| S21 | https://github.com/WebKit/WebKit （UnifiedWebPreferences.yaml, PlatformEnableCocoa.h, WKUIDelegatePrivate.h, UIDelegate.mm, WKWebViewConfiguration.h） | mainブランチ、確認日時点 | ソース確認 |
| S22 | https://webkit.org/blog/15162/introducing-natural-input-for-webxr-in-apple-vision-pro/ | 2024-03-19（古い） | 本文確認 |
| S23 | https://github.com/actions/runner-images （README、images/macos/各Readme） ・ https://docs.github.com/en/actions/reference/runners/github-hosted-runners ・ docs.github.com/en/billing/reference/actions-runner-pricing | image 20261215〜20261216 | 本文確認 |
| S24 | https://www.swift.org/ （install/linux、swift-sdk-for-android・wasm getting-started、cxx-interop/status、blog/swift-6.3-released） ・ github.com/swiftlang/swift のタグ | 6.4.4 | 本文確認 |
| S25 | https://developer.apple.com/documentation/visionos/bringing-your-arkit-app-to-visionos | – | 本文確認 (JSON) |
| S26 | https://docs.unity3d.com/Packages/com.unity.polyspatial.visionos@4.0/manual/ ・ packages.unity.com | 4.0.1 | 本文確認 |
| S27 | https://github.com/apple/plugins-for-godot ・ https://godotengine.org/article/godot-apple-vision-pro/ ・ godotengine/godot-docs（exporting_for_visionos, visionos_intro） | commit d20bcf3 (2026-11-17)、記事 2026-12-01 | clone・本文確認 |
| S28 | https://developer.apple.com/documentation/realitykit （entity, system, realityview, modelcomponent） | – | 本文確認 (JSON) |
| S29 | https://developer.apple.com/documentation/visionos/understanding-the-visionos-render-pipeline | – | 本文確認 (JSON) |
| S30 | https://github.com/apple/plugins-for-godot/blob/main/godotrealitykit/README.md （描画方式の比較表） | 同S27 | 本文確認 |
| S31 | https://developer.apple.com/documentation/arkit/arkitsession ・ swiftui/remoteimmersivespace ・ realitykit/realityviewcameracontent ・ realitykit/realityrenderer | – | 本文確認 (JSON) |
| S32 | https://developer.apple.com/documentation/swiftui/physicalmetric ・ swiftui/physicalmetricsconverter | visionOS 1.0+ | 本文確認 (JSON) |
| S33 | https://developer.apple.com/documentation/arkit/arkitcoordinatespace ・ arkit/arkitcoordinatespaceproviding ・ realitykit/realitycoordinatespaceconverting | visionOS 26 / 27（`.none`/`.rendered`の用途は名称とS5・S16の記述からの解釈） | 本文確認 (JSON) |
| S34 | https://developer.apple.com/documentation/quartzcore/cacurrentmediatime() ・ arkit/worldtrackingprovider/querydeviceanchor(attimestamp:) ・ arkit/handtrackingprovider/handanchors(at:) ・ compositorservices/layerrenderer/frame/timing | – | 本文確認 (JSON) |
| S35 | https://developer.apple.com/documentation/swiftui/scenephase ・ swiftui/view/onimmersionchange(initial:_:) ・ swiftui/view/onworldrecenter(action:) | – | 本文確認 (JSON) |
| S36 | https://developer.apple.com/documentation/visionos/world （Hello World） | visionOS 26 | 本文確認 (JSON) |
| S37 | https://developer.apple.com/documentation/xcode/interacting-with-your-visionos-app-in-device-hub ・ xcode/running-your-app-on-simulated-or-physical-devices | Xcode 27 | 本文確認 (JSON) |
| S38 | https://developer.apple.com/forums/thread/738512 ・ 742775 ・ 733625 | 2023〜24年 | **検索抜粋のみ** |
| S39 | https://www.apple.com/legal/sla/docs/xcode.pdf | EA2002 | 本文確認 (PDF) |
| S40 | https://doc.rust-lang.org/nightly/rustc/platform-support/apple-visionos.html | nightly | 本文確認 |
