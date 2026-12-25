import { FakeAdapter, type FakeProfile, profiles } from "@spatial-framework/adapter-fake";
import { type Diagnostic, type GrabSpec, type Pose, World } from "@spatial-framework/core";
import { describe, expect, it } from "vitest";
import { checked } from "../src/index.ts";

type Q = Pose["q"];
const at = (x: number, y: number, z: number, q: Q = [0, 0, 0, 1]): Pose => ({ p: [x, y, z], q });
const turnedY: Q = [0, Math.SQRT1_2, 0, Math.SQRT1_2];
const cube = { kind: "box", size: [0.2, 0.2, 0.2], color: "#cc9966" } as const;
const desk: GrabSpec = { constrain: { shape: "plane", direction: [0, 1, 0] } };

async function setup(spec: GrabSpec | null = {}, profile: FakeProfile = profiles.webLike) {
  const adapter = new FakeAdapter(profile);
  const found: Diagnostic[] = [];
  // 要求のために手放した操作感のお知らせ（info）は、違反ではない
  const world = new World(checked(adapter), (d) => {
    if (d.severity === "error") found.push(d);
  });
  const room = await world.open("immersive");
  const box = room.add(cube, at(0, 1, 0));
  if (spec) box.grabbable(spec);
  const { id } = box;
  const update = (pose: Pose, scale = 1) => adapter.emit({ type: "grab.updated", id, pose, scale });
  return { adapter, box, room, update, problems: () => found.map((d) => `${d.code} ${d.message}`) };
}

describe("契約どおりのアダプター", () => {
  it.each(Object.values(profiles))(
    "$name は違反なしで動き、イベントもそのまま届く",
    async (profile) => {
      const { adapter, box, problems } = await setup(desk, profile);
      adapter.grab(box.id);
      adapter.move(box.id, at(1, 5, 1));
      expect(box.pose.p).toEqual([1, 1, 1]);
      adapter.end(box.id, "released");
      expect(box.held).toBe(false);
      // 離した後に置き直したら、次の掴みはそこが基準になる
      box.place(at(0, 2, 0));
      adapter.grab(box.id);
      adapter.move(box.id, at(1, 9, 1));
      expect(box.pose.p).toEqual([1, 2, 1]);
      expect(problems()).toEqual([]);
    },
  );

  it("-qは同じ向きとして扱う", async () => {
    const { adapter, box, update, problems } = await setup({ rotate: false });
    adapter.grab(box.id);
    update(at(0, 1, 0, [0, 0, 0, -1]));
    expect(problems()).toEqual([]);
  });
});

describe("契約と違う動き", () => {
  it.each<[string, GrabSpec, Pose, number, string]>([
    ["面から離れる", desk, at(0, 1.1, 0), 1, "left the plane it is constrained to"],
    [
      "禁じた回転",
      { rotate: false },
      at(0, 1, 0, turnedY),
      1,
      "rotated although rotation is locked",
    ],
    ["頼んでいない拡縮", {}, at(0, 1, 0), 2, "scaled although scaling is locked"],
    ["数でない値", {}, at(Number.NaN, 1, 0), 1, "a value is not a finite number"],
    [
      "長さが1でない四元数",
      {},
      at(0, 1, 0, [0, 0, 0, 2]),
      1,
      "the rotation is not a unit quaternion",
    ],
    ["0の大きさ", { scale: true }, at(0, 1, 0), 0, "the scale is not positive"],
  ])("%s", async (_, spec, pose, scale, message) => {
    const { adapter, box, update, problems } = await setup(spec);
    adapter.grab(box.id);
    update(pose, scale);
    expect(problems()).toEqual([`ADAPTER_CONTRACT grab.updated: ${message}`]);
  });

  it("掴めるようにしていない物を掴ませる", async () => {
    const { adapter, box, problems } = await setup(null);
    adapter.emit({ type: "grab.began", id: box.id });
    expect(problems()).toEqual([
      "ADAPTER_CONTRACT grab.began: began although the entity is not grabbable",
    ]);
  });

  it("見えていない間に掴ませる", async () => {
    const { adapter, box, room, problems } = await setup();
    adapter.emit({ type: "presentation", id: room.id, state: "hidden" });
    adapter.grab(box.id);
    expect(problems()).toEqual([
      "ADAPTER_CONTRACT grab.began: began while the presentation is hidden",
    ]);
  });
});
