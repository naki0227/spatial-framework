import { FakeAdapter, type FakeProfile, profiles } from "@spatial-framework/adapter-fake";
import { describe, expect, it, vi } from "vitest";
import { type Diagnostic, type Pose, UnsupportedError, World } from "../src/index.ts";

const at = (x: number, y: number, z: number): Pose => ({ p: [x, y, z], q: [0, 0, 0, 1] });
const cube = { kind: "box", size: [0.2, 0.2, 0.2], color: "#cc9966" } as const;

async function setup(profile: FakeProfile = profiles.webLike) {
  const adapter = new FakeAdapter(profile);
  const diagnostics: Diagnostic[] = [];
  const world = new World(adapter, (d) => diagnostics.push(d));
  const room = await world.open("immersive");
  const box = room.add(cube, at(0, 1, 0));
  const codes = () => diagnostics.map((d) => d.code);
  return { adapter, world, room, box, codes };
}

describe("掴む", () => {
  it("開始・移動・終了が1回ずつ順に届き、最終位置を持つ", async () => {
    const { adapter, box, codes } = await setup();
    const log: unknown[] = [];
    box.grabbable(
      {},
      {
        onStart: (e) => log.push(["start", e.pose.p]),
        onMove: (e) => log.push(["move", e.pose.p]),
        onEnd: (e, reason) => log.push(["end", e.pose.p, reason, e.held]),
      },
    );
    adapter.grab(box.id);
    adapter.move(box.id, at(1, 1, 0));
    adapter.end(box.id, "released");
    expect(log).toEqual([
      ["start", [0, 1, 0]],
      ["move", [1, 1, 0]],
      ["end", [1, 1, 0], "released", false],
    ]);
    expect(codes()).toEqual([]);
  });

  it("掴んでいる間の書込みは反映せず、診断を出す。離した後は反映する", async () => {
    const { adapter, box, codes } = await setup();
    box.grabbable();
    adapter.grab(box.id);
    expect(box.place(at(9, 9, 9))).toBe(false);
    expect(adapter.bodies.get(box.id)?.pose).toEqual(at(0, 1, 0));
    expect(codes()).toEqual(["PLACE_WHILE_HELD"]);
    adapter.end(box.id, "released");
    expect(box.place(at(2, 2, 2))).toBe(true);
    expect(adapter.bodies.get(box.id)?.pose).toEqual(at(2, 2, 2));
  });

  it("onEndの中で位置を直せる", async () => {
    const { adapter, box, codes } = await setup();
    box.grabbable({}, { onEnd: (e) => e.place(at(0, 1, 0)) });
    adapter.grab(box.id);
    adapter.move(box.id, at(5, 5, 5));
    adapter.end(box.id, "released");
    expect(box.pose).toEqual(at(0, 1, 0));
    expect(codes()).toEqual([]);
  });

  it.each(["destroy", "close"] as const)("途中で%sされても終了を1回だけ届ける", async (how) => {
    const { adapter, room, box, codes } = await setup();
    const onEnd = vi.fn();
    box.grabbable({}, { onEnd });
    adapter.grab(box.id);
    if (how === "destroy") box.destroy();
    else await room.close();
    // 入れ違いに届いた終了は無視する
    adapter.emit({
      type: "grab.finished",
      id: box.id,
      pose: at(0, 0, 0),
      scale: 1,
      reason: "released",
    });
    expect(onEnd.mock.calls.map(([, reason]) => reason)).toEqual(["cancelled"]);
    expect(codes()).toEqual([]);
    expect(box.place(at(0, 0, 0))).toBe(false);
    expect(codes()).toEqual(["ENTITY_GONE"]);
  });

  it("アダプターの順序違反をアプリへ流さず、診断にする", async () => {
    const { adapter, box, codes } = await setup();
    const onStart = vi.fn();
    const onMove = vi.fn();
    box.grabbable({}, { onStart, onMove });
    adapter.emit({ type: "grab.updated", id: box.id, pose: at(1, 1, 1), scale: 1 });
    adapter.emit({ type: "grab.began", id: box.id }, { type: "grab.began", id: box.id });
    adapter.emit({ type: "grab.began", id: "e999" });
    expect(onMove).not.toHaveBeenCalled();
    expect(onStart).toHaveBeenCalledOnce();
    expect(codes()).toEqual(["ADAPTER_PROTOCOL", "ADAPTER_PROTOCOL", "ADAPTER_PROTOCOL"]);
  });

  it("向きのない制約は受け付けない", async () => {
    const { box } = await setup();
    const spec = { constrain: { shape: "axis", direction: [0, 0, 0] } } as const;
    expect(() => box.grabbable(spec)).toThrow(RangeError);
  });
});

describe("アプリ側の誤り", () => {
  it("onEndが例外を投げても診断にし、画面を最後まで閉じる", async () => {
    const { adapter, room, box, codes } = await setup();
    const other = room.add(cube, at(1, 1, 0));
    const onState = vi.fn();
    room.onState = onState;
    box.grabbable(
      {},
      {
        onEnd: () => {
          throw new Error("app bug");
        },
      },
    );
    adapter.grab(box.id);
    await room.close();
    expect(codes()).toEqual(["HANDLER_FAILED"]);
    expect(other.alive).toBe(false);
    expect(onState).toHaveBeenCalledWith("closed");
  });

  it("掴まれている間は、掴み方を変えられない", async () => {
    const { adapter, box, codes } = await setup();
    const [before, after] = [vi.fn(), vi.fn()];
    box.grabbable({}, { onEnd: before });
    adapter.grab(box.id);
    expect(box.grabbable({ rotate: false }, { onEnd: after }).use).toBeNull();
    adapter.end(box.id, "released");
    expect(before).toHaveBeenCalledOnce();
    expect(after).not.toHaveBeenCalled();
    expect(codes()).toEqual(["GRABBABLE_WHILE_HELD"]);
  });

  it("環境で解釈が割れる色は受け付けず、モデルの色替えは知らせる", async () => {
    const { room, box, codes } = await setup();
    expect(() => box.setColor("#fff")).toThrow(RangeError);
    expect(() => room.add({ ...cube, color: "#zzzzzz" }, at(0, 0, 0))).toThrow(RangeError);
    room.add({ kind: "glb", uri: "a.glb" }, at(0, 0, 0)).setColor("#ffffff");
    expect(codes()).toEqual(["COLOR_NOT_BOX"]);
  });
});

describe("環境の差", () => {
  const flat = { constrain: { shape: "plane", direction: [0, 1, 0] } } as const;

  it.each(Object.values(profiles))("$name: 同じコードで机の面だけを動く", async (profile) => {
    const { adapter, box, codes } = await setup(profile);
    expect(box.grabbable(flat).unmet).toEqual([]);
    adapter.grab(box.id);
    adapter.move(box.id, at(1, 5, 1));
    expect(box.pose.p).toEqual([1, 1, 1]);
    expect(codes()).not.toContain("GRAB_UNMET");
  });

  it("失ったOS固有の操作感と、満たせない要求を知らせる", async () => {
    const vision = await setup(profiles.visionLike);
    vision.box.grabbable(flat);
    expect(vision.codes()).toEqual(["GRAB_NATIVE_LOST"]);
    const sceneCore = await setup(profiles.sceneCoreLike);
    expect(sceneCore.box.grabbable({ rotate: true }).unmet).toEqual(["rotate"]);
    expect(sceneCore.codes()).toEqual(["GRAB_UNMET"]);
  });
});

describe("open", () => {
  it("使えない場面を飛ばして次を試す", async () => {
    const world = new World(new FakeAdapter(profiles.sceneCoreLike), () => {});
    expect((await world.open("bounded", "immersive")).kind).toBe("immersive");
  });

  it("どれも開けなければ、場面ごとの理由つきで失敗する", async () => {
    const adapter = new FakeAdapter(profiles.webLike);
    adapter.capabilities.set("bounded", { status: "unavailable", reason: "no-window" });
    adapter.open = () => Promise.reject(new Error("denied"));
    const failure = await new World(adapter, () => {}).open("bounded", "immersive").then(
      () => undefined,
      (e) => e,
    );
    expect(failure).toBeInstanceOf(UnsupportedError);
    expect(failure.states).toEqual({
      bounded: { status: "unavailable", reason: "no-window" },
      immersive: { status: "unavailable", reason: "denied" },
    });
  });
});
