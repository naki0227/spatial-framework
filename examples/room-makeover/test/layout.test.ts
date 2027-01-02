import { describe, expect, test } from "vitest";
import {
  add,
  catalog,
  fit,
  footprint,
  INITIAL,
  type Item,
  kinds,
  type Layout,
  place,
  resize,
  restore,
  save,
} from "../src/layout.ts";

const room = { w: 400, d: 300 };
const sofa: Item = {
  id: 0,
  kind: "sofa",
  size: catalog.sofa.size,
  x: 0,
  z: 0,
  turn: 0,
  color: 0,
};

test("家具は部屋の外へ出ず、回すと、回した後の大きさで止まる", () => {
  expect(fit(room, { ...sofa, x: 999, z: -999 })).toMatchObject({ x: 105, z: -105 });
  expect(fit(room, { ...sofa, x: 999, z: 999, turn: 90 })).toMatchObject({ x: 155, z: 55 });
  const { w, d } = footprint({ size: { w: 100, d: 100, h: 1 }, turn: 45 });
  expect([w, d].map(Math.round)).toEqual([141, 141]);
});

test("部屋より大きな家具は、中央に置く", () => {
  const bed = { ...sofa, kind: "bed" as const, size: { w: 120, d: 220, h: 90 }, x: 50, z: 80 };
  expect(fit({ w: 200, d: 200 }, bed)).toMatchObject({ x: 40, z: 0 });
});

test("大きさは範囲に収め、変えられない向きは元のまま", () => {
  expect(fit(room, { ...sofa, size: { w: 9999, d: 1, h: 80.4 } }).size).toEqual({
    w: 300,
    d: 70,
    h: 80,
  });
  const lamp = { ...sofa, kind: "lamp" as const, size: { w: 300, d: 300, h: 120 } };
  expect(fit(room, lamp).size).toEqual({ w: 45, d: 45, h: 120 });
});

test("回す角度は0〜359にそろえる", () => {
  expect(fit(room, { ...sofa, turn: -15 }).turn).toBe(345);
  expect(fit(room, { ...sofa, turn: 360 }).turn).toBe(0);
});

test("部屋を狭くすると、家具も中へ入る", () => {
  const wide: Layout = { room, items: [{ ...sofa, x: 105 }] };
  const narrow = resize(wide, { w: 10, d: 300 });
  expect(narrow.room.w).toBe(200);
  expect(narrow.items[0]?.x).toBe(5);
});

test("足した家具は番号が重ならず、数に上限がある", () => {
  let layout: Layout = INITIAL;
  for (let i = 0; i < 100; i++) layout = add(layout, "chair")?.layout ?? layout;
  expect(layout.items).toHaveLength(40);
  expect(new Set(layout.items.map((i) => i.id)).size).toBe(40);
  expect(add(layout, "chair")).toBeUndefined();
});

describe("保存と読み込み", () => {
  test("初めの配置と、全種類を置いた配置が、そのまま戻る", () => {
    expect(restore(save(INITIAL))).toEqual(INITIAL);
    let layout: Layout = { room, items: [] };
    for (const kind of kinds) layout = add(layout, kind)?.layout ?? layout;
    layout = place(layout, { ...(layout.items[0] as Item), turn: 35, x: 60 });
    expect(restore(save(layout))).toEqual(layout);
  });

  const broken = (change: object) =>
    JSON.stringify({ version: 1, room, items: [{ ...sofa, ...change }] });
  test.each([
    ["空", null],
    ["JSONでない", "{"],
    ["別の版", JSON.stringify({ version: 2, room, items: [] })],
    ["家具がない", JSON.stringify({ version: 1, room })],
    ["広すぎる部屋", JSON.stringify({ version: 1, room: { w: 9999, d: 300 }, items: [] })],
    ["知らない家具", broken({ kind: "toString" })],
    ["部屋の外", broken({ x: 300 })],
    ["数でない位置", broken({ x: "0" })],
    ["範囲の外の大きさ", broken({ size: { w: 5000, d: 90, h: 80 } })],
    ["ない色", broken({ color: 9 })],
    ["番号の重なり", JSON.stringify({ version: 1, room, items: [sofa, sofa] })],
  ])("%sなら使わない", (_, saved) => expect(restore(saved)).toBeUndefined());
});
