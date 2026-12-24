import type {
  CapabilityState,
  Command,
  Diagnostic,
  GrabEnd,
  GrabSpec,
  HostEvent,
  PlatformAdapter,
  Pose,
  PresentationKind,
  Visual,
} from "./contract.ts";
import { chooseGrab, type GrabChoice } from "./grab.ts";

export interface GrabHandlers {
  onStart?(entity: Entity): void;
  onMove?(entity: Entity): void;
  /** entity.pose が最終位置。reasonは区別できない環境では "unknown" */
  onEnd?(entity: Entity, reason: GrabEnd): void;
}

/** 必要な場面をこの環境で開けない。始める前に失敗させ、何も描かれない状態を作らない。 */
export class UnsupportedError extends Error {
  override readonly name = "UnsupportedError";
  readonly states: Readonly<Partial<Record<PresentationKind, CapabilityState>>>;
  constructor(
    adapter: string,
    states: Readonly<Partial<Record<PresentationKind, CapabilityState>>>,
  ) {
    super(`${adapter} cannot open: ${JSON.stringify(states)}`);
    this.states = states;
  }
}

/** Entityへの操作をWorldへ伝える。アプリには公開しない。 */
interface Link {
  send(command: Command): void;
  report(diagnostic: Diagnostic): void;
  forget(id: string): void;
}

export class Entity {
  readonly id: string;
  readonly presentation: Presentation;
  #pose: Pose;
  #scale: number;
  #held = false;
  #alive = true;
  #handlers: GrabHandlers = {};
  readonly #link: Link;

  constructor(id: string, presentation: Presentation, pose: Pose, scale: number, link: Link) {
    this.id = id;
    this.presentation = presentation;
    this.#pose = pose;
    this.#scale = scale;
    this.#link = link;
  }

  get pose(): Pose {
    return this.#pose;
  }
  get scale(): number {
    return this.#scale;
  }
  get held(): boolean {
    return this.#held;
  }
  get alive(): boolean {
    return this.#alive;
  }

  /** 位置を変える。掴まれている間はアダプターが動かしているため、変えずにfalseを返す。 */
  place(pose: Pose, scale = this.#scale): boolean {
    if (!this.#usable("place")) return false;
    if (this.#held) {
      this.#link.report({
        code: "PLACE_WHILE_HELD",
        severity: "warning",
        message: "The entity is being held. Move it in onEnd instead.",
        target: this.id,
      });
      return false;
    }
    this.#pose = pose;
    this.#scale = scale;
    this.#link.send({ op: "place", id: this.id, pose, scale });
    return true;
  }

  setColor(color: string): void {
    if (this.#usable("setColor")) this.#link.send({ op: "color", id: this.id, color });
  }

  /** 掴めるようにする。掴み方は環境に合わせて自動で選ばれる。 */
  grabbable(spec: GrabSpec = {}, handlers: GrabHandlers = {}): GrabChoice {
    if (!this.#usable("grabbable")) return { use: null, unmet: ["grab"], lost: [] };
    if (spec.constrain && !spec.constrain.direction.some((n) => n !== 0)) {
      throw new RangeError("constrain.direction must not be zero");
    }
    const choice = chooseGrab(this.presentation.strategies, spec);
    this.#handlers = handlers;
    this.#link.send({ op: "grab", id: this.id, use: choice.use?.id ?? null, spec });
    if (choice.unmet.length > 0) {
      this.#link.report({
        code: "GRAB_UNMET",
        severity: "error",
        message: `Not available here: ${choice.unmet.join(", ")}`,
        target: this.id,
      });
    }
    if (choice.lost.length > 0) {
      this.#link.report({
        code: "GRAB_NATIVE_LOST",
        severity: "info",
        message: `Given up to honour the request: ${choice.lost.join(", ")}`,
        target: this.id,
      });
    }
    return choice;
  }

  destroy(): void {
    if (!this.#alive) return;
    this.#link.send({ op: "destroy", id: this.id });
    this.retire();
  }

  /** @internal 掴みの途中なら終わらせてから無効にする */
  retire(): void {
    if (!this.#alive) return;
    this.#alive = false;
    this.#link.forget(this.id);
    this.#finish("cancelled");
  }

  /** @internal */
  receive(event: Extract<HostEvent, { type: `grab.${string}` }>): void {
    if ((event.type === "grab.began") === this.#held) {
      this.#link.report({
        code: "ADAPTER_PROTOCOL",
        severity: "error",
        message: `${event.type} while ${this.#held ? "held" : "not held"}`,
        target: this.id,
      });
    } else if (event.type === "grab.began") {
      this.#held = true;
      this.#handlers.onStart?.(this);
    } else {
      this.#pose = event.pose;
      this.#scale = event.scale;
      if (event.type === "grab.updated") this.#handlers.onMove?.(this);
      else this.#finish(event.reason);
    }
  }

  #finish(reason: GrabEnd): void {
    if (!this.#held) return;
    this.#held = false;
    this.#handlers.onEnd?.(this, reason);
  }

  #usable(action: string): boolean {
    if (this.#alive) return true;
    this.#link.report({
      code: "ENTITY_GONE",
      severity: "warning",
      message: `${action} on a destroyed entity`,
      target: this.id,
    });
    return false;
  }
}

export type PresentationState = Extract<HostEvent, { type: "presentation" }>["state"];

export class Presentation {
  readonly id: string;
  readonly kind: PresentationKind;
  /** @internal */
  readonly strategies: ReturnType<PlatformAdapter["grabStrategies"]>;
  state: PresentationState = "interactive";
  onState?: (state: PresentationState) => void;
  readonly #world: World;

  constructor(id: string, kind: PresentationKind, world: World) {
    this.id = id;
    this.kind = kind;
    this.#world = world;
    this.strategies = world.adapter.grabStrategies(kind);
  }

  add(visual: Visual, pose: Pose, scale = 1): Entity {
    return this.#world.addTo(this, visual, pose, scale);
  }

  close(): Promise<void> {
    return this.#world.adapter.close(this.id);
  }
}

export class World {
  readonly adapter: PlatformAdapter;
  onDiagnostic: (diagnostic: Diagnostic) => void;
  onCapability?: (event: Extract<HostEvent, { type: "capability" }>) => void;
  readonly #entities = new Map<string, Entity>();
  readonly #presentations = new Map<string, Presentation>();
  readonly #link: Link;
  #next = 0;

  constructor(adapter: PlatformAdapter, onDiagnostic: (diagnostic: Diagnostic) => void) {
    this.adapter = adapter;
    this.onDiagnostic = onDiagnostic;
    this.#link = {
      send: (command) => adapter.apply([command]),
      report: (diagnostic) => this.onDiagnostic(diagnostic),
      forget: (id) => this.#entities.delete(id),
    };
    adapter.connect((events) => {
      for (const event of events) this.#receive(event);
    });
  }

  /** 使える場面を先頭から順に試す。どれも使えなければ UnsupportedError。 */
  async open(...kinds: readonly [PresentationKind, ...PresentationKind[]]): Promise<Presentation> {
    const states: Partial<Record<PresentationKind, CapabilityState>> = {};
    for (const kind of kinds) {
      const state = await this.adapter.capability(kind);
      states[kind] = state;
      // 許可が要る場合は、開くときにOSが利用者へ尋ねる
      if (state.status !== "available" && state.status !== "needs-permission") continue;
      const presentation = new Presentation(`p${this.#next++}`, kind, this);
      this.#presentations.set(presentation.id, presentation);
      try {
        await this.adapter.open(presentation.id, kind);
        return presentation;
      } catch (error) {
        this.#presentations.delete(presentation.id);
        const reason = error instanceof Error ? error.message : String(error);
        states[kind] = { status: "unavailable", reason };
      }
    }
    throw new UnsupportedError(this.adapter.name, states);
  }

  /** @internal */
  addTo(presentation: Presentation, visual: Visual, pose: Pose, scale: number): Entity {
    if (presentation.state === "closed") throw new Error("The presentation is closed");
    const entity = new Entity(`e${this.#next++}`, presentation, pose, scale, this.#link);
    this.#entities.set(entity.id, entity);
    this.#link.send({ op: "create", id: entity.id, in: presentation.id, pose, scale, visual });
    return entity;
  }

  #receive(event: HostEvent): void {
    if (event.type === "diagnostic") this.onDiagnostic(event.diagnostic);
    else if (event.type === "capability") this.onCapability?.(event);
    else if (event.type === "presentation") this.#presentationChanged(event.id, event.state);
    else {
      const entity = this.#entities.get(event.id);
      if (entity) entity.receive(event);
      // 破棄と入れ違いに届いたイベントは正常。発行していないIDだけを誤りとして扱う
      else if (!(Number(event.id.slice(1)) < this.#next)) {
        this.onDiagnostic({
          code: "ADAPTER_PROTOCOL",
          severity: "error",
          message: `${event.type} for an unknown entity`,
          target: event.id,
        });
      }
    }
  }

  #presentationChanged(id: string, state: PresentationState): void {
    const presentation = this.#presentations.get(id);
    if (!presentation || presentation.state === "closed") return;
    presentation.state = state;
    if (state === "closed") {
      for (const entity of [...this.#entities.values()]) {
        if (entity.presentation === presentation) entity.retire();
      }
      this.#presentations.delete(id);
    }
    presentation.onState?.(state);
  }
}
