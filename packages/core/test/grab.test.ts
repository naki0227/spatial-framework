import { describe, expect, it } from "vitest";
import shared from "../../../spec/cases/constrain-pose.json" with { type: "json" };
import {
  chooseGrab,
  constrainPose,
  type GrabSpec,
  type GrabStrategy,
  type Pose,
} from "../src/index.ts";

interface Case {
  readonly name: string;
  readonly start: Pose;
  readonly proposed: Pose;
  readonly spec: GrabSpec;
  readonly expected: Pose;
}
const cases = shared.cases as unknown as readonly Case[];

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
  // Kotlinのアダプターも同じ事例で検査する
  it.each(cases)("$name", ({ start, proposed, spec, expected }) => {
    const pose = constrainPose(start, proposed, spec);
    for (const [i, n] of expected.p.entries()) {
      expect(Math.abs((pose.p[i] ?? Number.NaN) - n)).toBeLessThan(shared.tolerance);
    }
    expect(pose.q).toEqual(expected.q);
  });
});
