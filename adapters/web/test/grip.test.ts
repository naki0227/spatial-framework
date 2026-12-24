import { Matrix4, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import shared from "../../../spec/cases/stretch.json" with { type: "json" };
import { Grip, Stretch, stretch, toMatrix } from "../src/grip.ts";

const quarter = Math.SQRT1_2;

describe("Grip", () => {
  it("手首を回すと、物体は手を中心に回る", () => {
    const grip = new Grip(new Matrix4(), { p: [0, 0, -1], q: [0, 0, 0, 1] }, {});
    const pose = grip.follow(toMatrix({ p: [0, 0, 0], q: [0, quarter, 0, quarter] }));
    expect(pose.p[0]).toBeCloseTo(-1);
    expect(pose.p[2]).toBeCloseTo(0);
    expect(Math.abs(pose.q[1])).toBeCloseTo(quarter);
  });

  it("掴んだ瞬間に物体は動かない", () => {
    const hand = toMatrix({ p: [0.3, 1, 0.2], q: [quarter, 0, 0, quarter] });
    const object = { p: [0.1, 1.2, -0.4], q: [0, 0, 0, 1] } as const;
    const pose = new Grip(hand, object, {}).follow(hand);
    for (const i of [0, 1, 2] as const) expect(pose.p[i]).toBeCloseTo(object.p[i]);
    expect(Math.abs(pose.q[3])).toBeCloseTo(1);
  });
});

describe("Stretch", () => {
  it.each(shared.cases)("$name", ({ from, to, scale, expected }) => {
    expect(Math.abs(stretch(from, to, scale) - expected)).toBeLessThan(shared.tolerance);
  });

  const o = new Vector3();
  const x = (n: number) => new Vector3(n, 0, 0);
  it("両手の間隔に比例し、極端な値にはならない", () => {
    expect(new Stretch(o, x(0.2), 1.5).at(o, x(0.4))).toBeCloseTo(3);
    expect(new Stretch(o, x(0), 1).at(o, x(5))).toBe(10);
  });
});
