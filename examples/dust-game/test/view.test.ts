import { expect, test } from "vitest";
import { Game, KINDS } from "../src/game.ts";
import { sound } from "../src/sound.ts";
import { View } from "../src/view.ts";

test("物の名前は重ならず、始める前は床の上に並ぶ", () => {
  const { poses } = new View();
  expect(new Set(poses.map((p) => p.name)).size).toBe(poses.length);
  expect(poses.filter((p) => p.width > 0.01)).toHaveLength(6);
  expect(poses.every((p) => p.y === 0 && p.width > 0 && p.height > 0)).toBe(true);
});

test("規則の位置を写し、遊ぶ人の方を向く。取った物はつぶれて見えなくなる", () => {
  const seat = { x: 0, z: 1.35 };
  const [game, view] = [new Game(1, seat, 0.5), new View()];
  const run = (n: number) => {
    for (let i = 0; i < n; i++) {
      game.step(1 / 60);
      view.update(game, 1 / 60);
    }
  };
  run(90);
  const slot = game.dust.findIndex((d) => d.state === "alive");
  const [dust, pose] = [game.dust[slot], view.poses[slot]];
  if (!dust || !pose) throw new Error("ほこりがない");
  expect(pose.name.startsWith(dust.kind)).toBe(true);
  expect([pose.x, pose.z]).toEqual([dust.x, dust.z]);
  expect(Math.abs(pose.width / KINDS[dust.kind].radius - 1)).toBeLessThan(0.1);
  const far = Math.hypot(seat.x - dust.x, seat.z - dust.z);
  expect(Math.sin(pose.turn)).toBeCloseTo((seat.x - dust.x) / far);
  expect(Math.cos(pose.turn)).toBeCloseTo((seat.z - dust.z) / far);

  const from: [number, number, number] = [0, 2, 2];
  const at = [dust.x - 0, dust.y + KINDS[dust.kind].radius - 2, dust.z - 2] as const;
  game.shoot({ from, dir: at });
  view.burst(slot, 5);
  run(9);
  const fluff = () => view.poses.filter((p) => p.kind === "fluff" && p.width > 0.001).length;
  expect(pose.width).toBeGreaterThan(pose.height * 2);
  expect(fluff()).toBe(5);
  run(40);
  expect(fluff()).toBe(0);
  expect(pose.height).toBeLessThan(0.001);
});

test("どの音も、割れず、鳴り終わりが途切れない", () => {
  for (const name of ["hit", "take", "miss", "arrive", "end"] as const) {
    const wave = sound(name, 3);
    expect(Math.max(...wave.map(Math.abs))).toBeCloseTo(0.5, 1);
    expect(Math.abs(wave.at(-1) ?? 1)).toBeLessThan(0.01);
  }
});
