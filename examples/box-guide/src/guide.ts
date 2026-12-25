import type { Pose, Vec3 } from "@spatial-framework/core";
import type { Glance } from "@spatial-framework/glance";

export const SET_GOAL = "set-goal";
const ENTER = 0.05;
const LEAVE = 0.08;

export interface Scene {
  /** 見えていない時はnull */
  readonly box: Pose | null;
  /** 着用者の頭。正面は-Z */
  readonly wearer: Pose | null;
  readonly goal: Vec3 | null;
  /** 直前に目標の上だったか。境目で表示がちらつかないように使う */
  readonly arrived: boolean;
}

export const arrived = ({ box, goal, arrived }: Scene): boolean =>
  !!box && !!goal && Math.hypot(...minus(goal, box.p)) < (arrived ? LEAVE : ENTER);

/** 箱を目標へ運ぶための、次の一手。グラス自身が位置を知らなくても、外からの計測だけで決まる。 */
export function guide(scene: Scene): Glance {
  const { box, wearer, goal } = scene;
  if (!box)
    return { title: "箱が見えません", detail: "カメラから見える所へ", say: "箱が見えません" };
  const actions = [{ id: SET_GOAL, label: "ここを目標にする" }];
  if (!goal) return { title: "目標を決めてください", detail: "箱を置いて決定", actions };
  if (arrived(scene)) return { title: "ここです", say: "ここです", actions };

  const d = minus(goal, box.p);
  const facing = wearer && heading(wearer);
  if (!facing) {
    const title = `目標まで ${cm(Math.hypot(...d))}`;
    return { title, detail: "向きが分かりません", say: "向きが分かりません", actions };
  }
  const [first, second] = [
    { at: d[2] * facing[0] - d[0] * facing[1], plus: "右", minus: "左" },
    { at: d[0] * facing[0] + d[2] * facing[1], plus: "奥", minus: "手前" },
    { at: d[1], plus: "上", minus: "下" },
  ]
    .sort((a, b) => Math.abs(b.at) - Math.abs(a.at))
    .map(({ at, plus, minus }) => ({ way: `${at > 0 ? plus : minus}へ`, size: Math.abs(at) }));
  return {
    title: `${first?.way} ${cm(first?.size ?? 0)}`,
    detail: second && second.size >= ENTER ? `${second.way} ${cm(second.size)}` : "",
    // 距離まで読むと鳴り続けるので、方向が変わった時だけ読む
    say: first?.way ?? "",
    actions,
  };
}

/** 水平に見た正面 (x, z)。真上や真下を向いていて決められない時はnull */
function heading({ q: [x, y, z, w] }: Pose): [number, number] | null {
  const fx = -2 * (x * z + w * y);
  const fz = -(1 - 2 * (x * x + y * y));
  const length = Math.hypot(fx, fz);
  return length < 0.2 ? null : [fx / length, fz / length];
}

const minus = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cm = (m: number): string => `${Math.max(5, Math.round(m * 20) * 5)} cm`;
