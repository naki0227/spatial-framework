import type { Color, Entity, GrabSpec, Pose, Presentation, Vec3 } from "@spatial-framework/core";

export type CarryState = "idle" | "held" | "placed" | "dropped";

const upright = (...p: Vec3): Pose => ({ p, q: [0, 0, 0, 1] });
const HOME = upright(-0.25, 0.9, -0.6);
const GOAL = upright(0.25, 0.803, -0.6);
const COLOR: Record<CarryState, Color> = {
  idle: "#e08a3c",
  held: "#f2c14e",
  placed: "#3fa66b",
  dropped: "#e08a3c",
};

/** 変更課題。掴み方の指定だけが変わり、下のアプリ本体は変わらない。 */
export const rules = {
  free: {},
  upright: { rotate: false },
  table: { rotate: false, constrain: { shape: "plane", direction: [0, 1, 0] } },
  resize: { scale: true },
} satisfies Record<string, GrabSpec>;

/** 箱を掴んで目標へ運ぶ。どの環境でも同じコードが動く。 */
export function boxCarry(
  space: Presentation,
  rule: GrabSpec,
  onState: (state: CarryState) => void,
): Entity {
  space.add({ kind: "box", size: [0.9, 0.04, 0.5], color: "#8d99ae" }, upright(0, 0.78, -0.6));
  space.add({ kind: "box", size: [0.26, 0.006, 0.26], color: "#2b6777" }, GOAL);
  const box = space.add({ kind: "box", size: [0.2, 0.2, 0.2], color: COLOR.idle }, HOME);

  const become = (state: CarryState): void => {
    if (box.alive) box.setColor(COLOR[state]);
    onState(state);
  };
  let before = box.pose;
  let scaleBefore = box.scale;
  box.grabbable(rule, {
    onStart: () => {
      before = box.pose;
      scaleBefore = box.scale;
      become("held");
    },
    onEnd: (_, reason) => {
      if (reason === "cancelled" || reason === "lost") {
        if (box.alive) box.place(before, scaleBefore);
        become("idle");
      } else {
        become(onGoal(box.pose.p) ? "placed" : "dropped");
      }
    },
  });
  onState("idle");
  return box;
}

const onGoal = ([x, y, z]: Vec3): boolean =>
  Math.abs(x - GOAL.p[0]) < 0.1 && Math.abs(z - GOAL.p[2]) < 0.1 && Math.abs(y - HOME.p[1]) < 0.1;
