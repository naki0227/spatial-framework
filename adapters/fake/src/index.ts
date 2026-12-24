import {
  type CapabilityKey,
  type CapabilityState,
  type Command,
  constrainPose,
  type GrabEnd,
  type GrabSpec,
  type GrabStrategy,
  type HostEvent,
  type PlatformAdapter,
  type Pose,
  type PresentationKind,
} from "@spatial-framework/core";

/**
 * 文書から読み取った各環境の性質を、手で操作できる形にしたもの。
 * 通ることは「契約が理解と矛盾しない」ことを示すだけで、実OSの挙動の証明ではない。
 */
export interface FakeProfile {
  readonly name: string;
  readonly kinds: readonly PresentationKind[];
  readonly strategies: readonly GrabStrategy[];
  /** 終わった理由をアプリへ伝えられるか（SceneCoreの移動イベントは区別しない） */
  readonly knowsEndReason: boolean;
}

const computed: GrabStrategy = {
  id: "app-computed",
  rotate: "selectable",
  scale: "selectable",
  constrain: ["plane", "axis"],
  native: [],
};

export const profiles = {
  webLike: {
    name: "fake-web",
    kinds: ["immersive", "bounded"],
    strategies: [computed],
    knowsEndReason: true,
  },
  sceneCoreLike: {
    name: "fake-scenecore",
    kinds: ["immersive"],
    strategies: [
      {
        id: "os-managed",
        rotate: "locked",
        scale: "locked",
        constrain: [],
        native: ["affordance"],
      },
      {
        id: "os-proposed",
        rotate: "locked",
        scale: "locked",
        constrain: ["plane", "axis"],
        native: ["affordance"],
      },
      {
        id: "app-computed",
        rotate: "locked",
        scale: "selectable",
        constrain: ["plane", "axis"],
        native: [],
      },
    ],
    knowsEndReason: false,
  },
  visionLike: {
    name: "fake-visionos",
    kinds: ["bounded", "immersive"],
    strategies: [
      {
        id: "os-managed",
        rotate: "selectable",
        scale: "selectable",
        constrain: [],
        native: ["gaze-hover", "handoff", "sound"],
      },
      { ...computed, native: ["gaze-hover"] },
    ],
    knowsEndReason: true,
  },
} satisfies Record<string, FakeProfile>;

interface Body {
  readonly in: string;
  pose: Pose;
  scale: number;
  color: string | undefined;
  grab: { use: GrabStrategy["id"]; spec: GrabSpec } | undefined;
  start: Pose | undefined;
}

export class FakeAdapter implements PlatformAdapter {
  readonly name: string;
  readonly bodies = new Map<string, Body>();
  readonly capabilities = new Map<CapabilityKey, CapabilityState>();
  readonly #profile: FakeProfile;
  #emit: (events: readonly HostEvent[]) => void = () => {};

  constructor(profile: FakeProfile) {
    this.name = profile.name;
    this.#profile = profile;
    for (const kind of profile.kinds) this.capabilities.set(kind, { status: "available" });
  }

  async capability(key: CapabilityKey): Promise<CapabilityState> {
    return this.capabilities.get(key) ?? { status: "unsupported" };
  }
  grabStrategies(): readonly GrabStrategy[] {
    return this.#profile.strategies;
  }
  connect(sink: (events: readonly HostEvent[]) => void): void {
    this.#emit = sink;
  }
  async open(): Promise<void> {}
  async close(id: string): Promise<void> {
    for (const [key, body] of this.bodies) if (body.in === id) this.bodies.delete(key);
    this.#emit([{ type: "presentation", id, state: "closed" }]);
  }
  native(id: string): unknown {
    return this.bodies.get(id);
  }

  apply(commands: readonly Command[]): void {
    for (const c of commands) {
      if (c.op === "create") {
        const color = c.visual.kind === "box" ? c.visual.color : undefined;
        const { pose, scale } = c;
        this.bodies.set(c.id, {
          in: c.in,
          pose,
          scale,
          color,
          grab: undefined,
          start: undefined,
        });
        continue;
      }
      const body = this.#body(c.id);
      if (c.op === "place") Object.assign(body, { pose: c.pose, scale: c.scale });
      else if (c.op === "color") body.color = c.color;
      else if (c.op === "grab") body.grab = c.use ? { use: c.use, spec: c.spec } : undefined;
      else this.bodies.delete(c.id);
    }
  }

  // --- 利用者の動作 ---

  /** 掴めたらtrue */
  grab(id: string): boolean {
    const body = this.#body(id);
    if (!body.grab || body.start) return false;
    body.start = body.pose;
    this.#emit([{ type: "grab.began", id }]);
    return true;
  }

  /** 手の動き。OS任せの方式では制約がかからないことも再現する。 */
  move(id: string, proposed: Pose): void {
    const body = this.#body(id);
    if (!body.grab || !body.start) throw new Error(`${id} is not held`);
    const { use, spec } = body.grab;
    body.pose = use === "os-managed" ? proposed : constrainPose(body.start, proposed, spec);
    this.#emit([{ type: "grab.updated", id, pose: body.pose, scale: body.scale }]);
  }

  end(id: string, reason: Exclude<GrabEnd, "unknown">): void {
    const body = this.#body(id);
    body.start = undefined;
    const known = this.#profile.knowsEndReason ? reason : "unknown";
    this.#emit([{ type: "grab.finished", id, pose: body.pose, scale: body.scale, reason: known }]);
  }

  emit(...events: readonly HostEvent[]): void {
    this.#emit(events);
  }

  #body(id: string): Body {
    const body = this.bodies.get(id);
    if (!body) throw new Error(`no such entity: ${id}`);
    return body;
  }
}
