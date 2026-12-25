// 並べ方の規則。描画には触れない。1マスは5 cm
const CELL = 0.05;
const COLS = 20;
const ROWS = 12;
export const FLOOR = 0.8;
export const ROOM = [COLS * CELL, ROWS * CELL] as const;
const LEFT = -0.5;
const BACK = -0.9;

export const catalog = {
  sofa: { cols: 6, rows: 3, height: 0.1, color: "#c8553d" },
  table: { cols: 4, rows: 4, height: 0.08, color: "#b08968" },
  shelf: { cols: 5, rows: 2, height: 0.24, color: "#588b8b" },
  lamp: { cols: 2, rows: 2, height: 0.2, color: "#f2c14e" },
};

export interface Item {
  readonly id: number;
  readonly kind: keyof typeof catalog;
  readonly col: number;
  readonly row: number;
}

export const INITIAL: readonly Item[] = [
  { id: 0, kind: "sofa", col: 1, row: 8 },
  { id: 1, kind: "table", col: 9, row: 4 },
  { id: 2, kind: "shelf", col: 1, row: 0 },
  { id: 3, kind: "lamp", col: 17, row: 0 },
];

type Three = readonly [number, number, number];

export function sizeOf({ kind }: Item): Three {
  const { cols, rows, height } = catalog[kind];
  return [cols * CELL, height, rows * CELL];
}

export function positionOf({ kind, col, row }: Item): Three {
  const { cols, rows, height } = catalog[kind];
  return [LEFT + (col + cols / 2) * CELL, FLOOR + height / 2, BACK + (row + rows / 2) * CELL];
}

export function snap(item: Item, x: number, z: number): Item {
  const { cols, rows } = catalog[item.kind];
  const nearest = (at: number, size: number, limit: number) =>
    Math.min(Math.max(Math.round(at / CELL - size / 2), 0), limit - size);
  return { ...item, col: nearest(x - LEFT, cols, COLS), row: nearest(z - BACK, rows, ROWS) };
}

const overlap = (a: Item, b: Item) =>
  a.col < b.col + catalog[b.kind].cols &&
  b.col < a.col + catalog[a.kind].cols &&
  a.row < b.row + catalog[b.kind].rows &&
  b.row < a.row + catalog[a.kind].rows;

export const fits = (items: readonly Item[], item: Item) =>
  !items.some((other) => other.id !== item.id && overlap(other, item));
