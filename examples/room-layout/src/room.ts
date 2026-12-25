import type { Color, Entity, Pose, Presentation, Quat } from "@spatial-framework/core";
import { type GlanceSurface, GlanceView } from "@spatial-framework/glance";

/** 部屋の模型。1マスは5 cmで、位置はマスの番号で持つ（重なりを誤差なく判定するため）。 */
const CELL = 0.05;
const COLS = 20;
const ROWS = 12;
const FLOOR = 0.8;
const LEFT = -0.5;
const BACK = -0.9;

export const catalog = {
  sofa: { label: "ソファ", cols: 6, rows: 3, height: 0.1, color: "#c8553d" },
  table: { label: "テーブル", cols: 4, rows: 4, height: 0.08, color: "#b08968" },
  shelf: { label: "棚", cols: 5, rows: 2, height: 0.24, color: "#588b8b" },
  lamp: { label: "ランプ", cols: 2, rows: 2, height: 0.2, color: "#f2c14e" },
} satisfies Record<
  string,
  { label: string; cols: number; rows: number; height: number; color: Color }
>;

export interface Item {
  readonly id: number;
  readonly kind: keyof typeof catalog;
  /** 左奥のマス */
  readonly col: number;
  readonly row: number;
  readonly turned: boolean;
}

const INITIAL: readonly Item[] = [
  { id: 0, kind: "sofa", col: 1, row: 8, turned: false },
  { id: 1, kind: "table", col: 9, row: 4, turned: false },
  { id: 2, kind: "shelf", col: 1, row: 0, turned: false },
  { id: 3, kind: "lamp", col: 17, row: 0, turned: false },
];

const footprint = ({ kind, turned }: Item) => {
  const { cols, rows } = catalog[kind];
  return turned ? { cols: rows, rows: cols } : { cols, rows };
};

const poseOf = (item: Item): Pose => {
  const { cols, rows } = footprint(item);
  const x = LEFT + (item.col + cols / 2) * CELL;
  const z = BACK + (item.row + rows / 2) * CELL;
  const q: Quat = item.turned ? [0, Math.SQRT1_2, 0, Math.SQRT1_2] : [0, 0, 0, 1];
  return { p: [x, FLOOR + catalog[item.kind].height / 2, z], q };
};

/** はみ出した分だけ、部屋の中へ戻す。 */
function inside(item: Item): Item {
  const { cols, rows } = footprint(item);
  const clamp = (at: number, limit: number): number => Math.min(Math.max(at, 0), limit);
  return { ...item, col: clamp(item.col, COLS - cols), row: clamp(item.row, ROWS - rows) };
}

/** 置かれた位置に一番近いマスへ移す。 */
function snap(item: Item, { p }: Pose): Item {
  const { cols, rows } = footprint(item);
  const col = Math.round((p[0] - LEFT) / CELL - cols / 2);
  return inside({ ...item, col, row: Math.round((p[2] - BACK) / CELL - rows / 2) });
}

const overlap = (a: Item, b: Item): boolean =>
  a.col < b.col + footprint(b).cols &&
  b.col < a.col + footprint(a).cols &&
  a.row < b.row + footprint(b).rows &&
  b.row < a.row + footprint(a).rows;

const fits = (items: readonly Item[], item: Item): boolean =>
  !items.some((other) => other.id !== item.id && overlap(other, item));

/** 奥から順に、空いている場所を探す。 */
function findSpace(items: readonly Item[], id: number, kind: Item["kind"]): Item | undefined {
  const { cols, rows } = catalog[kind];
  for (let row = 0; row <= ROWS - rows; row++) {
    for (let col = 0; col <= COLS - cols; col++) {
      const item = { id, kind, col, row, turned: false };
      if (fits(items, item)) return item;
    }
  }
  return undefined;
}

const save = (items: readonly Item[]): string => JSON.stringify({ version: 1, items });

/** 保存した配置を読む。1つでもおかしければ、全体を使わない。 */
function restore(saved: string | null): readonly Item[] | undefined {
  try {
    const data = JSON.parse(saved ?? "null");
    if (data?.version !== 1) return undefined;
    const items: Item[] = [];
    for (const { id, kind, col, row, turned } of data.items) {
      const item = { id, kind, col, row, turned };
      if (!Object.hasOwn(catalog, kind) || typeof turned !== "boolean") return undefined;
      if (![id, col, row].every(Number.isSafeInteger) || id < 0) return undefined;
      const { col: c, row: r } = inside(item);
      if (
        c !== col ||
        r !== row ||
        items.some((other) => other.id === id || overlap(other, item))
      ) {
        return undefined;
      }
      items.push(item);
    }
    return items;
  } catch {
    return undefined;
  }
}

export interface RoomState {
  readonly items: readonly Item[];
  /** 次に開く時に渡す文字列 */
  readonly saved: string;
}

/** 家具を床の上で動かして並べる。どの環境でも同じコードが動く。 */
export class Room {
  #history: (readonly Item[])[];
  #at = 0;
  /** 最後に掴むか足した家具 */
  #selected = -1;
  #nextId: number;
  readonly #space: Presentation;
  readonly #entities = new Map<number, Entity>();
  readonly #onChange: (state: RoomState) => void;
  readonly #view: GlanceView;

  constructor(
    space: Presentation,
    surface: GlanceSurface,
    saved: string | null,
    onChange: (state: RoomState) => void,
  ) {
    this.#view = new GlanceView(surface, (id) => this.#act(id));
    this.#history = [restore(saved) ?? INITIAL];
    this.#nextId = Math.max(-1, ...this.#items.map(({ id }) => id)) + 1;
    this.#space = space;
    this.#onChange = onChange;
    space.add(
      { kind: "box", size: [COLS * CELL, 0.02, ROWS * CELL], color: "#d9d2c5" },
      { p: [0, FLOOR - 0.01, BACK + (ROWS * CELL) / 2], q: [0, 0, 0, 1] },
    );
    this.#sync("");
  }

  get #items(): readonly Item[] {
    return this.#history[this.#at] ?? [];
  }

  #act(id: string): void {
    if (this.#busy) return;
    if (id === "undo") this.#go(this.#at - 1);
    else if (id === "redo") this.#go(this.#at + 1);
    else if (id === "turn") this.#turn();
    else if (id === "remove") this.#remove();
    else this.#add(id as Item["kind"]);
  }

  #add(kind: Item["kind"]): void {
    const item = findSpace(this.#items, this.#nextId, kind);
    if (!item) {
      this.#tell("置く場所がありません");
      return;
    }
    this.#nextId++;
    this.#selected = item.id;
    this.#commit([...this.#items, item]);
  }

  #remove(): void {
    const target = this.#target;
    if (target) this.#commit(this.#items.filter((item) => item !== target));
  }

  #turn(): void {
    const target = this.#target;
    if (!target) return;
    // 角を動かさない。中心で回すと、丸めのために少しずつずれていく
    const turned = inside({ ...target, turned: !target.turned });
    if (fits(this.#items, turned)) {
      this.#commit(this.#items.map((item) => (item === target ? turned : item)));
    } else {
      this.#tell("ここでは回せません");
    }
  }

  get #target(): Item | undefined {
    return this.#items.find(({ id }) => id === this.#selected);
  }

  /** 掴んでいる間は、アダプターが物を動かしている */
  get #busy(): boolean {
    return [...this.#entities.values()].some(({ held }) => held);
  }

  #go(to: number): void {
    if (!this.#history[to]) return;
    this.#at = to;
    this.#sync("");
  }

  #commit(items: readonly Item[]): void {
    this.#history = [...this.#history.slice(0, ++this.#at), items];
    this.#sync("");
  }

  /** 表示を今の配置に合わせる。 */
  #sync(message: string): void {
    for (const [id, entity] of this.#entities) {
      if (this.#items.some((item) => item.id === id)) continue;
      entity.destroy();
      this.#entities.delete(id);
    }
    for (const item of this.#items) {
      const entity = this.#entities.get(item.id);
      if (entity) entity.place(poseOf(item));
      else this.#show(item);
    }
    this.#tell(message);
  }

  #show(item: Item): void {
    const { cols, rows, height, color } = catalog[item.kind];
    const size = [cols * CELL, height, rows * CELL] as const;
    const entity = this.#space.add({ kind: "box", size, color }, poseOf(item));
    entity.grabbable(
      { rotate: false, constrain: { shape: "plane", direction: [0, 1, 0] } },
      {
        onStart: () => {
          this.#selected = item.id;
        },
        onEnd: (_, reason) => this.#dropped(item.id, reason === "cancelled" || reason === "lost"),
      },
    );
    this.#entities.set(item.id, entity);
  }

  #dropped(id: number, interrupted: boolean): void {
    const entity = this.#entities.get(id);
    const before = this.#items.find((item) => item.id === id);
    if (!entity?.alive || !before) return;
    const after = interrupted ? before : snap(before, entity.pose);
    const free = fits(this.#items, after);
    if (free && (after.col !== before.col || after.row !== before.row)) {
      this.#commit(this.#items.map((item) => (item.id === id ? after : item)));
    } else {
      this.#sync(free ? "" : "そこには置けません");
    }
  }

  #tell(message: string): void {
    const target = this.#target;
    const adds = Object.entries(catalog).map(([id, { label }]) => ({
      id,
      label: `${label}を足す`,
    }));
    this.#view.show({
      title: "部屋の模様替え",
      detail: message || (target ? `選択中: ${catalog[target.kind].label}` : ""),
      actions: [
        ...adds,
        { id: "turn", label: "回す", disabled: !target },
        { id: "remove", label: "片づける", disabled: !target },
        { id: "undo", label: "元に戻す", disabled: this.#at === 0 },
        { id: "redo", label: "やり直す", disabled: this.#at === this.#history.length - 1 },
      ],
    });
    this.#onChange({ items: this.#items, saved: save(this.#items) });
  }
}
