import { FakeAdapter, profiles } from "@spatial-framework/adapter-fake";
import { type Diagnostic, type Pose, World } from "@spatial-framework/core";
import { describe, expect, it } from "vitest";
import { Room, type RoomState } from "../src/room.ts";

const at = (x: number, y: number, z: number): Pose => ({ p: [x, y, z], q: [0, 0, 0, 1] });

describe.each(Object.values(profiles))("$name", (profile) => {
  async function start(saved: string | null = null) {
    const adapter = new FakeAdapter(profile);
    const diagnostics: Diagnostic[] = [];
    let state: RoomState | undefined;
    const world = new World(adapter, (d) => diagnostics.push(d));
    const space = await world.open("bounded", "immersive");
    const room = new Room(space, saved, (next) => {
      state = next;
    });
    const errors = () => diagnostics.filter((d) => d.severity === "error");
    /** 床が最初の物体なので、家具nのIDは e(n+2) */
    const drag = (item: number, x: number, z: number, reason: "released" | "lost" = "released") => {
      const id = `e${item + 2}`;
      adapter.grab(id);
      adapter.move(id, at(x, 0.9, z));
      adapter.end(id, reason);
    };
    const cell = (item: number) => {
      const found = state?.items.find(({ id }) => id === item);
      return found && [found.col, found.row];
    };
    return {
      room,
      adapter,
      drag,
      cell,
      errors,
      space,
      message: () => state?.message,
      state: () => state,
    };
  }

  it("離すと、近いマスに揃う", async () => {
    const { drag, cell, errors } = await start();
    drag(3, 0.012, -0.34);
    expect(cell(3)).toEqual([9, 10]);
    expect(errors()).toEqual([]);
  });

  it("部屋の外で離すと、端に収まる", async () => {
    const { drag, cell } = await start();
    drag(3, 5, 5);
    expect(cell(3)).toEqual([18, 10]);
  });

  it("他の家具と重なる所には置けない", async () => {
    const { drag, cell, message } = await start();
    drag(3, 0.05, -0.6);
    expect(cell(3)).toEqual([17, 0]);
    expect(message()).toBe("そこには置けません");
  });

  it("動かした順に戻し、やり直せる。戻した後に動かすと、やり直しは消える", async () => {
    const { room, drag, cell, state } = await start();
    drag(3, 0.012, -0.34);
    drag(2, 0.3, -0.35);
    const shelf = cell(2);
    room.undo();
    expect([cell(2), cell(3)]).toEqual([
      [1, 0],
      [9, 10],
    ]);
    room.undo();
    room.undo();
    expect(cell(3)).toEqual([17, 0]);
    expect(state()).toMatchObject({ canUndo: false, canRedo: true });
    room.redo();
    room.redo();
    expect(cell(2)).toEqual(shelf);
    room.undo();
    drag(3, 0.2, -0.34);
    expect(state()).toMatchObject({ canUndo: true, canRedo: false });
  });

  it("動かなかった時と、掴んでいる間は、履歴が変わらない", async () => {
    const { room, adapter, drag, cell, state } = await start();
    drag(3, 0.05, -0.6);
    expect(state()?.canUndo).toBe(false);
    drag(3, 0.012, -0.34);
    adapter.grab("e2");
    room.undo();
    expect(cell(3)).toEqual([9, 10]);
  });

  it("足した家具は空いた所に置かれ、片づけると消える。どちらも元に戻せる", async () => {
    const { room, adapter, cell, state, errors } = await start();
    const count = adapter.bodies.size;
    room.add("lamp");
    expect(cell(4)).toEqual([6, 0]);
    expect(state()?.selected?.id).toBe(4);
    room.remove();
    expect(adapter.bodies.size).toBe(count);
    expect(state()?.selected).toBeUndefined();
    room.undo();
    expect(adapter.bodies.size).toBe(count + 1);
    room.undo();
    expect(adapter.bodies.size).toBe(count);
    expect(errors()).toEqual([]);
  });

  it("置く場所がなくなると、足せずに知らせる", async () => {
    const { room, state } = await start();
    for (let i = 0; i < 100; i++) room.add("sofa");
    expect(state()?.message).toBe("置く場所がありません");
    const { length } = state()?.items ?? [];
    room.add("sofa");
    expect(state()?.items.length).toBe(length);
  });

  it("回すと縦横が入れ替わり、壁からはみ出さず、何度回してもずれていかない", async () => {
    const { room, adapter, drag, cell, errors } = await start();
    drag(2, 0.3, -0.35);
    const { 0: col } = cell(2) ?? [];
    room.turn();
    expect(cell(2)).toEqual([col, 7]);
    expect(adapter.bodies.get("e4")?.pose.q[1]).toBeCloseTo(Math.SQRT1_2);
    for (let i = 0; i < 9; i++) room.turn();
    expect(cell(2)).toEqual([col, 7]);
    expect(errors()).toEqual([]);
  });

  it("隣の家具に当たる所では回せない", async () => {
    const { room, drag, cell, message, state } = await start();
    drag(3, -0.4, -0.75);
    drag(2, -0.325, -0.85);
    expect(cell(2)).toEqual([1, 0]);
    room.turn();
    expect(message()).toBe("ここでは回せません");
    expect(state()?.selected?.turned).toBe(false);
  });

  it("保存した配置で始められ、足した家具のIDは重ならない", async () => {
    const first = await start();
    first.drag(3, 0.012, -0.34);
    first.room.add("lamp");
    first.room.turn();
    const { state, room } = await start(first.state()?.saved);
    expect(state()?.items).toEqual(first.state()?.items);
    expect(state()?.canUndo).toBe(false);
    room.add("lamp");
    expect(state()?.items.map(({ id }) => id)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it("全部片づけた部屋も保存できる", async () => {
    const { state } = await start('{"version":1,"items":[]}');
    expect(state()?.items).toEqual([]);
  });

  const lamp = { id: 0, kind: "lamp", col: 0, row: 0, turned: false };
  it.each([
    ["JSONでない", "{"],
    ["版が違う", JSON.stringify({ version: 2, items: [] })],
    ["一覧がない", JSON.stringify({ version: 1 })],
    ["知らない家具", JSON.stringify({ version: 1, items: [{ ...lamp, kind: "toString" }] })],
    ["部屋の外", JSON.stringify({ version: 1, items: [{ ...lamp, col: 19 }] })],
    ["数でない", JSON.stringify({ version: 1, items: [{ ...lamp, row: "0" }] })],
    ["重なっている", JSON.stringify({ version: 1, items: [lamp, { ...lamp, id: 1, col: 1 }] })],
    ["IDが同じ", JSON.stringify({ version: 1, items: [lamp, { ...lamp, col: 5 }] })],
  ])("保存した内容が壊れていれば使わない: %s", async (_, saved) => {
    const { state } = await start(saved);
    expect(state()?.items.length).toBe(4);
  });

  it("掴んだまま閉じても例外にならない", async () => {
    const { adapter, errors, space } = await start();
    adapter.grab("e5");
    await space.close();
    expect(errors()).toEqual([]);
  });

  it.runIf(profile.knowsEndReason)("中断されると元の場所へ戻る", async () => {
    const { drag, cell, message } = await start();
    drag(3, 0.012, -0.34, "lost");
    expect(cell(3)).toEqual([17, 0]);
    expect(message()).toBe("選択中: ランプ");
  });
});
