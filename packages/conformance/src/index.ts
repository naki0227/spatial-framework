import {
  type Command,
  constrainPose,
  type GrabSpec,
  type GrabStrategy,
  type HostEvent,
  type PlatformAdapter,
  type Pose,
} from "@spatial-framework/core";

/** 計算誤差として許す差。位置はm、四元数は内積の1との差、拡縮は倍率の差。 */
const TOLERANCE = 1e-3;

interface Body {
  readonly in: string;
  pose: Pose;
  scale: number;
  grab: { readonly strategy: GrabStrategy; readonly spec: GrabSpec } | undefined;
  /** 掴み始めの姿勢と大きさ。掴まれていなければundefined */
  start: { readonly pose: Pose; readonly scale: number } | undefined;
}

/**
 * アダプターを包み、契約と違う動きを診断 `ADAPTER_CONTRACT` としてWorldへ流す。元のイベントは変えない。
 * 掴みの開始と終了の対応はCoreが常に見ている（`ADAPTER_PROTOCOL`）ので、ここでは値と約束を見る。
 *
 *     const world = new World(checked(new MyAdapter()), report);
 */
export function checked(adapter: PlatformAdapter): PlatformAdapter {
  const bodies = new Map<string, Body>();
  const strategies = new Map<string, readonly GrabStrategy[]>();
  const states = new Map<string, string>();

  const send = (command: Command): void => {
    if (command.op === "create") {
      const { pose, scale } = command;
      bodies.set(command.id, { in: command.in, pose, scale, grab: undefined, start: undefined });
      return;
    }
    const body = bodies.get(command.id);
    if (!body) return;
    if (command.op === "destroy") bodies.delete(command.id);
    // 掴まれている間に届いたplaceとgrabは、適用しないのが契約
    else if (body.start) return;
    else if (command.op === "place")
      Object.assign(body, { pose: command.pose, scale: command.scale });
    else if (command.op === "grab") {
      const strategy = strategies.get(body.in)?.find((s) => s.id === command.use);
      body.grab = strategy && { strategy, spec: command.spec };
    }
  };

  /** イベント1つに対する違反。状態も進める。 */
  const receive = (event: HostEvent): string[] => {
    if (event.type === "presentation") {
      states.set(event.id, event.state);
      if (event.state === "closed") {
        for (const [id, body] of bodies) if (body.in === event.id) bodies.delete(id);
      }
      return [];
    }
    if (event.type === "capability" || event.type === "diagnostic") return [];
    const body = bodies.get(event.id);
    if (!body) return [];
    if (event.type === "grab.began") {
      body.start = { pose: body.pose, scale: body.scale };
      const problems: string[] = [];
      if (!body.grab) problems.push("began although the entity is not grabbable");
      const state = states.get(body.in) ?? "interactive";
      if (state !== "interactive") problems.push(`began while the presentation is ${state}`);
      return problems;
    }
    const { start, grab } = body;
    const problems = invalid(event.pose, event.scale);
    if (problems.length === 0) {
      if (start && grab) problems.push(...broken(start, event, grab.strategy, grab.spec));
      body.pose = event.pose;
      body.scale = event.scale;
    }
    if (event.type === "grab.finished") body.start = undefined;
    return problems;
  };

  return {
    name: adapter.name,
    capability: (key) => adapter.capability(key),
    grabStrategies: (kind) => adapter.grabStrategies(kind),
    connect: (sink) =>
      adapter.connect((events) => {
        // 受け手がその場でapplyを呼ぶことがあるので、1つずつ調べてから渡す
        for (const event of events) {
          const target = "id" in event ? event.id : "";
          const found = receive(event).map(
            (problem): HostEvent => ({
              type: "diagnostic",
              diagnostic: {
                code: "ADAPTER_CONTRACT",
                severity: "error",
                message: `${event.type}: ${problem}`,
                target,
              },
            }),
          );
          sink([event, ...found]);
        }
      }),
    open: async (id, kind) => {
      strategies.set(id, adapter.grabStrategies(kind));
      await adapter.open(id, kind);
    },
    apply: (commands) => {
      commands.forEach(send);
      adapter.apply(commands);
    },
    close: (id) => adapter.close(id),
    native: (id) => adapter.native(id),
  };
}

function invalid({ p, q }: Pose, scale: number): string[] {
  const problems: string[] = [];
  if (![...p, ...q, scale].every(Number.isFinite)) return ["a value is not a finite number"];
  if (Math.abs(Math.hypot(...q) - 1) > TOLERANCE)
    problems.push("the rotation is not a unit quaternion");
  if (scale <= 0) problems.push("the scale is not positive");
  return problems;
}

/** 選ばれた掴み方が守れると宣言した要求のうち、守られていないもの。 */
function broken(
  start: { readonly pose: Pose; readonly scale: number },
  now: { readonly pose: Pose; readonly scale: number },
  strategy: GrabStrategy,
  spec: GrabSpec,
): string[] {
  const problems: string[] = [];
  const { pose } = now;
  const fixed =
    strategy.rotate === "locked" || (strategy.rotate === "selectable" && spec.rotate === false);
  if (fixed && turned(start.pose.q, pose.q)) problems.push("rotated although rotation is locked");
  const sized = strategy.scale === "locked" || (strategy.scale === "selectable" && !spec.scale);
  if (sized && Math.abs(now.scale - start.scale) > TOLERANCE) {
    problems.push("scaled although scaling is locked");
  }
  if (spec.constrain && strategy.constrain.includes(spec.constrain.shape)) {
    const { p } = constrainPose(start.pose, pose, spec);
    if (Math.hypot(p[0] - pose.p[0], p[1] - pose.p[1], p[2] - pose.p[2]) > TOLERANCE) {
      problems.push(`left the ${spec.constrain.shape} it is constrained to`);
    }
  }
  return problems;
}

/** qと-qは同じ向き */
const turned = (a: Pose["q"], b: Pose["q"]): boolean =>
  1 - Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]) > TOLERANCE;
