import type { Color, Entity, Pose, Presentation } from "@spatial-framework/core";

/** 部屋の模型。1マスは5 cmで、位置はマスの番号で持つ（重なりを誤差なく判定するため）。 */
const CELL = 0.05;
const COLS = 20;
const ROWS = 12;
const FLOOR = 0.8;
const LEFT = -0.5;
const BACK = -0.9;

export const catalog = {
  sofa: { cols: 6, rows: 3, height: 0.1, color: "#c8553d" },
  table: { cols: 4, rows: 4, height: 0.08, color: "#b08968" },
  shelf: { cols: 5, rows: 2, height: 0.24, color: "#588b8b" },
  lamp: { cols: 2, rows: 2, height: 0.2, color: "#f2c14e" },
} satisfies Record<string, { cols: number; rows: number; height: number; color: Color }>;

export interface Item {
  readonly id: number;
  readonly kind: keyof typeof catalog;
  /** 左奥のマス */
  readonly col: number;
  readonly row: number;
}

const INITIAL: readonly Item[] = [
  { id: 0, kind: "sofa", col: 1, row: 8 },
  { id: 1, kind: "table", col: 9, row: 4 },
  { id: 2, kind: "shelf", col: 1, row: 0 },
  { id: 3, kind: "lamp", col: 17, row: 0 },
];

const poseOf = ({ kind, col, row }: Item): Pose => {
  const { cols, rows, height } = catalog[kind];
  const x = LEFT + (col + cols / 2) * CELL;
  const z = BACK + (row + rows / 2) * CELL;
  return { p: [x, FLOOR + height / 2, z], q: [0, 0, 0, 1] };
};

/** 置かれた位置に一番近い、部屋の中のマスへ移す。 */
function snap(item: Item, { p }: Pose): Item {
  const { cols, rows } = catalog[item.kind];
  const nearest = (at: number, size: number, limit: number): number =>
    Math.min(Math.max(Math.round(at / CELL - size / 2), 0), limit - size);
  return { ...item, col: nearest(p[0] - LEFT, cols, COLS), row: nearest(p[2] - BACK, rows, ROWS) };
}

const overlap = (a: Item, b: Item): boolean =>
  a.col < b.col + catalog[b.kind].cols &&
  b.col < a.col + catalog[a.kind].cols &&
  a.row < b.row + catalog[b.kind].rows &&
  b.row < a.row + catalog[a.kind].rows;

export interface RoomState {
  readonly items: readonly Item[];
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly message: string;
}

/** 家具を床の上で動かして並べる。どの環境でも同じコードが動く。 */
export class Room {
  #history: (readonly Item[])[] = [INITIAL];
  #at = 0;
  readonly #space: Presentation;
  readonly #entities = new Map<number, Entity>();
  readonly #onChange: (state: RoomState) => void;

  constructor(space: Presentation, onChange: (state: RoomState) => void) {
    this.#space = space;
    this.#onChange = onChange;
    space.add(
      { kind: "box", size: [COLS * CELL, 0.02, ROWS * CELL], color: "#d9d2c5" },
      { p: [0, FLOOR - 0.01, BACK + (ROWS * CELL) / 2], q: [0, 0, 0, 1] },
    );
    for (const item of this.#items) this.#show(item);
    this.#tell("");
  }

  get #items(): readonly Item[] {
    return this.#history[this.#at] ?? [];
  }

  undo(): void {
    this.#go(this.#at - 1);
  }

  redo(): void {
    this.#go(this.#at + 1);
  }

  #go(to: number): void {
    // 掴んでいる間は、アダプターが物を動かしている
    if (!this.#history[to] || [...this.#entities.values()].some(({ held }) => held)) return;
    this.#at = to;
    for (const item of this.#items) this.#entities.get(item.id)?.place(poseOf(item));
    this.#tell("");
  }

  #commit(items: readonly Item[]): void {
    this.#history = [...this.#history.slice(0, ++this.#at), items];
  }

  #show(item: Item): void {
    const { cols, rows, height, color } = catalog[item.kind];
    const size = [cols * CELL, height, rows * CELL] as const;
    const entity = this.#space.add({ kind: "box", size, color }, poseOf(item));
    entity.grabbable(
      { rotate: false, constrain: { shape: "plane", direction: [0, 1, 0] } },
      { onEnd: (_, reason) => this.#dropped(item.id, reason === "cancelled" || reason === "lost") },
    );
    this.#entities.set(item.id, entity);
  }

  #dropped(id: number, interrupted: boolean): void {
    const entity = this.#entities.get(id);
    const before = this.#items.find((item) => item.id === id);
    if (!entity?.alive || !before) return;
    const after = interrupted ? before : snap(before, entity.pose);
    const free = !this.#items.some((item) => item.id !== id && overlap(item, after));
    if (free && (after.col !== before.col || after.row !== before.row)) {
      this.#commit(this.#items.map((item) => (item.id === id ? after : item)));
    }
    entity.place(poseOf(free ? after : before));
    this.#tell(free ? "" : "そこには置けません");
  }

  #tell(message: string): void {
    this.#onChange({
      items: this.#items,
      canUndo: this.#at > 0,
      canRedo: this.#at < this.#history.length - 1,
      message,
    });
  }
}
