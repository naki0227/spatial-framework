/** 長さはすべてcmの整数で持つ。家具を測った数字を、そのまま入れられるように。 */
export interface Size {
  readonly w: number;
  readonly d: number;
  readonly h: number;
}
export type Axis = keyof Size;

interface Kind {
  readonly label: string;
  readonly size: Size;
  /** 変えられる向きと、その範囲。書いていない向きは変えられない */
  readonly range: Readonly<Partial<Record<Axis, readonly [number, number]>>>;
}

export const catalog = {
  sofa: {
    label: "ソファ",
    size: { w: 190, d: 90, h: 80 },
    range: { w: [120, 300], d: [70, 120], h: [60, 110] },
  },
  table: {
    label: "テーブル",
    size: { w: 120, d: 75, h: 72 },
    range: { w: [40, 240], d: [40, 120], h: [30, 110] },
  },
  chair: {
    label: "いす",
    size: { w: 48, d: 52, h: 80 },
    range: { w: [40, 70], d: [40, 70], h: [70, 110] },
  },
  bed: {
    label: "ベッド",
    size: { w: 120, d: 205, h: 90 },
    range: { w: [90, 200], d: [190, 220], h: [60, 130] },
  },
  desk: {
    label: "机",
    size: { w: 120, d: 60, h: 72 },
    range: { w: [80, 200], d: [45, 90], h: [60, 110] },
  },
  cabinet: {
    label: "収納",
    size: { w: 150, d: 42, h: 70 },
    range: { w: [60, 240], d: [30, 60], h: [40, 120] },
  },
  lamp: { label: "ランプ", size: { w: 45, d: 45, h: 155 }, range: { h: [100, 190] } },
  rug: {
    label: "ラグ",
    size: { w: 200, d: 140, h: 1 },
    range: { w: [80, 350], d: [60, 300] },
  },
} satisfies Record<string, Kind>;

export type KindName = keyof typeof catalog;
export const kinds = Object.keys(catalog) as KindName[];
export const COLORS = 4;
export const ROOM = { min: 200, max: 800 } as const;
const MAX_ITEMS = 40;

export interface Item {
  readonly id: number;
  readonly kind: KindName;
  readonly size: Size;
  /** 部屋の中央から、家具の中央まで */
  readonly x: number;
  readonly z: number;
  /** 上から見て左回りの角度。0〜359 */
  readonly turn: number;
  readonly color: number;
}
export interface Layout {
  readonly room: { readonly w: number; readonly d: number };
  readonly items: readonly Item[];
}

const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max);

/** 回した家具を囲む、部屋の向きにそろえた四角の大きさ。 */
export function footprint({ size, turn }: Pick<Item, "size" | "turn">): { w: number; d: number } {
  const a = (turn * Math.PI) / 180;
  const [c, s] = [Math.abs(Math.cos(a)), Math.abs(Math.sin(a))];
  return { w: size.w * c + size.d * s, d: size.w * s + size.d * c };
}

/** 範囲の外の大きさを直し、はみ出した分だけ部屋の中へ戻す。部屋より大きければ中央に置く。 */
export function fit(room: Layout["room"], item: Item): Item {
  const range: Kind["range"] = catalog[item.kind].range;
  const base = catalog[item.kind].size;
  const limit = (axis: Axis): number => {
    const r = range[axis];
    return r ? clamp(Math.round(item.size[axis]), r[0], r[1]) : base[axis];
  };
  const size = { w: limit("w"), d: limit("d"), h: limit("h") };
  const turn = ((Math.round(item.turn) % 360) + 360) % 360;
  const { w, d } = footprint({ size, turn });
  const [mx, mz] = [
    Math.max(0, Math.floor((room.w - w) / 2)),
    Math.max(0, Math.floor((room.d - d) / 2)),
  ];
  return {
    ...item,
    size,
    turn,
    x: clamp(Math.round(item.x), -mx, mx),
    z: clamp(Math.round(item.z), -mz, mz),
  };
}

export function place(layout: Layout, item: Item): Layout {
  const next = fit(layout.room, item);
  return { ...layout, items: layout.items.map((i) => (i.id === item.id ? next : i)) };
}

export function add(layout: Layout, kind: KindName): { layout: Layout; id: number } | undefined {
  if (layout.items.length >= MAX_ITEMS) return undefined;
  const id = Math.max(-1, ...layout.items.map((i) => i.id)) + 1;
  // 同じ場所に重ねると、足したことに気づけない
  const step = (layout.items.length % 5) * 20;
  const item = { id, kind, size: catalog[kind].size, x: step, z: step, turn: 0, color: 0 };
  return { layout: { ...layout, items: [...layout.items, fit(layout.room, item)] }, id };
}

export function resize(layout: Layout, room: Layout["room"]): Layout {
  const side = (v: number) => clamp(Math.round(v), ROOM.min, ROOM.max);
  const next = { w: side(room.w), d: side(room.d) };
  return { room: next, items: layout.items.map((i) => fit(next, i)) };
}

export const INITIAL: Layout = {
  room: { w: 400, d: 360 },
  items: [
    { id: 0, kind: "rug", size: catalog.rug.size, x: -40, z: -10, turn: 0, color: 0 },
    { id: 1, kind: "sofa", size: catalog.sofa.size, x: -40, z: -130, turn: 0, color: 1 },
    { id: 2, kind: "table", size: { w: 100, d: 50, h: 40 }, x: -40, z: -10, turn: 0, color: 0 },
    { id: 3, kind: "lamp", size: catalog.lamp.size, x: 100, z: -145, turn: 0, color: 0 },
    { id: 4, kind: "cabinet", size: catalog.cabinet.size, x: 175, z: 20, turn: 270, color: 0 },
  ],
};

export const save = (layout: Layout): string => JSON.stringify({ version: 1, ...layout });

/** 保存した配置を読む。1つでもおかしければ、全体を使わない。 */
export function restore(saved: string | null): Layout | undefined {
  try {
    const data = JSON.parse(saved ?? "null");
    if (data?.version !== 1 || data.items.length > MAX_ITEMS) return undefined;
    const int = Number.isSafeInteger;
    const { w, d } = data.room;
    if (![w, d].every((v) => int(v) && v >= ROOM.min && v <= ROOM.max)) return undefined;
    const items: Item[] = [];
    for (const { id, kind, size, x, z, turn, color } of data.items) {
      if (!Object.hasOwn(catalog, kind)) return undefined;
      if (![id, color, x, z, turn, size.w, size.d, size.h].every(int)) return undefined;
      if (id < 0 || color < 0 || color >= COLORS || items.some((i) => i.id === id))
        return undefined;
      const item = { id, kind, size: { w: size.w, d: size.d, h: size.h }, x, z, turn, color };
      if (JSON.stringify(fit({ w, d }, item)) !== JSON.stringify(item)) return undefined;
      items.push(item);
    }
    return { room: { w, d }, items };
  } catch {
    return undefined;
  }
}
