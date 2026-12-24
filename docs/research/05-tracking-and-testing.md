# 05 外部トラッキングとテスト・比較実験

確認日はすべて 2026-12-24 (UTC)。実機・外部計測機・SDKビルドでの検証はしていない。記述はソース、仕様、公式文書、論文を読んだ範囲のもの。「推測」「提案」と書いた箇所は出典の主張ではなく本調査の判断。

## 結論（設計への含意）

1. **外部トラッキングは「描画なしのポーズソース」として契約化できる。ただし `pose` だけの契約では足りない。** 軸・単位・時計・欠測・品質の表し方が全製品で違う。生値を保ち、変換と時計対応を別データで持つ。
2. **欠測ポーズを値で判断してはいけない。** Vicon SDKは遮蔽時に原点と無効な四元数を返し、フラグだけが欠測を示す [S2]。契約は「有効なポーズ」と「欠測（理由つき）」を型で分ける。
3. **Vicon SDK (MIT) は同梱しやすい。NatNet SDKは同梱しない。** NatNetのEULAにはOSSとの組み合わせを制限する条項があるとされ（検索抜粋のみ）、条文の現物確認が済むまで利用者側での取得を前提にする [S1][S6]。
4. **記録形式は自作せずMCAPを候補にする。** 複数時計、スキーマ埋め込み、複数言語の実装があり、NVIDIAがOpenXR追跡データの記録・再生に使う先例もある [S16][S17]。
5. **IWER 2.x は構想と強く重複する。** 記録再生に加え、WebXRアプリをブラウザなしでQuest上やNode上で動かす実験版がすでにある [S11][S12]。WebXR側のテスト基盤を自作する理由は薄い。
6. **「全言語でビット一致」は契約にしない。** 四則演算と平方根は一致を狙えるが、三角関数は言語・版で変わる [S20][S21][S22]。契約テストは演算ごとの許容誤差つき共有ベクトルにする。
7. **外部計測の誤差は、測りたい差と同じ桁になりうる。** 時刻ずれ5 msは手の速度1 m/sで約5 mm。先行研究のVision ProのRPE 0.52 cmと同程度になる [S8]。mocapを「真値」と呼ぶ前に不確かさの内訳が要る。
8. **CIが保証できるのは論理の正しさまで。** 追跡精度、遅延、表示品質、熱、メモリの実力は実機でしか分からない（末尾の表）。
9. **比較実験は少数の事例研究として設計する。** 同じAIが両方を書いた「行数差」は、フレームワークの効果の証拠として弱い。

## A. 外部トラッキング

### A1. 製品・プロトコルの比較

| | Vicon DataStream SDK | OptiTrack NatNet | Qualisys QTM RT | VRPN | LSL | OpenVR / SteamVR |
|---|---|---|---|---|---|---|
| 確認した版 | 公式最新 1.13.0。ソースは非公式ミラー 1.12.0 で確認 [S1][S2] | 4.5（Motive 3.5対応）[S3] | プロトコル 1.28、Python SDK v3.2.0 [S5] | 最新のversionタグ 07.40、2026-12にも更新 [S7] | タグ v1.18.0.b11（ベータ）[S9] | 2.18.4 [S10] |
| 言語・OS | C/C++/.NET/Python。1.12の記載は Windows/Linux/OSX、1.13でApple Siliconビルド [S1] | 文書のライブラリ一覧は Windows x64 のDLLと.NET。直接パケット解析の案内あり [S3] | C++とPythonの公式SDK。プロトコル公開 [S5] | C/C++ほか | C APIと各言語バインディング | C++ヘッダとランタイム |
| 軸 | 右手系、+X前 +Y左 +Z上。軸割当を変更可（右手系のみ）[S2] | 右手系、上方向をYまたはZに設定 [S4] | 右手系・上方向とも未確認（計測側の校正に依存と推測） | 規定なし（送信側次第と推測） | 規定なし（メタデータ任せと推測） | 右手系、+Y上 [S10] |
| 長さの単位 | **mm** [S2] | 未確認（mとの理解だが今回の文書で確認できず） | 校正・カメラ位置はmmと明記 [S5]。6DOFはmmと推測 | 規定なし | 規定なし | m |
| 姿勢 | 四元数 (x,y,z,w)、行列、Euler等 [S2] | 四元数 (qx,qy,qz,qw) [S3] | 3×3行列またはEuler [S5] | 四元数 (x,y,z,w) [S7] | 任意チャンネル | 3×4行列 |
| 時刻 | フレーム番号、SMPTE等のtimecode、カメラ側HWフレーム番号。**絶対時刻の取得は確認したクライアントAPIに見当たらない** [S2] | 露光中央、受信、送信の3時刻(ホストtick)、timecode、PTP時刻(あれば) [S3][S4] | 開始からのμs、SMPTE / IRIG / カメラ時刻 [S5] | `timeval` [S7] | 送信側ローカル時計と時計差の推定 [S9] | ポーズ時刻のオフセット(ドライバ側) [S10] |
| 遅延情報 | 段階別と合計（秒）[S2] | 時刻の引き算で算出、`SecondsSinceHostTimestamp` が時計同期込み [S4] | 専用値は未確認 | なし | 時計差と不確かさ | なし（予測込みのポーズ） |
| 欠測の表現 | `Occluded` フラグ＋ゼロ値 [S2] | 追跡中・非追跡の両方がリストに載る [S4] | 3Dマーカーは負のquiet NaN [S5] | 送信が止まる（推測） | 欠測の規定なし | 有効フラグと `TrackingResult_*` [S10] |
| 品質 | オブジェクト品質 0〜1 [S2] | マーカーresidual [S4] | residual [S5] | なし | なし | 状態列挙のみ |
| ライセンス | **MIT**。公式が再配布可と説明 [S1] | 独自EULA [S6] | SDKはMIT [S5] | 7.27以降 BSL-1.0 [S7] | MIT [S9] | BSD系3条項の文面 [S10] |

設計で効く細部:

- **Viconの軸割当例はOpenXRと一致しない。** SDK文書のY-up例は (Forward, Up, Right) [S2]。OpenXR/WebXRの「+X右・+Y上・-Z前」にするには (Right, Up, Backward) を指定する。既定軸からの変換は `p_xr = (-y, z, -x) / 1000`（本調査で導出、実データ未検証）。
- **Viconの遮蔽時の四元数は文書と実装が食い違う。** ヘッダは「[1,0,0,0]を返す」と書くが並びは (x,y,z,w) なので、これは恒等回転ではなくX軸180度になる。1.12のソースは値をクリアして返し、変換を行わない [S2]。
- **ViconのRetimingClientは外挿済みの値を返す。** 内部バッファから呼び出し時刻のポーズを予測する [S2]。遊びには有利だが、精度評価の基準には使えない。契約に `observed / interpolated / predicted` の区別が必要。
- NatNetのシステム遅延はEthernetカメラでのみ得られ、文書は条件分岐を勧めている。カメラ遅延の例はPrimeX 41で 180 Hz以下 5.56 ms、1000 Hz 1.00 ms [S4]。
- QTMのUDPは低遅延だがパケットを失い、1フレームが複数パケットに分かれる場合がある。TCPは再送で遅れる [S5]。
- LSLは時計差を推定し、良好な有線網で±0.2 ms程度、無線で2 ms程度と説明する。補正は既定で無効 [S9]。**時計対応を不確かさつきで返す設計は手本になる。**
- VRPNとLSLは「多数の機器を1つの口に」という目的の先行技術。Vicon/OptiTrack/QTMの個別アダプターを最初から3本作るより、LSLまたはVRPN経由を1本用意するほうが安い可能性がある（推測）。代償は遅延段階や遮蔽理由など固有情報の欠落。
- Shogun / Tracker / NexusはViconの上位アプリで、SDK側から見ればDataStreamの送信元。Shogun Live側にはgenlockとtimecodeの設定がある（検索抜粋のみ）[S1]。

SteamVR機器の外部追跡としての性質:

- VIVE Tracker 3.0をロボットアームで評価した論文は、静的・動的ともサブミリ級だが、速度とともに悪化すると報告（検索抜粋のみ）[S13]。
- OpenXRでは `XR_HTCX_vive_tracker_interaction` があるが、レジストリ上まだ **provisional** [S14]。
- `XR_BD_motion_tracker` のようなベンダー別の拡張もあり、OpenXR内でもトラッカーは統一されていない [S14]。

### A2. 「描画なしアダプター」の契約案（提案）

描画系アダプターとの違いは次の4点。フレームループを持たない、セッション権限や空間アンカーがない、サンプル率がアプリと独立、座標系の原点が計測室にある。

```text
SourceDescriptor { sourceId, product, sdkVersion, nominalRate, nativeAxes, nativeUnit, clockId }
PoseSample {
  sourceId, bodyId, sequence,
  time: { value_ns, clockId, meaning: exposure_mid | received | transmitted | unknown },
  state: tracked{ pose, kind: observed|interpolated|predicted } | lost{ reason },
  quality?: { kind: "vicon_quality" | "residual_mm" | ..., value },
  latency?: [{ stage, seconds }], raw?
}
ClockMapping { from, to, offset_ns, drift_ppm?, uncertainty_ns, estimatedAt }
FrameTransform { from, to, pose, method, residual, estimatedAt }
```

- **品質値は統一しない。** Viconの0〜1とresidual(mm)は比較できない。種類名つきでそのまま渡す。
- `meaning: unknown` を許す。Viconは絶対時刻がないため、受信時刻から `GetLatencyTotal` を引く推定になり、受信側の揺れが残る。
- PoCで必要なのは上の一部。**最初は `PoseSample` と再生ソースだけでよく、実SDK接続は計測室を使える時期が決まってからで足りる**（過剰設計の回避）。
- WebXR / visionOSアプリは多くの場合ネイティブSDKを直接リンクできない。計測側PCのブリッジからネットワークで送る構成になり、ブリッジの遅延も測定対象になる（推測）。

### A3. XR機器と外部計測の整合

**空間。** 機器にマーカーを付けると、未知の変換が2つある。

- `X`: マーカー剛体 → 機器の報告座標（固定）
- `Y`: 計測室の原点 → 機器のワールド原点（セッションごとに変わり、ドリフトや再定位でも変わる）
- 絶対ポーズで解くと `A X = Y B`（同型を `AX = ZB` とも書く）、相対運動で解くと `A X = X B`。
- 市販機器は報告座標の物理的位置を公開しないため、直接の採寸はできない [S8]。

**時刻。** 市販機では通常、機器の時計を合わせられない。先行研究の方法は3つ。

| 方法 | 先行例 | 限界 |
|---|---|---|
| 往復通信で時計差を推定 | 平均RTT 10.42 ms、片道5.21 msを「無視できる」と扱った [S8] | 往復の非対称が誤差になる。上限はRTT/2 |
| 角速度の相互相関 | 剛体上の角速度の大きさは取付位置によらず等しい。相関の頂点を二次曲線で補間 [S15] | 十分な回転運動が必要。固定オフセットしか出ない |
| 速度ピークの比較・相互相関 | Quest 2の手追跡で平均遅延45.0 msを算出し、基準系の遅延7.0 msも加算 [S18] | 得た値は「表示遅延」ではなくデータの遅延 |

- NTPは先行研究でもミリ秒級として扱われる [S8]。PTPは計測側（NatNetのPTP欄 [S4]）では使えるが、一般のHMDアプリからPTP時計を使えるかは未確認。
- **[S8]の「無視できる」は用途依存（本調査の指摘）。** 1 m/sなら5.21 msは約5.2 mm。APIが返すのは予測ポーズなので、`predictedDisplayTime` に対して比べるのか、問い合わせ時刻に対して比べるのかも決めて記録する。

**指標。**

- RPE（局所のずれ）とAPE/ATE（全体整列後のずれ）は別の性質を表すため、両方を出す。
- 整列にSim(3)（スケール補正）を使うとスケール誤差が隠れる。XR機器はSE(3)で整列する（提案）。
- 評価ツール `evo` は **GPL-3.0** [S19]。解析時に外部ツールとして使い、フレームワークには組み込まない。

**先行研究の値**（測定条件が違うので表をまたいで比べない）:

| 研究 | 対象 | 結果 |
|---|---|---|
| Hu et al. 2025 [S8] | Vision Pro、頭部 | RPE 0.52 cm / APE 3.62 cm（10 cm区間、16条件平均） |
| 同上 | Quest 3 | Vision ProよりRPE 48.7%、APE 24.8%大きい（換算で約0.77 / 4.5 cm） |
| 同上 | HoloLens 2 | RPE 1.43 cm / APE 9.11 cm |
| 手法論文 [S18] | Quest 2、手 | 指先1.1 cm、関節角9.6度、遅延45.0 ms |
| Warburton et al. [S23]（検索抜粋のみ） | Vive / Rift / Index | 急な動きの開始で21〜42 ms、予測が効くと2〜13 ms |

- [S8]の計測系はViconカメラ28台、平均誤差0.4 mm未満 [S8]。小規模な設備で同等とは言えない。
- [S8]の著者はVision Proを他機の **RPE** の基準に使えるとする一方、決定係数はRPE 0.830に対しAPE 0.387で、絶対ポーズの基準には向かないとしている [S8]。
- 「箱をつかむ」PoCの成否を決めるのは頭部より手の精度。手は1 cm級の誤差が前提で、つかみ判定の閾値を共通化する根拠として使う。

**必要な手順**（提案）:

1. 計測系の校正残差を記録し、静止した剛体を60秒記録して雑音の下限を出す。
2. マーカーを機器に固定する。追跡カメラと赤外線照明を塞がない。
3. 3軸すべてで回転を含む動きを記録し、時刻差→`X`→`Y`の順に推定する。校正用と評価用の記録は分ける。
4. 試行の前後で時刻差と `X` を再推定し、変化量を不確かさに入れる。
5. 静止、低速、つかみ、急停止、遮蔽を別条件で測る。
6. 計測系、時刻差、`X`の推定、取付のたわみ、量子化の寄与を合成し、**合成不確かさより小さい機種差は「差なし」ではなく「判別不能」と書く。**

mocapのIR照明とXR機器のカメラや深度センサーの干渉は設備ごとに事前確認する（未検証）。

## B. テスト

### B1. 記録・再生の先行例

| 仕組み | 記録するもの | 実機なし再生 | 注意 |
|---|---|---|---|
| IWER `ActionRecorder` / `ActionPlayer` 2.10.0 (MIT) [S11] | 頭、入力元、手、ゲームパッド | ○ ブラウザ | 下記の精度問題 |
| Meta TapeDeck (Unity版) [S24] | OpenXRのポーズ、action、手、視線をVRSに保存 | × Quest実機 | OpenXR API layer。root不要。arm64のみ。MVDHから操作 |
| Meta XR Simulator [S25] | シミュレータへの入力（VRS） | ○ | 合否は判定しない。CI側がタイムアウトと終了コードで判定 |
| NVIDIA Isaac Capture [S17] | OpenXR追跡データをMCAPに保存 | ○ ランタイム不要 | スキーマ不一致なら再生前に拒否 |
| ARCore Recording & Playback [S26] | カメラ映像、IMU、独自データ（MP4） | △ ARCore端末 | 追跡アルゴリズムへの**入力**を再生する。スマートフォンAR向け |
| ARKit replay [S27] | カメラとセンサー（.mov） | × | Xcodeのscheme設定。文書はiOS端末が対象で、visionOS対応の記載なし |
| Jetpack XR `arcore-testing` 1.1.0-alpha03 [S28] | 記録ではなく手関節などを注入 | ○ JVM (Robolectric) | alpha |
| WebXR Test API [S29] | 記録ではなく偽デバイスを操作 | ○ ブラウザ試験環境 | 反映に最大2フレーム待つ場合あり。Web標準のテスト用 |
| `XR_EXT_conformance_automation` [S14] | 入力状態と位置を注入 | ランタイム次第 | CTS用途。対応はランタイムの任意 |

**再生には2つの層がある。** センサー層（ARCore / ARKit）は追跡結果が版で変わり、ポーズ層（IWER / TapeDeck / Isaac）はアプリ論理を固定入力で試せる。本プロジェクトの契約テストに向くのはポーズ層。

**IWERの記録をそのまま正解データにしない理由**（ソースで確認 [S11]）:

- 位置と四元数を小数3桁に丸める。位置は1 mm刻み。四元数の丸めは角度で平均0.055度、最大約0.11度（本調査の数値実験、無作為20万件）。
- 時刻は `performance.now()` で、XRFrameの予測表示時刻ではない。
- 追跡喪失のフレームは、viewer poseがなければ記録されない。**欠測の試験に使えない。**

**IWERとの重複** [S11][S12]:

- `@iwer/native` 2.10.0は、改変していないWebXRアプリをブラウザなしでQuest等のAndroid OpenXR機で動かす。自ら「実験的alpha、本番不可」と明記し、WebGPUは対象外。
- `@iwer/native-node` は最新ソースにあるが、確認時点でnpm未公開。CPU描画(lavapipe)によりGPUなしのLinuxでもWebGLを描ける。
- IWSDKのNodeランタイム(1.4.0-rc.0)は「指定したNフレームだけ、等間隔の時刻で進める」機能を持つ。
- 含意: **WebXRコードをそのままQuestネイティブへ、という経路はMetaがすでに実装中。** 本構想の差は、visionOSとAndroid XRのネイティブUI・固有機能を扱う点に絞られる。

**記録形式の候補:**

| 形式 | 利点 | 欠点 |
|---|---|---|
| **MCAP** [S16] | MIT。`log_time` と `publish_time` を分離。スキーマ埋め込み。C++/Go/Python/Rust/Swift/TypeScriptの実装が同じリポジトリにある | 機器時刻・時計対応はペイロード側で定義が必要。Kotlinの公式実装は見当たらない |
| JSONL | 差分が読め、小さな試験例に最適 | 大きい。数値の桁数を規約化する必要 |
| VRS | Metaの記録系が使用 [S24][S25] | TapeDeckの中身のスキーマが公開契約か未確認 |

提案: 契約テストの短い例はJSON、長時間の実機記録はMCAP。スキーマは1つにする。

### B2. 決定性

- **Rust**: `sin` などは精度が非決定的で、プラットフォームと版で変わると公式文書が明記 [S20]。
- **JavaScript**: 三角関数は implementation-approximated。fdlibm推奨だが必須ではない [S21]。
- **Wasm**: 非決定性はNaNのビット、relaxed SIMD、スレッド、資源枯渇などに限られ [S22]、これらを固定する deterministic profile も仕様にある [S30]。ただし三角関数の命令はなく、同じ `.wasm` に数学関数を含めるか、ホスト関数を呼ぶかで結果が分かれる。
- **本調査の実測**（Node 22.24とPython 3.13 / glibc 2.39、f64、10万件、同一Linux機）:

| 演算 | ビット不一致 | 最大相対差 |
|---|---|---|
| `sqrt(x²+y²)` | 0% | 0 |
| `sin` / `cos` | 3.2% / 3.3% | 2.2e-16 |
| `atan2` | 17.7% | 2.2e-16 |
| `hypot` | **33.8%** | 2.8e-16 |

差は極小だが、つかみ判定の閾値付近で分岐すると結果は大きく変わる。

**float32とfloat64:** float32の刻みは原点から10 mで約1 µm、100 mで約8 µm、1000 mで約0.06 mm。室内では測定誤差より十分小さい。問題は時刻で、1/90秒をfloat32で足し続けると1時間で3616.2秒になり16秒ずれる（本調査の計算）。

提案:

- 時刻は整数ns。dtの累積を時刻として使わない。
- 位置・姿勢はAPI境界で精度を明記する。WebXRの行列はFloat32Arrayなので、往復でf64の一致は期待しない。
- シミュレーションは外から時刻を注入し、実時計・乱数を直接呼ばない。
- 閾値は入りと出を分ける（ヒステリシス）。試験例は閾値から十分離した点と、境界専用の点に分ける。
- **CoreをWasm/Rust一本にすると言語間差の多くは消えるが、FFIとデバッグの負担が増える。** 複数言語でCoreを書く案なら、共有ベクトルが事実上の仕様になる。

### B3. 言語間の契約テスト

| 先例 | 学ぶ点 |
|---|---|
| WebGPU CTS [S31] | 演算ごとに「正確」「正しく丸め」「絶対誤差」「ULP」「継承」を定め、許容区間で判定する。一律の誤差1つで済ませない |
| OpenXR CTS 1.1.65 [S32] | 自動と対話式を分離する。`[no_auto]` で自動化不能を明示。描画結果は参照画像との比較、触覚は人の確認が必要 |
| OpenXR CTSのconformance layer [S32] | 呼び出しの間に入って規約違反を検出する。アダプター検査器として真似できる |
| WPT / WebXR Test API [S29] | 状態を設定→1フレーム進める→実APIで観測、という型。試験専用APIを本番APIから分ける |

構成案（提案）:

```text
contract/<area>/<case>.json   入力、期待値、許容誤差、必要capability、出典
runner (各言語)               caseを読み、結果をJSONで出力
checker (1実装のみ)           許容誤差の判定を一か所に集約
```

- 期待値は手計算できる例と、高精度計算で作る例に分ける。**実装の出力をそのまま期待値として保存すると、誤りも固定される。**
- 四元数は `q` と `-q` を同一視し、角度差で比べる。
- 必ず入れる例: 軸変換の各基底、mm→m、欠測→復帰、時刻逆行、重複番号、参照空間のリセット、capability喪失、両手の同時つかみ。
- 判定は `pass / fail / unsupported / not_run` の4値。unsupportedの数を毎回表示し、縮退を隠さない。
- CTS自身が人の判断を残している [S32]。「契約テスト全通過＝機器対応済み」と表現しない。

### B4. 性能・メモリの計測手段

| 環境 | 手段 | 注意 |
|---|---|---|
| visionOS | InstrumentsのRealityKit Trace（フレーム、CPU/GPU、hang、電力）[S33] | 文書上、時間の値にシミュレータは使えない。描画は別プロセスのrender serverなので、アプリ側だけの計測では不足 |
| Quest | OVR Metrics Tool：CSV、`app_gpu_time`、stale frame、`app_pss_MB` など [S34]。Perfetto（MVDH経由）[S35] | ATraceを全体で有効にすると負荷が増える。バッファ不足で欠落しうる |
| Android XR | `XR_ANDROID_performance_metrics` がOpenXRにある [S14]。Perfetto利用は推測 | 対応カウンタは実機で列挙 |
| WebXR | rAFの時刻差、User Timing。Quest BrowserではOVR Metrics/Perfettoを併用（推測） | GPU時間と合成遅延はページから見えにくい |
| WebXRのメモリ | `measureUserAgentSpecificMemory()` [S36] | experimental。cross-origin isolation必須。**ブラウザ間・版間で比較不能**とMDNが明記 |

- **OS間で「メモリ使用量」を直接比べない。** PSS、footprint、ブラウザの推定値は定義が違う。比べるのは同一OS上のネイティブ版と共通版だけ。
- フレーム率は表示周期で頭打ちになり差を隠す。フレーム時間の分布（p50/p95/p99）、欠落数、CPU/GPU時間を使う。
- 計測器自体の負荷も条件に入れ、有無の両方で一度は測る。

### B5. 比較実験の公正性

**コード量。** 版を固定した `scc`（4.1.0）、`tokei`（15.0.0）、`cloc`（2.12）の1つを主とし、もう1つで確認する [S37]。clocのREADMEは、文字列中のコメント記号の誤認などの限界を認めている。sccはULOC（重複しない行数）も出せる。

| 数える区分 | 理由 |
|---|---|
| アプリ共通部 / アプリのOS別部 | 主指標 |
| フレームワークCore / アダプター / 生成コード / 設定・マニフェスト | **アプリ側だけを示すと、移しただけの複雑さが見えない** |
| テスト | 別掲 |
| 仕様変更ごとの変更ファイル数・行数・変更したOS別箇所 | 行数より「1か所で済んだか」を表す |

- SwiftUI、Kotlin、TypeScriptは行の密度が違う。言語をまたぐ合計は参考値に留める。
- フレームワークの原価は、2個目・3個目のアプリで回収できるかを計算する。1アプリなら共通版の総量が多くなるのが自然（推測）。

**交絡と対策:**

| 交絡 | 対策 |
|---|---|
| 2回目の実装は仕様理解が進んでいて有利 | 順序を入れ替える。仕様と受入試験を先に固定 |
| 共通版の作者がネイティブ版を雑に作る | ネイティブ版は公式サンプルの流儀に従い、第三者がレビュー |
| 仕様が共通版に都合よく書かれる | 固有機能を要する要件（例: 空間アンカーの復元）を最低1つ含める |
| 変更課題を後から選べる | 変更課題を実装前に登録し、内容を固定 |
| 機器の温度・電池・OS版・部屋 | 記録し、条件順を無作為化。毎回同じ入力を再生 |

**少数標本。** 1人・1アプリ・数機種では母集団への一般化はできない。p値ではなく生データ、中央値、範囲を示す。性能は起動1回ごとを1標本とし、**連続フレームは独立標本として数えない。**

**AI実装の偏り:**

- 学習データが多い技術（Web、Unity等）は有利で、自作フレームワークの知識はモデルにない。文書を与えれば今度は文書の質を測ることになる。
- モデル版、プロンプト、与えた資料、対話回数、人の介入、失敗した試行をすべて残す。同条件で複数回（例: 5回以上）実行し、**最良ではなく全結果**を出す。
- METRの2025年試験ではAI利用で作業時間が19%延びた。2026年2月の追試は推定が短縮側に動いたが信頼区間は0をまたぎ、METR自身が選択効果のため「信頼できない信号」としている [S38]。生産性の主張は対照試験でも難しい。
- 「共通版のほうがAIで速く書けた」は、上記の統制なしには結論にしない。

## C. 実機なしCIで保証できること・できないこと

| 項目 | 実機なしCI | 実機が必要な部分 |
|---|---|---|
| 座標・単位・時刻変換 | ◎ 共有ベクトル | 各OSの実際の値が文書どおりか |
| 状態遷移（つかむ・離す・喪失・復帰） | ◎ 記録と合成入力 | 実際のジェスチャー誤検出、つかみやすさ |
| capability判定の分岐 | ◎ 偽アダプター | 機種・OS版・地域ごとの実際の対応 |
| 各言語・OS向けのビルド | ○ macOSランナー等が必要 | 署名、ストア審査、実機での起動 |
| WebXRのセッション・入力 | ○ IWER / WebXR Test API | Quest Browser、Safari固有の挙動 |
| Jetpack XRの論理 | ○ テスト用ライブラリ(alpha) | 権限画面、実際の手追跡 |
| OpenXRアダプター | △ Meta XR Simulator等で再生。CIランナーでの動作は未検証 | 各ランタイムの差 |
| visionOSの手・平面 | × シミュレータではworld tracking以外が使えないとの報告（2023年頃、検索抜粋のみ）[S39] | 全般 |
| 描画の見た目 | △ CPU描画での画像比較 | 遠近、透過、固視点、色、可読性 |
| 性能 | △ 同一ランナー上の相対的な悪化検出のみ | FPS、熱、電力、GPU |
| メモリ | △ Coreのリーク・割当数 | OS別の実使用量、強制終了の境界 |
| 追跡精度・遅延・ドリフト | × | 外部計測が必要 |
| 触覚・音の定位・酔い・安全 | × | 人による確認が必要 |
| 外部トラッキング | ○ 記録再生、プロトコル解析 | 遮蔽、時計同期、校正、干渉 |

報告の用語（提案）: `simulated`（再生・偽装で確認）、`emulated`（公式エミュレータ）、`device-verified`（機種・OS版・日付つき）を区別し、READMEの対応表もこの3語で書く。

## 未確認・要実機検証

- NatNet EULAの現行条文。公式サイトは本文を機械取得できず、検索抜粋のみ。4.2.0でEULAが改められたとの記載もあり、抜粋が旧版の可能性がある。Linux版の提供状況と位置の単位も未確認。
- Vicon 1.13.0の配布物そのもの（ソースは1.12.0のミラーで確認）。1.13で遮蔽時の戻り値が変わったか。Python/.NETの同梱条件。
- QTMの6DOFの単位と軸の明文規定。剛体が欠測のときのNaN表現（マーカーのみ確認）。
- 各XR OSで、アプリがmocapと共通の時計を得られるか。APIのポーズが予測値の場合の予測幅。
- mocapの赤外線とQuest / Vision Pro / Android XR機のセンサーの干渉。
- TapeDeckをUnity以外（OpenXRネイティブ、Android XR機）で使えるか。`.vrs` の内部形式と利用条件。
- Meta XR SimulatorをGitHub Actionsで動かせるか（GPU、OS、利用条件）。
- ARKit replayのvisionOS対応。現行Xcodeのシミュレータで使えるprovider。
- MonadoのEuRoC記録・再生と模擬ドライバー（公式サイトで模擬HMDの存在のみ確認、評価は未実施）。
- 決定性の実測は1台のLinux x64のみ。Swift、Kotlin、arm64、ブラウザ間は未測定。
- [S8]はプレプリントで、機器のOS版はvisionOS 2.2、Horizon OS v76。現行版の性能を表さない。

## 出典

確認日はすべて 2026-12-24。

| 番号 | URL | 版・更新日 | 取得方法 |
|---|---|---|---|
| S1 | https://www.vicon.com/software/datastream-sdk/ | 1.13.0 | 本文確認。Shogunのgenlock設定は検索抜粋のみ |
| S2 | https://github.com/whoenig/vicon-datastream-sdk | 非公式ミラー 1.12.0、a5096f2 (2026-02-12) | ソース確認 |
| S3 | https://docs.optitrack.com/developer-tools/natnet-sdk/natnet-4.5.md | NatNet 4.5 | 本文確認 |
| S4 | https://docs.optitrack.com/developer-tools/natnet-sdk/latency-measurements.md 、同 natnet-data-types.md 、 https://docs.optitrack.com/motive/data-streaming.md | Motive 3.5系 | 本文確認 |
| S5 | https://docs.qualisys.com/qtm-rt-protocol/ 、 https://github.com/qualisys/qualisys_cpp_sdk 、 https://github.com/qualisys/qualisys_python_sdk | 1.28、242a987、v3.2.0 | 本文・ソース確認 |
| S6 | https://optitrack.com/downloads/developer-tools.html | 版不明 | **検索抜粋のみ** |
| S7 | https://github.com/vrpn/vrpn | 65e21da (2026-12-05) | ソース・ライセンス確認 |
| S8 | https://arxiv.org/html/2508.08642v1 | v1 (2025-08) | 本文確認 |
| S9 | https://github.com/sccn/liblsl | 2ed2d73 (2026-12-11) | ヘッダ・ライセンス確認 |
| S10 | https://github.com/ValveSoftware/openvr | 2.18.4、89a78f2 | ヘッダ・ライセンス確認 |
| S11 | https://github.com/meta-quest/immersive-web-emulation-runtime | npm 2.10.0 (2026-12-22)。ソースは2.11.0相当、a0d256a | ソース・npm確認 |
| S12 | 同上 packages/native・native-node のREADME、 https://www.npmjs.com/package/@iwsdk/runtime-node | 1.4.0-rc.0 (2026-12-23) | 本文確認 |
| S13 | https://www.ncbi.nlm.nih.gov/pmc/articles/PMC9862184/ | Sensors 2023 | **検索抜粋のみ** |
| S14 | https://github.com/KhronosGroup/OpenXR-CTS (specification/registry/xr.xml) | c915489 (2026-12-23) | ソース確認 |
| S15 | https://arxiv.org/html/2404.14894v1 | IEEE RA-L 2024 | 本文確認 |
| S16 | https://github.com/foxglove/mcap | d17c595 (2026-12-21) | 仕様・ライセンス確認 |
| S17 | https://nvidia.github.io/IsaacCapture/main/references/mcap_record_replay.html | main | 本文確認 |
| S18 | https://pmc.ncbi.nlm.nih.gov/articles/PMC10830632/ | Behav Res Methods | 本文確認 |
| S19 | https://github.com/MichaelGrupp/evo | v1.38.3 | ライセンス確認 |
| S20 | https://doc.rust-lang.org/std/primitive.f32.html | stable | 本文確認 |
| S21 | https://tc39.es/ecma262/multipage/numbers-and-dates.html | 最新ドラフト | 本文確認 |
| S22 | https://github.com/WebAssembly/design/blob/main/Nondeterminism.md | main | 本文確認 |
| S23 | https://eprints.whiterose.ac.uk/id/eprint/193470/ | 2022 | **検索抜粋のみ**（書誌ページは確認） |
| S24 | https://developers.meta.com/vr/documentation/unity/unity-quest-tapedeck/ | 2026-05-20更新 | 本文確認 |
| S25 | https://developers.meta.com/vr/documentation/native/xrsim-session-capture/ 、同 xrsim-native-automated-testing/ | 2026-09-03更新 | 本文確認 |
| S26 | https://developers.google.com/ar/develop/recording-and-playback | 2026-12-11更新 | 本文確認 |
| S27 | https://developer.apple.com/documentation/arkit/recording-and-replaying-ar-session-data | 更新日不明 | 本文確認 |
| S28 | https://developer.android.com/develop/xr/jetpack-xr-sdk/arcore/testing | 1.1.0-alpha03 | 本文確認 |
| S29 | https://github.com/immersive-web/webxr-test-api | c1b4cb1 (2026-11-17) | explainer確認 |
| S30 | https://webassembly.github.io/spec/core/appendix/profiles.html | 現行仕様 | 本文確認 |
| S31 | https://github.com/gpuweb/cts/blob/main/docs/fp_primer.md | 4bb3570 (2026-12-14) | 本文確認 |
| S32 | https://github.com/KhronosGroup/OpenXR-CTS (src/conformance) | 1.1.65.0 | 文書確認、構成は目視 |
| S33 | https://developer.apple.com/documentation/visionos/analyzing-the-performance-of-your-visionos-app | 更新日不明 | 本文確認 |
| S34 | https://developers.meta.com/horizon/documentation/unity/ts-ovrmetricstool/ | 更新日未記録 | 本文確認 |
| S35 | https://developers.meta.com/horizon/documentation/native/android/ts-perfettoguide/ | 更新日未記録 | 本文確認 |
| S36 | https://developer.mozilla.org/en-US/docs/Web/API/Performance/measureUserAgentSpecificMemory | 更新日未記録 | 本文確認 |
| S37 | https://github.com/boyter/scc 、 https://github.com/XAMPPRocky/tokei 、 https://github.com/AlDanial/cloc | 4.1.0 / 15.0.0 / 2.12 | README・タグ確認 |
| S38 | https://metr.org/blog/2026-02-24-uplift-update/ | 2026-02-24 | 本文確認 |
| S39 | https://developer.apple.com/forums/thread/738512 | 2023年頃 | **検索抜粋のみ**（開発者フォーラム） |
