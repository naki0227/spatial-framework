# アーキテクチャ案（Phase 1）

状態: **提案・本人確認待ち**（2026-12-24 UTC）。実装はない。OSの挙動はすべて文書上の確認で、実機・ビルド検証はしていない。
根拠: [調査01〜07](../research/) と相互レビュー [08](../research/08-cross-review-facts.md)・[09](../research/09-cross-review-reasoning.md)。以下の `[03]` などは調査資料の番号。

## 決めてほしいこと

| # | 判断 | 推奨 | ADR |
|---|---|---|---|
| 1 | 何を作るか | 描画を持たない「意味層＋アダプター契約＋適合テスト」から始め、中止条件を先に決める | [0001](../adr/0001-scope-and-stop-conditions.md) |
| 2 | 言語と実行方式 | アプリとCoreはTypeScript。ネイティブホストは段階4まで決めず、React Nativeモジュールを既定候補にする | [0002](../adr/0002-language-and-runtime.md) |
| 3 | 2つの目標が衝突したときの原則 | どちらを優先するかをアプリに選ばせ、失われるものを必ず報告する | [0003](../adr/0003-declarative-grab-and-ownership.md) |
| 4 | 最初の2環境 | Macなし: WebXR × Jetpack SceneCore。Macあり: WebXR × visionOS | [0006](../adr/0006-poc-environments.md) |
| 5 | ライセンス | Apache-2.0、DCO、CLAなし | [0007](../adr/0007-license.md) |

## 1. 構想に対する指摘

1. **「1コードで複数XR」「Capability」「AI向け」に独自性はない。** ViroReact、Godot 4.8、WebSpatial、IWSDKに先行実装がある [06]。
2. **最も近い競合はGoogleの `google/three-live`（Apache-2.0、2026-10公開、公式サポート製品ではない）。** 1つのThree.jsコードをRealityKit・Jetpack XR・WebXRへ対応付けると掲げ、`userData.xr = { grab: … }` という宣言的な掴み、機械可読な対応表、CLI、MCPまで持つ [08 §2]。
   ただし公開コード（2026-12-24時点）では、SceneCoreへの取付けは利用者が実装するインターフェースだけで、visionOSでもOS標準の `ManipulationComponent` を使っていない。
   残る差の候補は3つ。(a) OS標準の操作部品への実際の委譲と所有権の契約、(b) 許可・喪失を含む実行時Capability、(c) visionOSとAndroid XRを独立に扱う適合テスト。不在の証明ではなく、先に埋められる可能性もある。
3. **「OS差を意識しない」と「固有機能を失わない」は実際に衝突する。** 「箱を机の面だけで滑らせる」と制約を加えると、visionOSでもSceneCoreでもOS任せの操作から外れ、持ち替えなどの操作感を失いうる [09 §3.2]。設計で消せないので、選択と報告の対象にする。
4. **「Honoのような軽さ」はブラウザでしか言えない。** XRにはWeb標準のRequest/Responseに当たる共通土台がなく、差を埋めるコードはアダプターへ移るだけである [06 §4]。軽さは「Coreの依存ゼロ」として守る。
5. **「Flutterのような」描画統一は採れない。** visionOSで他アプリと並ぶVolumeに立体を出すにはOSの描画（RealityKit等）が要る [03]。
6. **スマートグラスは一括りにできない。** Meta Ray-Ban DisplayやEven G2は2D表示で6DoFがなく、3Dの世界モデルは適用できない。XREAL AURAとSnap SPECSは適用できる [04 §B-2]。
7. **World Coreの概念候補は多すぎる。** World / Relation / Behavior / 汎用ECSは、箱1個の検証では使い道がない。ECSはRealityKitなどOS側にもあり、二重管理になる。
8. **標準側が動いている。** Khronosは、OSが描画する宣言的シーンとMCPブリッジを検討中と公表した [02]。独自仕様を厚くすると後発の標準と競合する。

## 2. 全体像

```text
アプリ（TypeScript・1つのコード）
  │ Common API …… 宣言（物体・grabbable）と、意味のあるイベントだけ
  ▼
Core（依存ゼロの純粋なTS。DOM / RN / JSエンジン / 描画APIを知らない）
  │ Platform Interface …… Command[] ↓   HostEvent[] ↑   Capability（照会・購読）
  ▼
Adapter（各OSの言語。描画・追従・座標変換・権限・スレッドはここに閉じる）
  ├ web        three.js + WebXR       アプリ所有の描画
  ├ scenecore  Kotlin + SceneCore     OS所有の描画
  ├ realitykit Swift + RealityKit     OS所有の描画
  └ fake       常在入力型・一時入力型・OS所有型 …… CI用
spec/ …… Capability・イベント・診断コードと、適合テストのケース
```

**境界の規則**

- 毎フレームのトラッキング値は、既定ではCoreへ渡さない。visionOSはそもそも視線を渡さず、手には許可とImmersive Spaceが要る [03][07 §3]。理由は転送速度ではない。
- Coreに独自の描画ループを持たせない。SceneCoreやRealityKitではOSが描く。
- アダプターは、OSの既定値が契約と食い違うとき必ず上書きする。visionOSは `releaseBehavior = .stay`（既定は元の位置へ戻る）、SceneCoreは `createSystemMovable` に `scaleInZ = false`（既定は距離で大きさが変わる）[09 §3]。

## 3. World Core

初期に持つのは5つだけ。

| 概念 | 内容 |
|---|---|
| Presentation | 0個以上の表示領域。`bounded` / `immersive` と状態を持つ。ユーザーやOSがいつでも閉じられる |
| Entity | 安定ID、置かれている空間、剛体Pose、scale、見た目（box / glb） |
| Intent | 事前の宣言。最初は `grabbable` だけ |
| Event | 意味の変化。`began / updated / releasing / finished` など |
| Capability | 静的な対応表と、購読できる実行時状態 |

持たないもの: 汎用ECS、物理、Relation、Behavior、マテリアル言語、アセット形式（glTFを使う）。必要が実例で出てから足す。
「updateループでなく、世界の宣言として書く」という考え方は `grabbable` の形に取り入れる。独自言語は要らない。

## 4. 掴む操作の契約

**`grabbable` は事前の宣言で、`finished` まではアダプターがtransformを所有する。**
「掴まれたらアプリが `attach` を返す」方式は採らない。visionOSとSceneCoreでは、OSがアプリの応答を待たずに物体を動かすため成立しない [09]。

| 保証する | 保証しない |
|---|---|
| 1物体に同時に1つの掴み。`began` 1回 → `updated` 0回以上 → `finished` 1回 | 手と物体の動きの比、慣性、遠距離の増幅 |
| `finished` に最終Poseが入る | `updated` の頻度 |
| 掴んでいる間のアプリからの書込みは、黙って捨てず診断を返す | 時刻と左右の手（SceneCoreの移動イベントにはない） |
| 実現方式 `realizedBy` と、有効にならなかった要求を返す | 掴む場所、ホバー、音の見え方・聞こえ方 |
| 終了理由は `released / cancelled / lost / unknown`。分からなければ `unknown` | 全OSで理由が分かること |

制約とOSの操作感が両立しないとき、`prefer: "native-feel"` は制約を外して報告し、`"exact"` はアプリ計算方式に切り替えて失う機能を報告する。どちらの場合も黙って劣化させない。

## 5. Capability System

2つに分ける。

- **静的な対応表**（ビルド時）: アダプターのmanifestから生成し、手書きしない。対応可否とは別の軸で、検証段階 `documented / simulated / emulated / device-verified` を付ける。`device-verified` には機種・OS版・日付の記録を必須にする。
- **実行時状態**（購読可）: `available(制約) / needs-permission / unavailable(理由) / unsupported`。

判定はOS名や機種名では行わない。アプリは能力を必須・任意に分けて宣言し、必須が欠ければ開始前に失敗させる。偽の値は作らない（visionOSの頭アンカーは、取得できないとき恒等変換を返す例がある [03]）。
共通語彙に視線の姿勢（`gaze`）は入れない。visionOSで実装できないからで、OpenXRの視線はNative / Extensionで扱う。

## 6. APIの4層

| 層 | 用途 | 規則 |
|---|---|---|
| Common | 最初の2環境で同じ意味を保証できるもの | 適合テストに通ったものだけを置く |
| Capability付き | 一部の環境にだけある機能（回転、両手拡縮、制約） | 使う前に状態を確認する。未確認の使用は静的に警告する |
| Native | RealityKitの `Entity` など実体の取得 | 取得したentityは以後アプリの責任。Coreの所有権規則から外れたことを診断に残す |
| Extension | 第三者のアダプター・機能・外部計測 | 名前空間つきのkeyとmanifest。Coreの変更なしで追加できること |

Native APIの使用箇所の数は、共通契約からの漏れを示す指標としてPoCで記録する。

## 7. 座標・時間

- 右手系、+Y上、−Z前、m。Poseは剛体（位置＋四元数）で、scaleは分ける。
- Poseは必ず「どの空間から見たか」を伴う。グローバルな世界座標は置かない。原点の変更はイベントで通知する。
- 時刻は整数ns＋時計ID＋由来（OS / アダプター受信時）。dtを累積しない。

## 8. インターフェースのスケッチ

TypeScript 7.1.2の `--strict` で型検査済み（2026-12-24）。確かめたのは型として矛盾しないことだけで、動作ではない。

```ts
// ---- 基本値 -------------------------------------------------------------
type EntityId = string & { readonly __brand: "EntityId" };
type PresentationId = string & { readonly __brand: "PresentationId" };

/** 剛体姿勢。右手系・+Y上・-Z前・m。scale は別に持つ */
interface Pose { p: readonly [number, number, number]; q: readonly [number, number, number, number] }
/** Pose は必ず「どの空間から見たか」を伴う */
type Space =
  | { kind: "entity"; id: EntityId }
  | { kind: "presentation"; id: PresentationId };
interface Located { pose: Pose; in: Space }
/** 時刻は整数ns。origin で OS由来か受信時刻かを区別し、時計をまたいで引き算しない */
interface Stamp { ns: bigint; clock: string; origin: "platform" | "adapter-received" }

// ---- Capability -----------------------------------------------------------
interface Capabilities {
  "grab.translate": {};
  "grab.rotate": {};
  "grab.scale": {};
  "grab.constrain": { shapes: readonly ("plane" | "axis")[] };
  "presentation.bounded": {};
  "presentation.immersive": { background: "opaque" | "passthrough" | "additive" };
}
type CapabilityKey = keyof Capabilities;
type CapabilityState<K extends CapabilityKey> =
  | { status: "available"; constraints: Capabilities[K] }
  | { status: "needs-permission"; permission: string }
  | { status: "unavailable"; reason: "wrong-presentation" | "denied" | "revoked" | "tracking-lost" | "device-disconnected" }
  | { status: "unsupported" };

// ---- 掴む -----------------------------------------------------------------
type RealizedBy = "os-managed" | "os-proposed" | "app-computed";
type GrabConstraint =
  | { shape: "plane"; normal: readonly [number, number, number] }
  | { shape: "axis"; axis: readonly [number, number, number] };
interface GrabbableSpec {
  rotate?: "required" | "optional" | "forbidden"; // 既定 optional
  scale?: "required" | "optional" | "forbidden";  // 既定 forbidden
  constrain?: GrabConstraint;
  /** OSの操作感と指定した制約が両立しないとき、どちらを優先するか */
  prefer: "native-feel" | "exact";
}
type GrabEvent = { target: EntityId; grab: number; at?: Stamp; hand?: "left" | "right" } & (
  | { type: "began"; realizedBy: RealizedBy }
  | { type: "updated"; located: Located; scale: number }
  | { type: "releasing" }
  | { type: "finished"; located: Located; scale: number;
      reason: "released" | "cancelled" | "lost" | "unknown"; synthesized: boolean }
);
/** 宣言に対し、実際に何が有効になったかを必ず返す */
type GrabGrant =
  | { ok: true; realizedBy: RealizedBy; rotate: boolean; scale: boolean; constrained: boolean; dropped: readonly Diagnostic[] }
  | { ok: false; diagnostic: Diagnostic };

interface Diagnostic { code: string; severity: "error" | "warning" | "info"; message: string; target?: EntityId; platform?: string; docs?: string }

// ---- Platform Interface（アダプターが実装する面） -------------------------
type Command =
  | { op: "create"; id: EntityId; in: Space; at: Pose; scale: number; visual: Visual }
  | { op: "place"; id: EntityId; at: Located; scale?: number }
  | { op: "grabbable"; id: EntityId; spec: GrabbableSpec | null }
  | { op: "destroy"; id: EntityId };
type Visual = { kind: "box"; size: readonly [number, number, number]; color: string } | { kind: "glb"; uri: string };
type HostEvent =
  | GrabEvent
  | { type: "grab.granted"; target: EntityId; grant: GrabGrant }
  | { type: "capability"; key: CapabilityKey; state: CapabilityState<CapabilityKey> }
  | { type: "presentation"; id: PresentationId; state: "opening" | "interactive" | "visible" | "hidden" | "closed"; by: "app" | "user" | "system" }
  | { type: "origin.reset"; id: PresentationId }
  | { type: "diagnostic"; diagnostic: Diagnostic };
interface PlatformAdapter<Native = unknown> {
  readonly id: string;
  start(sink: (events: readonly HostEvent[]) => void): Promise<void>;
  apply(commands: readonly Command[]): void;
  capability<K extends CapabilityKey>(key: K): CapabilityState<K>;
  request(key: CapabilityKey): Promise<CapabilityState<CapabilityKey>>;
  open(kind: "bounded" | "immersive"): Promise<PresentationId>;
  /** Native API: 固有SDKの実体。取得すると所有権の規則は利用者の責任になる */
  native(id: EntityId): Native | undefined;
  stop(): Promise<void>;
}

```

## 9. AI向けインターフェース

効果が高く安い順に進める。

1. 型と、実機なしで動くfakeアダプター。失敗出力は短く、診断コードを付ける。
2. `check --json` / `capabilities --json` のCLI。診断は `{code, severity, message, target, platform, docs}`。
3. `AGENTS.md`、仕様から生成する対応表と `llms.txt`。
4. MCPサーバーは後回し。現行仕様の変化が大きく [07 §5.3]、CLIがあれば後から薄く包める。

「AIが空間を理解する」機能（物体認識・関係推定）はCoreの範囲外とする。外部送信はしない。利用状況の計測も入れない。

## 10. テストと実機検証

| 層 | 内容 | 場所 |
|---|---|---|
| Unit | Coreの順序・所有権・診断 | Linux、毎PR |
| Contract | 共有JSONケースを全アダプターとfakeに適用。判定は `pass / fail / unsupported / not_run` で、unsupportedの数を必ず表示 | Linux、毎PR |
| Web結合 | Playwright + IWER。visionOS型の一時入力はIWERにないため自作のfakeで補う [01] | Linux、毎PR |
| SceneCore | Robolectric + 公式testing artifact | Linux、毎PR |
| visionOS | ビルドとSimulator | GitHubの `xcode-27` runner |
| 実機 | 操作感・追従・権限・性能・メモリ | 手動の記録表 |

fakeの合格が示すのは「契約が自分の理解と矛盾しない」ことまでで、OSの実挙動の証明ではない。
外部計測（Vicon等）は「描画を持たないデータ源」としてExtensionで扱う。契約案は [05 §A2] にあるが、計測室を使える時期が決まるまで実装しない。

## 11. 予定するリポジトリ構成（未作成）

```text
spec/                 Capability・イベント・診断コード、適合テストのケース
packages/core/        依存ゼロのTS
packages/conformance/ ケースの実行と判定
adapters/{fake,web,scenecore,realitykit}/
examples/box-carry/   共通版・ネイティブ版・既存OSS版
```

## 12. 見直す条件

- KhronosのSystem Renderingが公開されたら、宣言部分をそれに合わせられるか確認する。
- visionOSのSafariが `immersive-ar` に対応したら、realitykitアダプターの価値を再評価する。
- 2つ目のアダプターで、アプリに所有者の分岐が必要になったら `grabbable` をCommonから外す。
