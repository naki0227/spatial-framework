// 並べ方の規則。描画には触れない。1マスは5 cm
const CELL = 0.05;
const COLS = 20;
const ROWS = 12;
export const FLOOR = 0.8;
export const ROOM = [COLS * CELL, ROWS * CELL] as const;
const LEFT = -0.5;
const BACK = -0.9;

export const catalog = {
  sofa: { label: "ソファ", cols: 6, rows: 3, height: 0.1, color: "#c8553d" },
  table: { label: "テーブル", cols: 4, rows: 4, height: 0.08, color: "#b08968" },
  shelf: { label: "棚", cols: 5, rows: 2, height: 0.24, color: "#588b8b" },
  lamp: { label: "ランプ", cols: 2, rows: 2, height: 0.2, color: "#f2c14e" },
};

export interface Item {
  readonly id: number;
  readonly kind: keyof typeof catalog;
  readonly col: number;
  readonly row: number;
  readonly turned: boolean;
}

export const INITIAL: readonly Item[] = [
  { id: 0, kind: "sofa", col: 1, row: 8, turned: false },
  { id: 1, kind: "table", col: 9, row: 4, turned: false },
  { id: 2, kind: "shelf", col: 1, row: 0, turned: false },
  { id: 3, kind: "lamp", col: 17, row: 0, turned: false },
];

type Three = readonly [number, number, number];

export function sizeOf({ kind }: Item): Three {
  const { cols, rows, height } = catalog[kind];
  return [cols * CELL, height, rows * CELL];
}

function footprint({ kind, turned }: Item) {
  const { cols, rows } = catalog[kind];
  return turned ? { cols: rows, rows: cols } : { cols, rows };
}

export function positionOf(item: Item): Three {
  const { cols, rows } = footprint(item);
  const x = LEFT + (item.col + cols / 2) * CELL;
  return [x, FLOOR + catalog[item.kind].height / 2, BACK + (item.row + rows / 2) * CELL];
}

/** はみ出した分だけ、部屋の中へ戻す。 */
function inside(item: Item): Item {
  const { cols, rows } = footprint(item);
  const clamp = (at: number, limit: number) => Math.min(Math.max(at, 0), limit);
  return { ...item, col: clamp(item.col, COLS - cols), row: clamp(item.row, ROWS - rows) };
}

export function snap(item: Item, x: number, z: number): Item {
  const { cols, rows } = footprint(item);
  const col = Math.round((x - LEFT) / CELL - cols / 2);
  return inside({ ...item, col, row: Math.round((z - BACK) / CELL - rows / 2) });
}

const overlap = (a: Item, b: Item) =>
  a.col < b.col + footprint(b).cols &&
  b.col < a.col + footprint(a).cols &&
  a.row < b.row + footprint(b).rows &&
  b.row < a.row + footprint(a).rows;

export const fits = (items: readonly Item[], item: Item) =>
  !items.some((other) => other.id !== item.id && overlap(other, item));

// 角を動かさない。中心で回すと、丸めのために少しずつずれていく
export const turn = (item: Item): Item => inside({ ...item, turned: !item.turned });

/** 奥から順に、空いている場所を探す。 */
export function findSpace(items: readonly Item[], id: number, kind: Item["kind"]) {
  const { cols, rows } = catalog[kind];
  for (let row = 0; row <= ROWS - rows; row++) {
    for (let col = 0; col <= COLS - cols; col++) {
      const item = { id, kind, col, row, turned: false };
      if (fits(items, item)) return item;
    }
  }
}

export const save = (items: readonly Item[]) => JSON.stringify({ version: 1, items });

/** 保存した配置を読む。1つでもおかしければ、全体を使わない。 */
export function restore(saved: string | null): readonly Item[] | undefined {
  try {
    const data = JSON.parse(saved ?? "null");
    if (data?.version !== 1) return undefined;
    const items: Item[] = [];
    for (const { id, kind, col, row, turned } of data.items) {
      const item = { id, kind, col, row, turned };
      if (!Object.hasOwn(catalog, kind) || typeof turned !== "boolean") return undefined;
      if (![id, col, row].every(Number.isSafeInteger) || id < 0) return undefined;
      const { col: c, row: r } = inside(item);
      if (c !== col || r !== row || items.some((other) => other.id === id || overlap(other, item))) {
        return undefined;
      }
      items.push(item);
    }
    return items;
  } catch {
    return undefined;
  }
}
