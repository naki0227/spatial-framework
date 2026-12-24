import { FakeAdapter, profiles } from "@spatial-framework/adapter-fake";
import { type GrabSpec, type Pose, World } from "@spatial-framework/core";
import { describe, expect, it } from "vitest";
import { boxCarry, rules } from "../src/box-carry.ts";

const at = (x: number, y: number, z: number): Pose => ({ p: [x, y, z], q: [0, 0, 0, 1] });

describe.each(Object.values(profiles))("$name", (profile) => {
  async function start(rule: GrabSpec = rules.free) {
    const adapter = new FakeAdapter(profile);
    const states: string[] = [];
    const space = await new World(adapter, () => {}).open("bounded", "immersive");
    const box = boxCarry(space, rule, (s) => states.push(s));
    return { adapter, space, box, states };
  }

  it("目標で離すとplaced、外で離すとdropped", async () => {
    const { adapter, box, states } = await start();
    for (const x of [0.24, 0.6]) {
      adapter.grab(box.id);
      adapter.move(box.id, at(x, 0.9, -0.6));
      adapter.end(box.id, "released");
    }
    expect(states).toEqual(["idle", "held", "placed", "held", "dropped"]);
  });

  it("机の面だけの規則では、持ち上げても机の上を動く", async () => {
    const { adapter, box, states } = await start(rules.table);
    adapter.grab(box.id);
    adapter.move(box.id, at(0.24, 2, -0.6));
    adapter.end(box.id, "released");
    expect(box.pose.p[1]).toBeCloseTo(0.9);
    expect(states.at(-1)).toBe("placed");
  });

  it("運んでいる途中で画面が閉じても例外にならず、idleへ戻る", async () => {
    const { adapter, space, box, states } = await start();
    adapter.grab(box.id);
    await space.close();
    expect(states.at(-1)).toBe("idle");
  });

  it.runIf(profile.knowsEndReason)("中断されると元の場所へ戻る", async () => {
    const { adapter, box, states } = await start();
    adapter.grab(box.id);
    adapter.move(box.id, at(0.24, 0.9, -0.6));
    adapter.end(box.id, "lost");
    expect(box.pose.p[0]).toBe(-0.25);
    expect(states.at(-1)).toBe("idle");
  });
});
