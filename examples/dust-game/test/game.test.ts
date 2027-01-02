import { expect, test } from "vitest";
import { Game, type GameEvent, KINDS, type Kind, type Ray, SECONDS, times } from "../src/game.ts";
import { hud, result } from "../src/hud.ts";

const SEAT = { x: 0, z: 1.35 };
const game = (seed = 1) => new Game(seed, SEAT, 0.5);
const aim = (g: Game, slot: number): Ray => {
  const d = g.dust[slot];
  if (!d) throw new Error("ほこりがない");
  const from = [0, 1.6, 2] as const;
  return { from, dir: [d.x - from[0], d.y + KINDS[d.kind].radius - from[1], d.z - from[2]] };
};
const AWAY: Ray = { from: [0, 1, 0], dir: [0, 1, 0] };
/** 条件に合うまで進める。 */
function until(g: Game, done: () => boolean): GameEvent[] {
  const events: GameEvent[] = [];
  for (let i = 0; i < 70 * 60 && !done(); i++) events.push(...g.step(1 / 60));
  if (!done()) throw new Error("起きなかった");
  return events;
}
const alive = (g: Game, kind?: Kind) =>
  g.dust.findIndex((d) => d.state === "alive" && (!kind || d.kind === kind));
/** 一番近い物から、決まった間隔で取る人 */
function playAll(seed: number, every: number): Game {
  const g = game(seed);
  for (let t = 0; !g.over; t++) {
    g.step(1 / 60);
    if (t % Math.round(every * 60) !== 0) continue;
    const [nearest] = [...g.dust.entries()]
      .filter(([, d]) => d.state === "alive")
      .sort(([, a], [, b]) => b.z - a.z);
    if (nearest) g.shoot(aim(g, nearest[0]));
  }
  return g;
}

test("同じ種と同じ操作なら、画面の速さが違っても同じ結果になる", () => {
  const [a, b] = [game(7), game(7)];
  for (let i = 0; i < 600; i++) a.step(1 / 60);
  for (let i = 0; i < 300; i++) b.step(1 / 30);
  expect(a.time).toBeCloseTo(10, 1);
  // 端数の足し算で1コマずれることがあるので、時刻をそろえてから比べる
  while (a.time < b.time) a.step(1 / 60);
  while (b.time < a.time) b.step(1 / 60);
  expect(b.dust).toEqual(a.dust);
  const other = game(8);
  for (let i = 0; i < 600; i++) other.step(1 / 60);
  expect(other.dust).not.toEqual(a.dust);
});

test("叩くと点が入り、少しの間つぶれてから消える", () => {
  const g = game();
  until(g, () => alive(g, "puff") >= 0);
  const slot = alive(g, "puff");
  g.shoot(aim(g, slot));
  expect(g.step(0)).toEqual([{ type: "take", slot, points: 10, combo: 1 }]);
  expect(g.score).toBe(10);
  expect(g.dust[slot]?.state).toBe("taken");
  g.shoot(aim(g, slot));
  expect(g.step(0)).toEqual([{ type: "miss" }]);
  expect(g.score).toBe(10);
  g.step(0.2);
  g.step(0.2);
  expect(g.dust[slot]?.state).toBe("none");
});

test("重なっていたら、手前だけを叩く", () => {
  const g = game();
  until(g, () => g.dust.filter((d) => d.state === "alive").length >= 2);
  const [a, b] = [...g.dust.entries()].filter(([, d]) => d.state === "alive");
  if (!a || !b) throw new Error("2つない");
  Object.assign(a[1], { x: 0, y: 0, z: -1 });
  Object.assign(b[1], { x: 0, y: 0, z: 0 });
  g.shoot({ from: [0, KINDS[b[1].kind].radius, 2], dir: [0, 0, -5] });
  expect([a[1].state, b[1].state]).toEqual(["alive", "taken"]);
});

test("大きいほこりは、3回で取れて、小さい3つに分かれる", () => {
  const g = game();
  until(g, () => alive(g, "big") >= 0);
  const slot = alive(g, "big");
  const before = g.dust[slot]?.z ?? 0;
  const puffs = () => g.dust.filter((d) => d.kind === "puff" && d.state === "alive").length;
  const had = puffs();
  g.shoot(aim(g, slot));
  g.shoot(aim(g, slot));
  expect(g.step(0).map((e) => e.type)).toEqual(["hit", "hit"]);
  expect(g.dust[slot]?.z).toBeLessThan(before);
  g.shoot(aim(g, slot));
  expect(g.step(0)).toMatchObject([{ type: "take", points: 50 }]);
  expect(puffs()).toBe(had + 3);
});

test("続けて取ると点が増え、外すか足元に来ると元に戻る", () => {
  expect([0, 4, 5, 19, 20, 99].map(times)).toEqual([1, 1, 2, 4, 5, 5]);
  const g = game();
  const takeOne = () => {
    until(g, () => alive(g, "puff") >= 0);
    g.shoot(aim(g, alive(g, "puff")));
  };
  for (let i = 0; i < 5; i++) takeOne();
  expect([g.combo, g.score]).toEqual([5, 50]);
  takeOne();
  expect(g.score).toBe(70);
  expect(hud(g).combo).toBe("6れんぞく ×2");
  g.shoot(AWAY);
  expect(g.combo).toBe(0);
  takeOne();
  const before = g.arrived;
  const events = until(g, () => g.arrived > before);
  expect(events.some((e) => e.type === "arrive")).toBe(true);
  expect([g.combo, g.bestCombo]).toEqual([0, 6]);
});

test("60秒で終わり、その後は点が入らない", () => {
  const g = game();
  expect(hud(g)).toMatchObject({ left: 1, seconds: "60", combo: "" });
  const events = until(g, () => g.over);
  expect(g.time).toBeCloseTo(SECONDS, 1);
  expect(events.filter((e) => e.type === "end")).toHaveLength(1);
  expect(hud(g)).toMatchObject({ left: 0, seconds: "0" });
  g.shoot(AWAY);
  expect(g.step(0.25)).toEqual([]);
  g.step(0.25);
  expect(g.dust.every((d) => d.state === "none")).toBe(true);
});

test("画面が長く止まっても、まとめて進まない", () => {
  const g = game();
  g.step(30);
  expect(g.time).toBeLessThanOrEqual(0.25);
  g.step(-5);
  expect(g.time).toBeLessThanOrEqual(0.25);
});

test("ほこりは、置いた場所の向きから出て、動いた人を追いかける", () => {
  for (const player of [SEAT, { x: 3, z: 0 }, { x: 0, z: 0 }]) {
    const g = new Game(3, player, 0.5);
    until(g, () => alive(g) >= 0);
    const d = g.dust[alive(g)];
    if (!d) throw new Error("ほこりがない");
    const [vx, vz] = [d.x - player.x, d.z - player.z];
    const far = Math.hypot(vx, vz);
    expect(far).toBeGreaterThan(2.5);
    const [fx, fz] = player.x || player.z ? [-player.x, -player.z] : [0, -1];
    expect((vx * fx + vz * fz) / far / Math.hypot(fx, fz)).toBeGreaterThan(Math.cos(0.52));
    const moved = { x: d.x + 1, z: d.z };
    for (let i = 0; i < 30; i++) g.step(1 / 60, moved);
    expect(Math.hypot(d.x - moved.x, d.z - moved.z)).toBeLessThan(1);
  }
});

test("上手な人ほど点が高く、上手でも難しくはない", () => {
  const mean = (every: number) => {
    const scores = [1, 2, 3, 4, 5].map((seed) => playAll(seed, every).score);
    return scores.reduce((a, b) => a + b) / scores.length;
  };
  const [slow, normal, quick] = [mean(1.6), mean(0.9), mean(0.5)];
  expect(slow).toBeLessThan(normal);
  expect(normal).toBeLessThan(quick);
});

test("結果の紙に、これまでの最高と比べた言葉が出る", () => {
  const g = playAll(1, 0.6);
  expect(result(g, 0).lines[0]).toBe("これまでの最高");
  expect(result(g, 1e6).lines[0]).toBe("これまでの最高 1000000");
  expect(result(game(), 0).title).toBe("まだまだほこりっぽい");
});
