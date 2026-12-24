// アプリとアダプターの境界。JSONで表せる値だけを使う（Kotlin / Swiftのアダプターと共有するため）。

export type Vec3 = readonly [number, number, number];
/** 四元数 (x, y, z, w) */
export type Quat = readonly [number, number, number, number];

/** 剛体姿勢。Presentationの原点基準、右手系・+Y上・-Z前・m。scaleは含めない。 */
export interface Pose {
  readonly p: Vec3;
  readonly q: Quat;
}

/** 環境ごとに解釈が割れないよう、#rrggbb だけを受け付ける */
export type Color = `#${string}`;

export type Visual =
  | { readonly kind: "box"; readonly size: Vec3; readonly color: Color }
  | { readonly kind: "glb"; readonly uri: string };

/** bounded: 他のUIと並ぶ有限の領域 / immersive: 利用者の周囲の空間 */
export type PresentationKind = "bounded" | "immersive";

/** planeは法線に垂直な面の上、axisは軸の上だけを動く。どちらも掴んだ時の位置を通る。 */
export interface GrabConstraint {
  readonly shape: "plane" | "axis";
  readonly direction: Vec3;
}

export interface GrabSpec {
  /** 省略時は環境の標準に任せる */
  readonly rotate?: boolean;
  /** 省略時はfalse。実寸の物体が意図せず拡縮しないようにする */
  readonly scale?: boolean;
  readonly constrain?: GrabConstraint;
}

export type Freedom = "free" | "locked" | "selectable";

/** アダプターが提供できる掴み方の1つ。OSの操作感に近い順に並べて宣言する。 */
export interface GrabStrategy {
  readonly id: "os-managed" | "os-proposed" | "app-computed";
  readonly rotate: Freedom;
  readonly scale: Freedom;
  readonly constrain: readonly GrabConstraint["shape"][];
  /** この方式でだけ得られるOS固有の操作感（例: "handoff"） */
  readonly native: readonly string[];
}

export type Command =
  | {
      readonly op: "create";
      readonly id: string;
      readonly in: string;
      readonly pose: Pose;
      readonly scale: number;
      readonly visual: Visual;
    }
  | { readonly op: "place"; readonly id: string; readonly pose: Pose; readonly scale: number }
  | { readonly op: "color"; readonly id: string; readonly color: Color }
  | {
      readonly op: "grab";
      readonly id: string;
      readonly use: GrabStrategy["id"] | null;
      readonly spec: GrabSpec;
    }
  | { readonly op: "destroy"; readonly id: string };

export type GrabEnd = "released" | "cancelled" | "lost" | "unknown";

export type HostEvent =
  | { readonly type: "grab.began"; readonly id: string }
  | {
      readonly type: "grab.updated";
      readonly id: string;
      readonly pose: Pose;
      readonly scale: number;
    }
  | {
      readonly type: "grab.finished";
      readonly id: string;
      readonly pose: Pose;
      readonly scale: number;
      readonly reason: GrabEnd;
    }
  | {
      readonly type: "presentation";
      readonly id: string;
      readonly state: "interactive" | "visible" | "hidden" | "closed";
    }
  | { readonly type: "capability"; readonly key: CapabilityKey; readonly state: CapabilityState }
  | { readonly type: "diagnostic"; readonly diagnostic: Diagnostic };

export type CapabilityKey = PresentationKind | "grab";

export type CapabilityState =
  | { readonly status: "available" }
  | { readonly status: "needs-permission"; readonly permission: string }
  | { readonly status: "unavailable"; readonly reason: string }
  | { readonly status: "unsupported" };

export interface Diagnostic {
  readonly code: string;
  readonly severity: "error" | "warning" | "info";
  readonly message: string;
  readonly target?: string;
}

/**
 * 各環境のアダプターが実装する面。
 * - `grab.began` 1回に対し `grab.finished` を必ず1回返す。OSが知らせない終わりはアダプターが補う。
 * - 掴まれている間に届いた `place` と `grab` は適用しない。
 * - イベントを渡した先で、すぐに `apply` が呼ばれることがある。
 */
export interface PlatformAdapter {
  readonly name: string;
  capability(key: CapabilityKey): Promise<CapabilityState>;
  /** OSの操作感に近い順。掴めない場合は空 */
  grabStrategies(kind: PresentationKind): readonly GrabStrategy[];
  connect(sink: (events: readonly HostEvent[]) => void): void;
  open(id: string, kind: PresentationKind): Promise<void>;
  apply(commands: readonly Command[]): void;
  close(id: string): Promise<void>;
  /** 固有SDKの実体への逃げ道。以後の整合は利用者の責任になる */
  native(id: string): unknown;
}
