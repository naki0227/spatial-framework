import { FakeAdapter, profiles } from "@spatial-framework/adapter-fake";
import { type Diagnostic, type Pose, World } from "@spatial-framework/core";
import { describe, expect, it } from "vitest";
import { Room, type RoomState } from "../src/room.ts";

const at = (x: number, y: number, z: number): Pose => ({ p: [x, y, z], q: [0, 0, 0, 1] });

describe.each(Object.values(profiles))("$name", (profile) => {
  async function start() {
    const adapter = new FakeAdapter(profile);
    const diagnostics: Diagnostic[] = [];
    let state: RoomState | undefined;
    const world = new World(adapter, (d) => diagnostics.push(d));
    const space = await world.open("bounded", "immersive");
    new Room(space, (next) => {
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
    return { adapter, drag, cell, errors, space, message: () => state?.message };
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
    expect(message()).toBe("");
  });
});
