import { describe, expect, it } from "vitest";
import { chooseGrab, constrainPose, type GrabStrategy, type Pose } from "../src/index.ts";

const os: GrabStrategy = {
  id: "os-managed",
  rotate: "free",
  scale: "locked",
  constrain: [],
  native: ["handoff", "sound"],
};
const app: GrabStrategy = {
  id: "app-computed",
  rotate: "selectable",
  scale: "selectable",
  constrain: ["plane", "axis"],
  native: ["sound"],
};
const onTable = { shape: "plane", direction: [0, 1, 0] } as const;

describe("chooseGrab", () => {
  it("要求がなければOS標準を使う", () => {
    expect(chooseGrab([os, app], {})).toEqual({ use: os, unmet: [], lost: [] });
  });

  it.each([
    ["回転禁止", { rotate: false }],
    ["面の制約", { constrain: onTable }],
    ["拡縮", { scale: true }],
  ])("%sはOS標準でできないので切り替え、失う操作感を報告する", (_, spec) => {
    expect(chooseGrab([os, app], spec)).toEqual({ use: app, unmet: [], lost: ["handoff"] });
  });

  it("切り替え先がなければ動く方式を残し、不足を報告する", () => {
    const choice = chooseGrab([os], { constrain: onTable, rotate: false });
    expect(choice).toEqual({ use: os, unmet: ["rotate", "constrain"], lost: [] });
  });

  it("scaleを省略すると、勝手に拡縮する方式を避ける", () => {
    const zooming: GrabStrategy = { ...os, scale: "free" };
    expect(chooseGrab([zooming, app], {}).use).toBe(app);
  });

  it("掴めない環境ではgrabを不足として返す", () => {
    expect(chooseGrab([], {})).toEqual({ use: null, unmet: ["grab"], lost: [] });
  });
});

describe("constrainPose", () => {
  const start: Pose = { p: [1, 1, 1], q: [0, 0, 0, 1] };
  const turned: Pose = { p: [2, 3, 4], q: [0, 1, 0, 0] };

  it("面: 法線方向だけを捨てる", () => {
    expect(constrainPose(start, turned, { constrain: onTable }).p).toEqual([2, 1, 4]);
  });
  it("軸: 軸方向だけを残す。向きの長さに影響されない", () => {
    const spec = { constrain: { shape: "axis", direction: [0, 0, -5] } } as const;
    expect(constrainPose(start, turned, spec).p).toEqual([1, 1, 4]);
  });
  it("rotate:falseだけが回転を止める", () => {
    expect(constrainPose(start, turned, { rotate: false })).toEqual({ p: [2, 3, 4], q: start.q });
    expect(constrainPose(start, turned, {})).toEqual(turned);
  });
});
