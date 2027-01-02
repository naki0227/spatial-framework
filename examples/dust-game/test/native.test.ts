import { runInNewContext } from "node:vm";
import { build } from "esbuild";
import { beforeAll, expect, test } from "vitest";
import type { App } from "../src/native.ts";

let code = "";
beforeAll(async () => {
  const { outputFiles } = await build({
    entryPoints: [`${import.meta.dirname}/../src/native.ts`],
    bundle: true,
    format: "iife",
    target: "es2022",
    write: false,
  });
  code = outputFiles[0]?.text ?? "";
});
/** ブラウザの物が何もない所で動かす。JavaScriptCoreもQuickJSも、JSの言語の機能しか持たない。 */
function open(): App {
  const world: { app?: App } = {};
  runInNewContext(code, world);
  if (!world.app) throw new Error("口がない");
  return world.app;
}

test("ブラウザの物がなくても、始めて、叩いて、結果まで進む", () => {
  const app = open();
  app.open(5);
  const { names, code } = JSON.parse(app.scene(false)) as { names: string[]; code: string };
  expect(code).not.toContain("shelf");
  expect(JSON.parse(app.scene(true)).code).toContain("shelf");
  const { seat } = JSON.parse(app.room());
  const frame = () => JSON.parse(app.frame(1 / 60, seat.x, seat.z));
  expect(frame()).toMatchObject({ state: "ready", sounds: [], card: { button: "はじめる" } });

  app.begin(1, seat.x, seat.z, 0.5);
  let now = frame();
  expect(now.card).toBeUndefined();
  for (let i = 0; i < 120; i++) now = frame();
  expect(now.poses).toHaveLength(names.length * 6);
  const slot = names.findIndex((_, i) => now.poses[i * 6 + 5] > 0.05);
  const [x, y, z, , , height] = now.poses.slice(slot * 6, slot * 6 + 6);
  app.shoot(0, 2, 2, x, y + height - 2, z - 2);
  now = frame();
  expect(now.sounds).toEqual([{ name: "take", combo: 1 }]);
  expect(now.hud.score).not.toBe("0");
  for (let i = 0; i < 61 * 60 && now.state === "playing"; i++) now = frame();
  expect(now).toMatchObject({ state: "over", best: Number(now.hud.score) });
  expect(now.card.lines[0]).toBe("これまでの最高");

  app.ready("床を写す");
  expect(frame()).toMatchObject({ state: "ready", card: { lines: ["床を写す"] } });
});

test("音の波は、16ビットの整数で渡す", () => {
  const wave = JSON.parse(open().sound("end", 0)) as number[];
  expect(wave.length).toBe(66150);
  expect(wave.every((v) => Number.isInteger(v) && Math.abs(v) <= 32767)).toBe(true);
});
