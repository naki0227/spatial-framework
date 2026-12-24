# 06 既存技術・競合調査

> **相互レビューによる訂正（2026-12-24）** — 本文は調査時の記録として残し、食い違う箇所はこちらを優先する。
> - **結論4と§4の「両OSの描画へ委譲するOSSは見つからない」は訂正。** Googleの `google/three-live` が両方への委譲と機械可読な対応表を掲げる。ただし公開コードのSceneCore側は、利用者が実装するインターフェースだけ（08 §2）
> - AppleのGodot用プラグインは `apple/plugins-for-godot`（MIT）。窓・Volumeも描画できる（08 項目9b）
> - Flutterには `flutter_xr` のほか `xr_kit` と `flutter3d_openxr` がある（04、09 §1.1）

確認日: 2026-12-24 (UTC)。ソース・文書・レジストリの確認のみで、実機・ビルド検証はしていない。対応状況はすべて「文書上・ソース上」のもの。

## 結論（設計への含意）

1. **「1つのアプリコードで visionOS・Quest・スマホ・Web」は、MITのOSSで既に出荷されている。** ViroReact 3.6.0（2026-12-23公開）はTypeScript/React Nativeの1系統で iOS / Android(ARCore) / Meta Horizon OS(OpenXR) / visionOS / Web を対象とする [S1][S2]。ただしvisionOSは公式ガイドで「Preview」、Android XRは対応表に無い [S1][S3]。
2. **Godot 4.8-stable は対象環境の全部に経路を持つ。** visionOSの没入XRモジュール、OpenXR経由のAndroid XR・Quest、WebXRが同じノードAPIで使える [S4][S5][S6]。「まだ誰もやっていない」という動機は成立しない。
3. **構想の6要素に、単独で新規なものは無い。** Capability照会はWebSpatial、意図と手段の分離はOpenXRのAction、記録再生はIWER、AI向け操作はIWSDKに実物がある（下の対応表）。
4. **残る隙間は狭い。** 「独自レンダラーを持たず、RealityKit / Jetpack SceneCore / Webへ描画を委譲し、欠落を機械可読に報告し、共通の契約テストで検証する」OSSは、今回の検索では見つからなかった。ただし網羅的な不存在証明ではなく、需要の証拠でもない。
5. **推奨: フレームワークを名乗らず、レンダラーを持たない薄い意味層＋アダプター契約＋適合テストとして始める。** 比較対象に「ネイティブ別実装」だけでなく **ViroReactとGodotを必ず加える**。両者に対し優位が測れなければ中止し、Viro等への貢献に切り替える。
6. **最大のリスクは保守。** SceneViewは同じ2026年11月に visionOS/iOS・Flutter・React Native版を終了しAndroid中心へ戻った [S7]。対応環境を増やすより、減らす条件を先に決める必要がある。

## 1. 現行技術の比較

凡例: ○=文書上対応、△=プレビュー・部分対応、×=対象外または記載なし、?=未確認。

### 対応環境

| 名称 | visionOS | Android XR | Quest | Web | 備考 |
|---|---|---|---|---|---|
| ViroReact | △ 没入のみ | × 記載なし | ○ OpenXR | ○ WebGL2/WASM | スマホARも対象 [S1][S3] |
| Godot 4.8 | ○ 没入（4.8〜） | ○ | ○ | ○ WebXR | XREAL Aura、Pico、Steam Frameも [S4][S6] |
| Unity | ○ PolySpatial/Metal | ○ 専用パッケージ | ○ OpenXR | ? | visionOSはPro以上のみ [S8][S9] |
| Unreal | △ 没入のみ（Apple説明） | ○（5.6.1時点の告知） | ? | × | 5.7以降の詳細は未確認 [S10][S11] |
| WebSpatial | ○ | ×（公式の対応表に無い） | × | 通常ブラウザでは無効化 | PICO OS 6向け実装あり [S12][S13] |
| IWSDK | ? | ? | ○ | ○ WebXR | Meta製 [S14][S15] |
| XR Blocks | ? | ○ Chrome | ? | ○ WebXR | Google製、Android XRのChromeを主対象と明記 [S16] |
| react-three/xr, A-Frame | WebXR実装に依存 | 同左 | 同左 | ○ | ネイティブ機能は範囲外 [S17][S18] |
| Meta Spatial SDK | × | × | ○ | × | Kotlin、Horizon OS専用 [S19] |
| SceneView | 終了(4.68.0) | △ opt-in | × | △ Alpha | 現在はAndroid中心 [S7][S20] |
| Babylon Native | ビルド手順あり | ? | ? | 本体はWeb | 自称public preview [S21] |
| Babylon React Native | × | × | × | × | Android/iOS、Windowsは実験的 [S22] |
| StereoKit | × | OpenXR経由で理論上可(推測) | ○ | × | C# [S23] |
| LÖVR | × | 同上(推測) | OpenXR経由で○ | ビルド設定にWASMあり | Lua [S24] |
| Bevy + bevy_mod_openxr | × | ? | ?(OpenXR) | webxrクレートは空 | Rust [S25] |
| JSAR | × | ? | ? | 独自ブラウザエンジン | Unity等へ埋込み、Rokid系 [S26] |
| MRTK3 | × | ? | Microsoft文書では「実験的」 | × | Unity上のツールキット [S27] |
| Lens Studio | × | × | × | × | Snap OS専用の別世界 [S28] |

### 実行方式・逃げ道・重さ・保守

配布サイズはnpmの`unpackedSize`で、アプリの実行時サイズではない。starはshields.io経由の値。未取得は「—」。

| 名称 | 実行方式 / 描画 | アプリ言語 | ネイティブへの逃げ道 | 重さの目安 | ライセンス | 最新・保守 |
|---|---|---|---|---|---|---|
| ViroReact | RN + 自前C++レンダラー(virocore: GL ES/Metal/WebGL2) | TS/React | RNネイティブモジュール、OS別API | 224 MB | MIT | 3.6.0 / 12-23、1.8k star [S1][S2] |
| Godot | エンジン + 自前描画 | GDScript/C#/C++ | GDExtension、ベンダープラグイン | エンジン一式 | MIT | 4.8-stable、毎日更新 [S4][S5] |
| Unity PolySpatial | Unityで計算しRealityKitが描画 | C# | ネイティブプラグイン | エンジン一式 | 商用 | 4.0.1、XRI 7.0.0-pre.2 / 12-18 [S8][S9] |
| WebSpatial | WebView + SwiftUI/RealityKitシェル | TS/React/CSS | 公式の逃げ道は記述なし | SDK 0.7 MB + シェル | MIT | 2.0.0 / 08-21、beta 12-17、158 star [S2][S12] |
| IWSDK | WebXR + super-three + ECS | TS | three.js / WebXR API | 7 MB | MIT | 1.3.0 / 12-22、368 star [S2][S14] |
| XR Blocks | WebXR + three.js | JS/TS | three.js / WebXR API | 16 MB | Apache-2.0 | 0.26.0 / 12-14、551 star [S2][S16] |
| react-three/xr | WebXR + three.js | TS/React | three.js / WebXR API | 0.2 MB | MIT文面 | 6.6.32 / 10-13、2.6k star [S2][S17] |
| A-Frame | WebXR + three.js | HTML/JS | three.js | 39 MB(配布物) | MIT | 1.8.0 / 06-23 [S2][S18] |
| Needle Engine | Web + three.js | TS | three.js | 107 MB(配布物) | npm表記MIT、商用条件は未確認 | stable 5.1.16、6.0 alpha [S2] |
| Wonderland Engine | Web、独自ランタイム | TS | 未確認 | API部 1.3 MB | API部MIT、エディタ・本体は未確認 | API 1.6.1 / 04-23 [S2] |
| Meta Spatial SDK | Androidネイティブ | Kotlin | OS APIそのもの | — | 未確認 | 0.15.0 / 11-03 [S19] |
| StereoKit | OpenXR + 自前描画 | C# (Rust束縛あり) | OpenXR拡張 | — | MIT | NuGet最終 0.3.11 / 2025-06-28、mainは2026-03 [S23][S29] |
| LÖVR | OpenXR + 自前Vulkan系描画 | Lua | C/プラグイン | 公称「数MB」 | MIT | 0.19系開発中、12-23更新 [S24] |
| bevy_mod_openxr | Bevy + wgpu | Rust | openxrクレート | — | MIT/Apache-2.0 | 0.6.0 / 06-20（Bevy本体は0.20.1 / 10-28） [S25] |
| Babylon Native | JSエンジン + ネイティブ描画 | JS/TS | C++プラグイン | — | MIT | ソース配布のみ、12-21更新 [S21] |
| JSAR | 独自Webエンジン | HTML/TS | ホストエンジン側 | — | Apache-2.0 | 最終コミット2025-12-24 = 1年停止 [S26] |

Flutter・Compose Multiplatformは公式のXR対応を確認できなかった。Flutterはコミュニティ製`flutter_xr` 0.0.6（2025-12-08、自称PoC）のみ [S30]。React NativeはQuestを公式に案内しているが、内容は2Dパネルアプリで3D/空間APIは扱わない [S31]。

## 2. 特に重要な4つ

### ViroReact（最も近い競合）

- `ViroXRSceneNavigator`がOS別の実行先を選ぶ。**同じ部品を使えても場面は一本化されていない**: スマホは`arInitialScene`、Quest/visionOSは`vrInitialScene`で、visionOSではARシーンを使えない [S3]。
- visionOSで描画されない部品が多い: AR一式、動画、**音声**、ポータル、カメラ。クラッシュせず警告を1回出して何も描かない [S3]。約28部品は「コードを読んで対応と分類しただけで実行未確認」と公式が明記 [S3]。
- visionOSの指示は視線ではなく**頭から手を通すレイ** [S3]。OS標準の視線＋ピンチの操作感とは異なる（推測: 自前描画＋没入空間を選んだ帰結）。
- 没入空間のみ。Shared Spaceの窓・ボリュームに3Dを置く道は文書に無い [S3]。
- `react-native-visionos`はCallstack版が0.79.6（2025-08-23）で止まり、ReactVisionが0.88系をforkして維持している [S2]。**OS対応のために上流フレームワークのforkまで背負う**実例。
- 規模: コア`ViroRenderer`の上位2階層だけで約14.4万行、ブリッジ等が約21.9万行（空行・コメント込みの単純行数、ローカル計測）。5環境を自前描画で支える費用の実測値として使える。
- 既定で利用状況を送信する（オプトアウト可）。共有アンカー等は有償を含む自社基盤に依存 [S1]。

### Godot 4.8

- `modules/visionos_xr`は4.7.2タグに無く4.8-stableタグにある（raw取得で確認）[S5]。リリースページも没入アプリ、手、PSVR2、視線＋ピンチ対応を記載 [S4]。一方、**4.8の機能一覧文書は「没入非対応」のまま**で公式文書同士が矛盾する [S32]。リリースページとソースを優先したが、実機確認が必要。
- 制約: 没入はMobileレンダラーのみ、near面0.1 m以上、CompositorServicesの2秒ハングで強制終了 [S33]。
- Appleは2026年のWWDCで、Godot向けRealityKit描画プラグイン（窓・ボリューム用）とPHASE音声プラグインの提供を説明 [S10]。リポジトリURLとライセンスは未特定。
- OpenXRベンダープラグインは`XR_ANDROID_*`拡張とspatial containerの書き出しに対応 [S6]。
- 構想との差: エンジンとエディタが前提で、「Honoのように軽い」「既存アプリに組み込む」には向かない。

### WebSpatial

- 描画をRealityKitに委譲し、2D UIを保つ点で構想に最も思想が近い。HTML/CSSの最小拡張＋React SDK [S12]。
- `WebSpatialRuntime.supports(name, tokens?)`は、未知のキー=false、複数トークン=AND、同期、非対応時の挙動まで仕様化されている [S34]。さらにランタイム自身が対応一覧（manifest）を宣言し、SDK側の版数表より優先する方式へ移行中 [S35]。**Capability設計の雛形としてそのまま参考になる。**
- 弱点: 対応表は「ランタイムの機能の有無」中心で、精度・遅延・権限状態・途中変化は扱わない（同一セッション中は不変と規定）[S34]。

### IWSDK + IWER

- `iwsdk clock`でアプリ時間を凍結・前進させ、条件成立まで進めて画像を取る操作がCLI/MCPで揃う。XR入力・シーン・ECSを操作する多数のMCPツールもある [S14]。**AI向け開発環境では現時点の最先端**と評価する。
- IWERは実機のWebXRセッションを記録し再生する`ActionRecorder`/`ActionPlayer`を持つ（beta）[S36]。
- `@iwer/native`は、変更していないWebXRバンドルをブラウザ無しでAndroidのOpenXRヘッドセット向けAPKにする（初公開2026-11-21、自称「実験的アルファ、本番不可」）[S37]。試験はQuest 3/3S中心。WebGPU、DOM/CSS描画、WebSocket等は無い。**「Webコードをネイティブで動かす」道は既にMetaが着手済み。**

## 3. 構想の要素と既存実装の対応

| 構想の要素 | 既に実現しているもの | 既存で足りない点 |
|---|---|---|
| World Core（描画から独立した世界状態） | Godot（ノード木）、Bevy・IWSDK（ECS）、headlessのNodeランタイム(IWSDK) | 描画委譲先(RealityKit等)が持つ状態との二重管理を解いた例は少ない |
| Platform Interface / Adapter | Godot `XRInterface`、Unity XRプラグイン、WebSpatialのplatform-adapter、Viroのbridge | OSS共通の適合テストは見当たらない |
| Capability System | OpenXR拡張列挙、WebXR feature descriptor、WebSpatial `supports` | 品質・権限・喪失を含む統一表現 |
| 意図と手段の分離（入力） | OpenXR Action、Unity XRIのInteractor/Interactable、`@pmndrs/pointer-events`/`handle`、XR Blocksの統一ターゲット処理 | 視線を開示しないvisionOSと生ポーズを出すOpenXRを同じ語彙で包む規約 |
| 意図と手段の分離（出力） | PolySpatial、WebSpatial（宣言をRealityKitへ） | visionOSとAndroid XRの両方へ委譲するOSSは未発見 |
| Native escape | Godot拡張、RNネイティブモジュール、three.js/WebXR直アクセス | 逃げた後もCoreと整合する所有権の規約 |
| Extension API | OpenXR拡張、Godot GDExtension、RN/Flutterプラグイン | 新規性なし |
| 記録・再生 | IWER、ARCore Recording/Playback(SceneViewが利用)、Viro AR Session Recording | OSをまたぐ「意図レベル」の共通トレース |
| AI向け | IWSDK MCP、XR Blocks（agent文脈・評価集）、Viro MCP（型検査とOS別対応検査）、SceneView MCP、Meta agentic-tools | 新規性なし。差は品質のみ |

補足: glTFの`KHR_interactivity`は振る舞いを資産側へ持たせる標準で、2026-07-16に批准へ提出 [S38]。AndroidはJetpack XRでの再生を予定と記載。Khronos資料に8月28日批准とあるが抜粋のみ [S39]。単純な反応は独自DSLを作らずこれに寄せる余地がある。OpenUSDとの相互運用は今回確認できていない。`webxr-polyfill`はnpm最終版が2020-05-13で、現在の土台には使わずIWERを選ぶべき [S2]。

## 4. 独自性の判定

**「1コードで複数XR環境」「Capability」「意図/手段分離」「AI向け」を売りにする限り、独自性は無い。** どれも先行実装があり、いくつかはMeta・Google・Appleが資金を投じている。

次の**組み合わせ**だけは先行例を見つけられなかった（推測を含む）。

1. **システム描画への委譲を visionOS と Android XR の両方で行うOSS。** Viro/Godot/StereoKitは自前描画、PolySpatialは商用でvisionOS専用、WebSpatialはvisionOS/PICO。共有空間でOSの照明・窓・視線ホバーを活かせる利点がある。ただし描画機能が各OSの共通部分に縛られ、「最低共通機能へ縮退しない」という目的と直接ぶつかる。
2. **欠落の機械可読な報告。** 「この場面をこのOSに下ろすと何が失われ、何で代替したか」をビルド時・実行時に同じ形式で出す。ViroのMCP検査とWebSpatialのmanifestが部分的に該当。
3. **アダプター横断の適合テストと、意図レベルのトレース再生。** OpenXR CTSはランタイムの検査であり、アプリ層の意味は対象外。

2と3はフレームワークを作らなくても、単体のライブラリ・仕様・テスト集として成立する。**むしろその形の方が既存OSSに採用される可能性がある。**

「軽さ」の主張にも注意が要る。Honoが軽いのは各実行環境がWeb標準のRequest/Responseを共有しているからで [S40]、XRに同等の共通土台は無い（OpenXRはvisionOSに無く、WebXRはネイティブ機能を持たない）。その差を埋めるコードは消えず、アダプターへ移るだけである。

## 5. 作り方の選択肢

| 案 | 長所 | 短所 | 判定 |
|---|---|---|---|
| A. ゼロから描画込みで作る | 自由 | Viro/Godotの再発明。数十万行規模の保守 | **却下** |
| B. ViroReactに貢献（Android XR対応、Capability API、適合テスト） | 5環境の土台とMIT。欠けている箇所が明確 | 自前描画の方針は変えられない。企業主導で受入れは不確実 | 有力な代替・撤退先 |
| C. Godotの上に薄い層/アドオン | 対象環境が最も広い。Apple・Google側の支援 | 軽さと既存アプリ組込みを諦める | 比較実験の基準に必須 |
| D. WebXR（IWSDK/three）+ `@iwer/native` | 最短でPoC、AI環境が揃う | visionOS固有機能に届かない。nativeはアルファ | **Webアダプターはこれらをそのまま利用** |
| E. WebSpatialに貢献（Android XRシェル） | 描画委譲とCapabilityが実装済み | React/WebView前提。掴む等の世界中心操作は弱い | 1の隙間を狙うなら第一の比較先 |
| F. 描画を持たない意味層＋契約＋テスト | 隙間2・3に集中。既存の上にも載る | 実用アプリ単独では魅力が弱い | **推奨の出発点** |

推奨手順: Fの最小形を「箱を掴んで運ぶ」で作り、同じ仕様をViroReactとGodotでも実装する。中止条件の例:

- ViroまたはGodot版より、アプリ側コード・OS分岐・仕様変更時の修正箇所のいずれも減らない。
- 固有機能を1つ使うだけで共通層を迂回し、状態の所有権が壊れる。
- アダプター1つの維持費が、対象OSでのネイティブ実装を直接書く費用を上回る。

## 6. 撤退・失敗例からの教訓

| 事例 | 確認できた事実 | 教訓（解釈） |
|---|---|---|
| React VR → React 360 | react-vr最終2017-10、react-360最終2019-02、リポジトリは2020-12-15にアーカイブ [S2][S41]。READMEはWebVRを土台とする [S42] | 改名を挟んで約3年で終了。大企業製でも継続の保証にならず、置換前の標準に密着すると土台ごと失う。理由の公式説明は未発見 |
| Google Sceneform | 2020-07-28アーカイブ。1.17.0は「正しく動かない」と注意書き、独自資産形式SFA/SFBは1.16.0で廃止しglTFへ [S43] | 独自アセット形式を作らない |
| SceneView（Sceneform後継） | visionOS/iOS・Flutter・RNを4.68.0(2026-11)で終了。機械検査つきのAndroid/iOS対応台帳まで用意していた [S7][S44]。理由は公表文に無い | 対応台帳や自動検査があっても、別描画系の並走は終わりうる。終了手順（版固定、期限、移行先）は見習う価値がある |
| MRTK | MRTK3は独立組織へ移管 [S27]。担当チーム解散は二次情報 [S45]。Microsoft自身は現在もHoloLens 2にはUnity 2022 + MRTK 2.8を推奨 [S46] | 大改版が旧利用者を取り残す。主開発元の端末戦略と運命を共にする |
| Firefox Reality | 2022-02-03にIgaliaのWolvicへ継承を発表 [S47] | OSSと標準準拠なら引継ぎ可能。固有基盤に結び付けない |
| Mozilla Hubs | 2024-05-31に終了、Hubs Foundationが継続 [S48] | ホスト型サービスとコードを分離しておく |
| Oculus VrApi（Viro内） | 終了端末向け経路を非推奨化しOpenXRへ移行 [S49] | ベンダーAPIはアダプター内に閉じ込め、削除手順を持つ |

共通点: 技術的な不可能ではなく、**土台の交代と維持担当の消失**で終わる。対応環境ごとに「維持担当・検証端末・降格条件」を持たないものは対応と呼ばない運用を勧める。

## 7. Hono / Flutter / React Native から借りられる点

| 出典 | 借りる | XRで成り立たない点 |
|---|---|---|
| Hono | 小さいCoreと入口だけのアダプター、実行環境ごとの`runtime-tests`、環境キー検出を1か所に集約 [S50] | 要求→応答の無状態処理ではない。毎フレームの期限、継続セッション、追跡喪失、複数の座標系がある。UA文字列等でのOS判定は能力判定の代わりにならない |
| Flutter | Pigeonによる型付き境界の生成。実装をプラグインへ分離 [S51] | 「全画素を自分で描けば同じに見える」はvisionOSの共有空間で使えない。非同期メッセージの往復を毎フレームの姿勢・掴みに使うと遅延が増える（未計測） |
| React Native | OS標準部品への委譲、`.web.tsx`等の実装差し替え、大きな差は製品フレーバーで分離 [S31] | out-of-tree対応は上流の版追従が重い（visionOS forkの交代が実例）。ViroのvisionOSでは`Platform.OS`が`"ios"`を返し、OS名だけの分岐が誤る [S3] |

追加の設計規則案（本調査からの提案）:

- 非対応部品を「警告して無描画」にしない。必須/任意をアプリに宣言させ、必須の欠落は開始前に失敗させる。
- 対応表は人手で書かず、アダプターが宣言するmanifestから生成する。
- 対応の段階を「宣言のみ / 模擬環境 / 実機確認済み」に分ける。Viroの「コードを読んで分類」やIWERの「implemented, not yet device-tested」は、この区別が必要な証拠。

## 未確認・要実機検証

- Viro・Godot 4.8・WebSpatialのvisionOS実機動作、性能、審査通過性。Godotは公式文書の矛盾も未解消。
- ViroのQuest用OpenXR経路がAndroid XR端末で動くか（ソースに`XR_ANDROID_*`の使用は見つからず、注釈での言及のみ）。
- Apple提供のエンジン用プラグインのURL、ライセンス、対応版。
- Unreal 5.7以降のvisionOS/Android XR対応範囲。
- Meta Spatial SDK、Needle、Wonderlandの利用・再配布条件。Lens Studioの現行版とSpecsの出荷状況。
- `@iwer/native-metavr`はソースに存在するが、npmでは404だった（配布前か、別経路かは不明）。Android XR端末での動作も未確認。
- React 360・SceneView各版の終了理由。公式の説明が無いため、本書の教訓は解釈である。
- GitHubのissue応答速度、貢献者数の集中度は未調査（APIが使えなかった）。npmのダウンロード数はCIを含み利用者数を示さないため、判断に使っていない。
- 「描画委譲をvisionOSとAndroid XRの両方で行うOSSは無い」は数回の検索とリポジトリ確認の範囲での結果。非公開・小規模なものは見落としうる。

## 出典

「本文」=ページまたはソースを開いた。「要約」=取得ツールによる本文の要約を読んだ。「抜粋」=検索抜粋のみ。コミットは取得時の先頭。確認日はすべて2026-12-24。

| # | URL | 版・更新日 | 方法 |
|---|---|---|---|
| S1 | https://github.com/ReactVision/viro （README, CHANGELOG） / https://github.com/ReactVision/virocore | 4121dab / 1a55c80, 2026-12-22 | 本文 |
| S2 | https://registry.npmjs.org/ の各パッケージ、starは https://img.shields.io/github/stars/ | 取得時点 | 本文（データ） |
| S3 | https://viro-community.readme.io/docs/visionos-setup-guide.md | ViroReact 3.6.0時点 | 本文 |
| S4 | https://godotengine.org/releases/4.8/ | 4.8 | 要約（末尾の一部未読） |
| S5 | https://github.com/godotengine/godot/tree/4.8-stable/modules/visionos_xr | 4.8-stable、4.7.2-stableでは404 | 本文 |
| S6 | https://github.com/GodotVR/godot_openxr_vendors （CHANGES.md） / https://raw.githubusercontent.com/godotengine/godot-docs/4.8/about/list_of_features.rst | 5.2.1 / 4.8 | 本文 |
| S7 | https://github.com/sceneview/sceneview/blob/main/DEPRECATION.md | 29132f3, 2026-12-24 | 本文 |
| S8 | https://docs.unity3d.com/Packages/com.unity.polyspatial.visionos@4.0/manual/index.html | 4.0.1 | 要約 |
| S9 | https://packages.unity.com/ （XRI, AR Foundation, androidxr-openxr 1.5.2, openxr 1.19.1, visionos 4.0.1） | 2026-12 | 本文（データ） |
| S10 | https://developer.apple.com/videos/play/wwdc2026/287/ | WWDC26 | 要約 |
| S11 | https://developer.android.com/blog/posts/android-xr-updates-for-unity-unreal-and-godot | 2026-05頃 | 抜粋 |
| S12 | https://webspatial.dev/docs/introduction/getting-started / https://github.com/webspatial/webspatial-sdk | 347d6ab, 2026-12-17 | 要約 / 本文 |
| S13 | https://github.com/webspatial/webspatial-sdk/blob/main/packages/cli/README.md | 同上 | 本文 |
| S14 | https://github.com/facebook/immersive-web-sdk （README, packages/cli） | 3a274d5, 2026-12-23 | 本文 |
| S15 | https://developers.meta.com/vr/blog/immersive-web-sdk-1-0/ | 2026-10-14 | 要約 |
| S16 | https://github.com/google/xrblocks | 0248b1f, 2026-12-23 | 本文 |
| S17 | https://github.com/pmndrs/xr | 0e1acd8, 2026-10-15 | 本文 |
| S18 | https://github.com/aframevr/aframe | v1.8.0、022bcc5 | npm・コミット情報のみ |
| S19 | https://repo1.maven.org/maven2/com/meta/spatial/meta-spatial-sdk/maven-metadata.xml / https://github.com/meta-quest/Meta-Spatial-SDK-Samples | 0.15.0, 2026-11-03 | 本文（データ）。対応環境の記述は既知情報による |
| S20 | https://github.com/sceneview/sceneview （README, ROADMAP） | 4.82.1 | 本文 |
| S21 | https://github.com/BabylonJS/BabylonNative （README, BUILDING） | b1b7255, 2026-12-21 | 本文 |
| S22 | https://github.com/BabylonJS/BabylonReactNative | 41fa1ba, 2026-12-17 | 本文 |
| S23 | https://github.com/StereoKit/StereoKit | 422752b, 2026-03-14 | 本文 |
| S24 | https://github.com/bjornbytes/lovr | c9faf5f, 2026-12-23 | 本文 |
| S25 | https://github.com/awtterpip/bevy_oxr / https://crates.io/crates/bevy_mod_openxr | 18b64be, 2026-06-20 | 本文 |
| S26 | https://github.com/M-CreativeLab/jsar-runtime | 0ed9b71, 2025-12-24 | 本文（Rokidとの関係はS12の記載） |
| S27 | https://github.com/MixedRealityToolkit/MixedRealityToolkit-Unity / https://github.com/microsoft/MixedRealityToolkit-Unity | 83c8c1d, 2026-10-16 / 7b3b118 | 本文 |
| S28 | https://newsroom.snap.com/introducing-snap-os-2.0 | 2025 | 抜粋 |
| S29 | https://www.nuget.org/packages/StereoKit/ | 0.3.11 | 本文（データ） |
| S30 | https://pub.dev/packages/flutter_xr | 0.0.6, 2025-12-08 | データ本文、PoC表記は抜粋 |
| S31 | https://reactnative.dev/blog/2026/02/24/react-native-comes-to-meta-quest | 2026-02-24 | 要約 |
| S32 | https://raw.githubusercontent.com/godotengine/godot-docs/4.8/about/list_of_features.rst | 4.8 | 本文 |
| S33 | https://docs.godotengine.org/en/latest/tutorials/xr/visionos_intro.html | latest | 要約 |
| S34 | https://github.com/webspatial/webspatial-sdk/blob/main/openspec/specs/runtime-capabilities/spec.md | 347d6ab | 本文 |
| S35 | https://github.com/webspatial/webspatial-sdk/blob/main/docs/runtime-capability-manifest.md | 347d6ab | 本文 |
| S36 | https://github.com/meta-quest/immersive-web-emulation-runtime/blob/main/docs/action.md | a0d256a, 2026-12-23 | 本文 |
| S37 | https://github.com/meta-quest/immersive-web-emulation-runtime/tree/main/packages/native | 2.10.0 | 本文 |
| S38 | https://www.khronos.org/news/press/gltf-interactivity-extension-submitted-for-ratification | 2026-07-16 | 要約 |
| S39 | https://www.khronos.org/developers/linkto/gltf-2.1-overview-and-roadmap-xreurope26 | 2026 | 抜粋 |
| S40 | https://hono.dev/docs/concepts/web-standard | 取得時点 | 要約 |
| S41 | https://github.com/facebookarchive/react-360 | 2020-12-15アーカイブ | 要約 |
| S42 | 同上 README | 43d30d4, 2020-09-22 | 本文 |
| S43 | https://github.com/google-ar/sceneform-android-sdk | 2020-07-28アーカイブ | 要約 |
| S44 | https://github.com/sceneview/sceneview/blob/main/parity-manifest.yml | 29132f3 | 本文 |
| S45 | roadtovr.com の記事（URLは2026-12-24の再検査で404） | 2023 | 抜粋（二次情報） |
| S46 | https://learn.microsoft.com/en-us/windows/mixed-reality/mrtk-unity/mrtk3-overview/ | 2026-10-26 | 本文 |
| S47 | https://blog.mozilla.org/en/mozilla/update-on-firefox-reality/ | 2022-02-03 | 要約 |
| S48 | https://support.mozilla.org/en-US/kb/end-support-mozilla-hubs | 2024 | 抜粋 |
| S49 | https://github.com/ReactVision/viro/blob/main/CHANGELOG.md （v2.57.3） | 2026-07-07 | 本文 |
| S50 | https://github.com/honojs/hono （src/helper/adapter, runtime-tests） | 4e045df, 2026-12-24 | 本文 |
| S51 | https://docs.flutter.dev/platform-integration/platform-channels | 取得時点 | 要約 |

OpenXR・WebXRの仕様細部、Unity XRIのInteractor構造、GDExtension、ARCore Recordingは一般に知られた構造として記載し、本書では仕様本文を引用していない。詳細は各プラットフォームの調査書を正とする。
