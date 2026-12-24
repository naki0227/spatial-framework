# 08 相互レビュー（事実検証）

確認日: 2026-12-24 (UTC)。01〜07のうち設計を左右する16項目を、一次資料を開き直して反証を試みた。**実機・ビルド・性能の検証はしていない**。「確認」は「文書上・ソース上で裏付けられた」の意味で、動作保証ではない。元の7文書は変更していない。

## 結論（設計への含意）

1. **最も重い修正は独自性の判断（項目15）。** 06は「RealityKitとJetpack SceneCoreの両方へ委譲するOSSは未発見」とするが、それを明示的に掲げるOSSが存在する。Googleの **Three-Live**（Apache-2.0、2026-10初公開）[S20][S21]。
2. **ただし完全な反例ではない。** Three-Liveの公開ソースでは、RealityKit側は実装があるが、SceneCore側は**空の既定実装を持つコールバック定義だけ**で、`androidx.xr.scenecore` への依存も、それを使う実装も無い [S22]。公式文書の「SceneCoreの部品を取り付ける」という説明と、公開コードに差がある。
3. 正確な表現は「**両OSへの委譲を掲げる先行OSSはある。両方のアダプターを実装・同梱したものは、今回の探索では未発見**」。隙間は「誰もやっていない」から「Googleのプロジェクトが同じ方向へ進行中で、SceneCore側が未充填」へ狭まる。
4. 機械可読な対応表をCIで検査する方式も、Three-Liveが実施済み [S23]。06の隙間2・3は「先行例なし」とは言えない。**比較対象にThree-Liveを加えるべき**。
5. **「箱を運ぶ」PoCは、既定値のままでは成立しない（項目3）。** visionOSの `ManipulationComponent` は、離すと元の位置へ戻る `.reset` が既定 [S4][S5]。`.stay` の明示が必要。03に記載が無い。
6. **Hermesの単体利用は07の記述より条件が良い（項目10）。** 本家が単体埋込みを案内し、JSIを安定APIと明記する [S15]。visionOS用バイナリの実在も配布物で確認した。
7. その他の主要な主張（視線の非開示、WebXRの制限、OpenXR spatial containerの批准、Kotlin/Nativeと.NETの非対応など）は、反証できなかった。

## 1. 判定表

| # | 主張 | 判定 | 検証結果 | 根拠 | 修正案 |
|---|---|---|---|---|---|
| 1 | visionOS SafariのWebXRは `immersive-vr` のみ | **確認** | WebKitのAR機能は既定で無効、かつコンパイル条件がiOSのみ。visionOSで設定項目を削除する修正も完了。WWDC26の質疑でも、AR対応の質問に対し没入専用と回答 | [S1][S2][S3] | 不要 |
| 2 | Compositor ServicesはImmersive Space専用。Volume内の3DはRealityKit等 | **確認** | `CompositorLayer` は「immersive spaceとともに使う」型と定義。AppleのGodot用プラグインの比較表でも窓・Volumeは対象外 | [S6][S7] | 不要 |
| 3a | `ManipulationComponent` はvisionOS 26以降 | **確認** | 対応表記はvisionOS 26.0のみ | [S4] | 不要 |
| 3b | システムがtransformを直接書き、共通Coreの毎フレーム上書きと衝突する | **確認（根拠を強化）** | 直接書くこと、自前の変換は子entityに置くことを公式が明記。同時に書いた場合の具体的な挙動は記載なし | [S4] | 03結論3は「所有権がシステム側」を事実、「競合時の挙動」を未確認に分ける |
| 3c | 既定値（03に記載なし） | **要修正（欠落）** | `releaseBehavior` の既定は `.reset`。WWDC25でも、離すと元へ戻るため `.stay` を設定すると説明。両手での拡縮も標準操作に含まれる | [S4][S5] | 03とPoC仕様に「`.stay` を明示、実寸の箱は拡縮を `.none`」を追加 |
| 3d | Volume / Shared Spaceで許可不要 | **確認不能** | 許可要求の記載が無いことしか確認できない。「不要」と明記した公式文も見つからない | [S4][S8] | 03の §PoC案「許可ゼロ」に「推測・実機確認要」を付ける |
| 4 | 視線はアプリに渡らない | **確認** | visionOSはシステムが入力を処理し、情報をアプリへ直接渡さないと明記。ホバーの見た目もシステムが適用 | [S8] | 不要。ただし**OpenXR等では許可を得て視線姿勢を取れる**ため、全環境共通の事実としては書かない |
| 5a | Jetpack XRの版・安定度 | **確認** | SceneCore安定1.0.1 / 1.1.0-alpha03、runtime 1.1.0-alpha04、ARCore安定1.0.0 / 1.1.0-alpha03。Compose for XRは1.0.0-rc02と1.1.0-alpha01で安定版なし | [S9] | 不要 |
| 5b | `MovableComponent` の3方式と `scaleInZ` | **要修正（補足）** | 既定 `true` は `createSystemMovable` だけ。`createCustomMovable` は**必須引数**、`createAnchorable` は**`false` 固定**で指定不可 | [S10] | 04 §A-5の表「同上」を方式別に書き分ける |
| 5c | `createAnchorable` の条件 | **要修正（欠落）** | 平面検出の設定と `SCENE_UNDERSTANDING_COARSE` 許可が必要。無許可では固定機能だけが無効。対象はPanel / glTF / Meshの3種で、他は例外 | [S10] | 04に許可と対象型を追記。許可なしのPoCでは使わない |
| 5d | `InteractableComponent` の入力源・hover・CANCEL | **確認（表現補足）** | hoverが届かないのは `GAZE_AND_GESTURE` と **`HEAD`**。CANCELは入力源の電池切れや種別の切替で届く | [S10] | 「視線由来」を2つの入力源名に置換 |
| 6 | `XR_EXT_spatial_container` は批准済み、実装確認はAndroid XRのみ | **確認** | 仕様定義に批准の印、1.1.63の変更履歴にも記載。Khronosは「2026年中に実装が展開見込み」と説明。Inventoryの**ランタイム側に掲載なし**、Android公式一覧はSpatial API Level 4以上で対応。Monadoはヘッダのみ | [S11][S12][S13] | 不要。Questの時期は未公表のまま |
| 7 | `@iwer/native` の実体と実験段階の表記 | **確認** | 2.10.0。説明文に実験的アルファ・本番不可と明記。試験はQuest 3/3S、arm64のみ、WebGPUは対象外 | [S14] | 不要 |
| 8 | ViroReact 3.6.0の対応表とvisionOSの制限 | **確認** | visionOSはガイドで「Preview」、ImmersiveSpace専用、Expo限定。部品の多くは実機未検証と自認。README・CHANGELOGにAndroid XR / Galaxy XRの記載なし | [S16][S17] | 不要。READMEの表は「対応」、ガイドは「Preview」と**公式内で温度差**がある点は併記が望ましい |
| 9a | Godot 4.8はvisionOSのXRモジュールを持つ | **確認** | 4.8-stableに存在、4.7.2-stableには無い。機能一覧は「没入体験は非対応」のままで文書が古い | [S18] | 不要 |
| 9b | 06「AppleのGodot用プラグインはURL・ライセンス未特定」 | **要修正** | `apple/plugins-for-godot`（MIT）が実在し、03は既に引用。窓・VolumeをRealityKitで描画できる | [S7] | 06を更新し、対応表の「没入」を「没入＋（プラグインで）窓・Volume」に |
| 10a | Hermesの公式ビルド済みvisionOSバイナリがある | **確認** | 本家公開の `hermes-ios` 260318099.0.9 を取得し展開。実機用約6.3MB、Simulator用約12.7MB（非圧縮）。チェックサム一致 | [S15] | 配布元が `repo.reactnative.dev` へ転送される点を追記。版とチェックサムを固定 |
| 10b | JITは使えない | **確認** | 設定ヘッダでmacOS系以外のAppleは無効 | [S15] | 不要 |
| 10c | 07「単体SDKとしての安定版規約を示さず、RN都合で変わり得る」 | **要修正（強すぎる）** | READMEは単体実行と他プログラムへの埋込みを案内し、**JSIを安定したC++ APIと明記**。版体系もRNから独立（日付＋bytecode版）。一方、統合文書は「現状薄い」と自認し、visionOS単体利用の手順・保証は無い | [S15] | 「JSIは安定と明記。ただしsemverではなく、visionOS単体利用の手順と保証は未提示」へ |
| 11 | Kotlin/Nativeと.NETはvisionOS非対応 | **確認** | Kotlin 2.5.0の公式表とターゲット定義に無し（masterにも無し）。.NET 10/11の対応OS表に無し。Godot文書も.NETランタイムの非対応を明記 | [S18][S19] | 不要 |
| 12 | Meta SDKのライセンスにOSS条項がある | **確認** | SDKの全部・一部を、**SDK自体がOSSライセンス等に服することになる形で**使用・再配布することを禁じる文言。Wearablesの規約にも同趣旨。第三者OSS部分は別扱い | [S24][S25] | 「OSSから依存参照すること自体の禁止」とは書かれていない。**SDK非同梱・別モジュール**を既定とし、可否の断定は避ける（法的評価は未確認） |
| 13 | Vicon DataStream SDKはMITで再配布可 | **確認** | 公式ページがMITを明記し、再配布可能と説明 | [S26] | 1.13.0同梱のLICENSEと第三者バイナリは未確認。同梱前に要確認 |
| 14 | WebSpatialの `supports()`・manifest・対応環境 | **確認（補足）** | 未知の名前は `false`、複数トークンはAND、同期、セッション中は不変。manifestの提供元はvisionOSが最初で、PICOは固定表。**coreの内蔵Androidアダプターは削除され、自前のホストシェルで統合する方針**。npmの環境別パッケージはvisionOS用のみ | [S27] | 01/06に「Androidは本家から外れ、外部シェルに委ねる方針」を追記。貢献案Eの難度評価に影響 |
| 15 | visionOSとAndroid XRの両方でシステム描画へ委譲するOSSは見つからない | **要修正** | §2参照 | [S20]〜[S23] | §2の文言へ |
| 16 | 出典URLが有効 | **要修正（5件）** | §3参照 | 実測 | §3参照 |

## 2. 項目15の反例: Three-Live

### 確認できたこと

- `google/three-live`、Apache-2.0、commit d9f3817（2026-12-24）。「Googleの公式サポート製品ではない」と明記。npm 2.0.1（2026-12-20）、初公開2026-10-12、当初はDeveloper Preview [S20][S21]。
- 1つのThree.jsスクリプトを端末上でGLB/USDZへ変換し、`userData.xr`（`grab`、`anchor`、`snapTo` 等の宣言）を各OSへ対応付ける設計。文書は、AndroidをFilament＋Jetpack XR SceneCore、iOS/visionOSをRealityKit、WebをWebXRとする [S21]。
- `parity.json` に機能×環境の状態とテストの場所を持ち、恒久的な例外には理由を必須とし、CIで検査する [S23]。

### 主張どおりではない点（ソースで確認）

| 観点 | 公開ソースの実態 [S22] |
|---|---|
| SceneCoreへの委譲 | `XRLiveSceneCoreHelper` はGLBから宣言を取り出す依存なしの解析器。取り付けは `SceneCoreComponentApplier<EntityT>` の空メソッドを**利用者が実装する**。リポジトリ内の実装はテスト用（entity型は文字列）だけ |
| Jetpack XRへの依存 | ビルド定義にあるのは手追跡用の別モジュール（`arcore` / `runtime` 1.0.0-alpha03）のみ。`scenecore` は無い |
| visionOSの掴み | `InputTargetComponent` と `HoverEffectComponent` を付ける。`ManipulationComponent` は使わず、ドラッグ操作はホスト側で接続する形 |
| visionOSの場面種別 | Swiftソースに `ImmersiveSpace` / Volumeの宣言は無い。表示先はホストアプリ任せ |
| 対応表の粒度 | `parity.json` の環境は web / ios / android の3つ。**visionOSとAndroid XRは独立した列ではない** |
| visionOSの検査 | CIはコンパイル確認のみで、SDKが無い環境では警告して省略 |
| 開発体制 | 625コミット中597が1人。継続性は不明 |

### 設計への影響

- 06結論4と§3・§4の修正案: 「両OSへの委譲と機械可読な対応表はThree-Liveが先行。ただしSceneCoreの実アダプターは公開コードに無く、掴みはOS標準の操作部品へ委譲していない」。
- 07のTypeScript＋埋込みエンジン案も、「共通スクリプトを端末上で動かしネイティブ部品へ対応付ける」発想自体は新規ではない（Three-LiveはRust製のBoaを使用）。
- 残る差の候補 **[推測]**: ①OS標準の操作部品（`ManipulationComponent` / `MovableComponent`）への実際の委譲と、操作中の所有権の契約、②権限・喪失を含む実行時Capability、③窓・Volume・没入の場面種別、④visionOSとAndroid XRを独立列に持つ適合検査。
- 作る前に「Three-LiveのSceneCoreアダプターを実装して貢献する」案を、撤退先・代替案として比較すべき。

### その他の探索結果

| 対象 | 判定 |
|---|---|
| SceneView | Android用Filament＋Apple用RealityKitだったが、Apple版は4.68.0で終了。Android XRは任意のプレビュー [S28]。過去の部分的先行例 |
| ViroReact、Godot本体 | 自前描画。委譲ではない |
| PureSwift/swift-scene | RealityKit風APIを他OSで再実装し自前描画。委譲ではない |
| npm `react-native-xr`、`react-native-androidxr` | いずれも0.0.1でREADMEが空。実体なし |
| Flutter `xr_kit`、`flutter3d_openxr` | Android XRのみ／OpenXRの自前描画 |
| Expo、Skip、NativeScript、Compose系、Rust系 | 両OSへ委譲する公開実装は未発見（網羅的ではない） |

## 3. リンク検査

01〜07のURL 292件へGET。**到達できないと判断したのは次の5件**。

| 文書 | URL | 結果 | 修正案 |
|---|---|---|---|
| 06 S45 | `https://www.roadtovr.com/?p=113804` | 404 | 恒久URLへ差替え、無ければ当該記述を削除（元から二次情報） |
| 05 S6 | `https://old.optitrack.com/downloads/plugins.html` | 接続不可 | 併記の `optitrack.com/downloads/developer-tools.html` へ一本化 |
| 07 S15 | `https://download.swift.org/swift-6.4.4-release/android-sdk/` | 404ページへ転送 | 実ファイル `…/swift-6.4.4-RELEASE/swift-6.4.4-RELEASE_android.artifactbundle.tar.gz`（200） |
| 04 S1 | `https://dl.google.com/android/maven2/androidx/xr/` | 404（一覧ページ無し） | 各 `group-index.xml` の完全なURL（200） |
| 07 | `https://crates.io/` 配下 | ブラウザ以外へ404 | 実在は `index.crates.io` で確認済み。修正は任意 |

リンク切れではないもの:

- GitHubのHTMLは検査環境の制限で403。`git ls-remote` / rawで全て実在を確認。
- npmjs.com（4件）とsammobileは403でbot制限の可能性。npmはレジストリで実在確認、**sammobileは確認不能**。
- Meta系の400（23件）はUser-Agent依存、W3C TRの403とMaven Centralの404は断続的で、再試行では全て200。
- Apple Developer Forumsは人間確認ページへ転送され、本文は確認不能。

## 4. 文書間の不整合

| 箇所 | 内容 |
|---|---|
| 03 ↔ 06 | AppleのGodot用プラグイン: 03は特定済み、06は未特定（項目9b） |
| 03 ↔ 09 | 09は `.reset` を指摘済み。03本文は未反映（項目3c）。本検証は独立に同じ結論 |
| 06 ↔ 本書 | 両OS委譲と機械可読な対応表の新規性（項目15） |

## 未確認・要実機検証

- `ManipulationComponent` がShared SpaceのVolumeで許可なしに全操作できるか。操作中にアプリがtransformを書いた時の挙動。
- `scalingBehavior` の既定値の文書上の明記（標準操作に拡縮が含まれることは確認、プロパティの既定値の記載は未発見）。
- Three-Liveの実動作（ビルドも実行もしていない）、SceneCoreアダプターの公開予定、非公開実装の有無。
- Hermesの公式バイナリをvisionOS単体アプリへ組み込めるか、起動時間とメモリ。
- Questでの `XR_EXT_spatial_container` の対応時期。
- MetaのSDK条項とOSSアダプター配布の関係（法的判断が必要）。
- Vicon SDK 1.13.0の同梱物ごとのライセンス。
- 項目15は公開検索とレジストリに基づき、不存在の証明ではない。

## 出典

確認日はすべて2026-12-24。「本文」=ページ・ソース・配布物を開いて確認。

| # | URL | 版・更新日 | 取得方法 |
|---|---|---|---|
| S1 | https://github.com/WebKit/WebKit （`UnifiedWebPreferences.yaml`、`PlatformEnableCocoa.h`） | main | 本文確認。Apple製品の非公開設定は対象外 |
| S2 | https://bugs.webkit.org/show_bug.cgi?id=305459 ・ https://bugs.webkit.org/show_bug.cgi?id=315157 | いずれもFIXED | 本文確認 |
| S3 | https://developer.apple.com/videos/play/wwdc2026/8004/ | WWDC26 | 本文確認（自動書き起こし） |
| S4 | https://developer.apple.com/documentation/realitykit/manipulationcomponent （配下の `releasebehavior-swift.struct`、`dynamics-swift.struct` 等） | visionOS 26.0+ | 本文確認 (JSON) |
| S5 | https://developer.apple.com/videos/play/wwdc2025/287/ ・ https://developer.apple.com/videos/play/wwdc2025/274/ | WWDC25 | 本文確認（書き起こし） |
| S6 | https://developer.apple.com/documentation/compositorservices/compositorlayer | visionOS 1.0+ | 本文確認 (JSON) |
| S7 | https://github.com/apple/plugins-for-godot （`godotrealitykit/README.md`） | 03のS27/S30と同じ | 本文確認。版とライセンスの詳細は03による |
| S8 | https://developer.apple.com/documentation/visionos/adopting-best-practices-for-privacy | – | 本文確認 (JSON) |
| S9 | https://dl.google.com/android/maven2/androidx/xr/scenecore/group-index.xml （runtime / arcore / compose 等も同形式） | 確認日時点 | 本文確認 |
| S10 | https://dl.google.com/android/maven2/androidx/xr/scenecore/ 配下のソース配布物（`MovableComponent`、`InputEvent`） | 1.0.1 | 本文確認（ソース） |
| S11 | https://github.com/KhronosGroup/OpenXR-SDK-Source （`xr.xml`、CHANGELOG） | 拡張は1.1.63で追加 | 本文確認 |
| S12 | https://www.khronos.org/blog/openxr-spatial-containers | 2026-10-19 | 本文確認 |
| S13 | https://github.com/KhronosGroup/OpenXR-Inventory | 578eed5, 2026-12-14 | 本文確認 |
| S14 | https://registry.npmjs.org/@iwer/native | 2.10.0, 2026-12-22 | 本文確認 |
| S15 | https://github.com/facebook/hermes （static_h: README、`doc/JIT.md`、`API/jsi/jsi/jsi.h`） ・ https://repo1.maven.org/maven2/com/facebook/hermes/hermes-ios/ | 260318099.0.9, 2026-11-30 | 本文確認、配布物を展開（実行なし） |
| S16 | https://github.com/ReactVision/viro ・ https://registry.npmjs.org/@reactvision/react-viro | 3.6.0, 2026-12-23 | 本文確認 |
| S17 | https://viro-community.readme.io/docs/visionos-setup-guide.md | 3.6.0時点 | 本文確認 |
| S18 | https://github.com/godotengine/godot/tree/4.8-stable/modules/visionos_xr ・ https://github.com/godotengine/godot-docs | 4.8 | 本文確認 |
| S19 | https://kotlinlang.org/docs/native-target-support.html ・ https://github.com/dotnet/core （`release-notes/10.0`、`11.0` の `supported-os.md`） | Kotlin 2.5.0 / .NET 10・11 | 本文確認 |
| S20 | https://github.com/google/three-live | d9f3817, 2026-12-24 | 本文確認（clone、実行なし） |
| S21 | https://github.com/google/three-live/blob/main/docs/xr.md ・ README ・ https://registry.npmjs.org/three-live ・ https://opensource.googleblog.com/2026/11/introducing-three-live-ai-generated-3d-ar-webxr.html | 2.0.1, 2026-12-20 | 本文確認 |
| S22 | 同リポジトリの `mobile/android-runtime/…/XRLiveSceneCoreHelper.kt`、`mobile/android-hands-androidxr/build.gradle.kts`、`mobile/ios/Sources/ThreeLiveRuntime/XRLiveRealityKit.swift`、`.github/workflows/ci.yml` | d9f3817 | 本文確認（全ソースを文字列検索） |
| S23 | 同 `docs/parity.json`、`AGENTS.md` §6 | d9f3817 | 本文確認 |
| S24 | https://developer.meta.com/horizon/licenses/oculussdk/ ・ https://repo1.maven.org/maven2/com/meta/spatial/meta-spatial-sdk/0.15.0/ | 規約1.2.8、3.2 / SDK 0.15.0 | 本文確認 |
| S25 | https://wearables.developer.meta.com/terms ・ https://github.com/facebook/meta-wearables-dat-android | DAT 1.2.0, 2026-12-17 | 本文確認 |
| S26 | https://www.vicon.com/software/datastream-sdk/ | 1.13.0 | 本文確認。配布物は未確認 |
| S27 | https://github.com/webspatial/webspatial-sdk （能力仕様、manifest文書、coreのCHANGELOG） ・ https://registry.npmjs.org/ | 347d6ab, 2026-12-17 | 本文確認 |
| S28 | https://github.com/sceneview/sceneview （`DEPRECATION.md`、README） | main | 本文確認 |
