import type { Freedom, GrabConstraint, GrabSpec, GrabStrategy, Pose, Vec3 } from "./contract.ts";

export type GrabFeature = "grab" | "rotate" | "scale" | "constrain";

export interface GrabChoice {
  readonly use: GrabStrategy | null;
  /** 満たせなかった要求 */
  readonly unmet: readonly GrabFeature[];
  /** 要求を満たすために手放したOS固有の操作感 */
  readonly lost: readonly string[];
}

const honours = (freedom: Freedom, want: boolean): boolean =>
  freedom === "selectable" || freedom === (want ? "free" : "locked");

function unmetBy(strategy: GrabStrategy, spec: GrabSpec): GrabFeature[] {
  const unmet: GrabFeature[] = [];
  if (spec.rotate !== undefined && !honours(strategy.rotate, spec.rotate)) unmet.push("rotate");
  if (!honours(strategy.scale, spec.scale ?? false)) unmet.push("scale");
  if (spec.constrain && !strategy.constrain.includes(spec.constrain.shape)) unmet.push("constrain");
  return unmet;
}

/**
 * アプリの要求を満たす掴み方のうち、OSの操作感に最も近いものを選ぶ。
 * 全部は満たせないときは不足が最も少ないものを選び、不足を必ず返す。
 */
export function chooseGrab(strategies: readonly GrabStrategy[], spec: GrabSpec): GrabChoice {
  let best: { use: GrabStrategy; unmet: GrabFeature[] } | undefined;
  for (const use of strategies) {
    const unmet = unmetBy(use, spec);
    if (!best || unmet.length < best.unmet.length) best = { use, unmet };
  }
  if (!best) return { use: null, unmet: ["grab"], lost: [] };
  const { use, unmet } = best;
  const lost = (strategies[0]?.native ?? []).filter((feature) => !use.native.includes(feature));
  return { use, unmet, lost };
}

/** 掴み始めの姿勢を基準に、提案された姿勢を要求どおりに制限する。 */
export function constrainPose(start: Pose, proposed: Pose, spec: GrabSpec): Pose {
  const q = spec.rotate === false ? start.q : proposed.q;
  return { p: spec.constrain ? project(start.p, proposed.p, spec.constrain) : proposed.p, q };
}

function project(from: Vec3, to: Vec3, { shape, direction }: GrabConstraint): Vec3 {
  const length = Math.sqrt(direction[0] ** 2 + direction[1] ** 2 + direction[2] ** 2);
  const n: Vec3 = [direction[0] / length, direction[1] / length, direction[2] / length];
  const move: Vec3 = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  const along = move[0] * n[0] + move[1] * n[1] + move[2] * n[2];
  const kept = (i: 0 | 1 | 2) =>
    from[i] + (shape === "axis" ? along * n[i] : move[i] - along * n[i]);
  return [kept(0), kept(1), kept(2)];
}
