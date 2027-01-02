/**
 * 「ほこりとり60」の規則。画面・音・端末のことは何も知らない。どの端末でも、このまま使う。
 *
 * 長さはメートル、角度はラジアン、床は y = 0。同じ種（seed）と同じ操作なら、同じ結果になる。
 */
export type Vec3 = readonly [number, number, number];
export interface Ray {
  readonly from: Vec3;
  readonly dir: Vec3;
}
/** 床の上の、遊ぶ人の位置 */
export interface Floor {
  readonly x: number;
  readonly z: number;
}

export const SECONDS = 60;
const TICK = 1 / 60;
/** 遊ぶ人から、ほこりが出てくる所までの距離 */
const START = 3;
/** ここまで近づかれたら、足元に来たことにする */
const REACH = 0.45;
/** 小さい物も指で押せるように、当たりの範囲を広げる */
const EASY = 0.07;
/** 取った後に消えるまでと、出てくる時に膨らむまでの秒数 */
export const LEAVE = 0.3;
export const ARRIVE = 0.35;

export const KINDS = {
  puff: { radius: 0.13, speed: 0.42, hits: 1, points: 10, slots: 12 },
  hop: { radius: 0.1, speed: 0.72, hits: 1, points: 20, slots: 6 },
  big: { radius: 0.24, speed: 0.28, hits: 3, points: 50, slots: 3 },
} as const;
export type Kind = keyof typeof KINDS;

export interface Dust {
  readonly kind: Kind;
  state: "none" | "alive" | "taken";
  /** 今の状態になってからの秒数 */
  age: number;
  x: number;
  y: number;
  z: number;
  hits: number;
  /** 揺れ方をずらす値 */
  phase: number;
}

export type GameEvent =
  | { readonly type: "hit"; readonly slot: number }
  | {
      readonly type: "take";
      readonly slot: number;
      readonly points: number;
      readonly combo: number;
    }
  | { readonly type: "miss" }
  | { readonly type: "arrive"; readonly slot: number }
  | { readonly type: "end" };

/** 種から、いつも同じ並びの乱数を作る（mulberry32）。 */
function random(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** 続けて取ると、5個ごとに点が1倍ずつ増える。5倍まで */
export const times = (combo: number): number => Math.min(5, 1 + Math.floor(combo / 5));

export class Game {
  readonly dust: readonly Dust[] = (Object.keys(KINDS) as Kind[]).flatMap((kind) =>
    Array.from({ length: KINDS[kind].slots }, () => ({
      kind,
      state: "none" as Dust["state"],
      age: 0,
      x: 0,
      y: 0,
      z: 0,
      hits: 0,
      phase: 0,
    })),
  );
  score = 0;
  combo = 0;
  bestCombo = 0;
  arrived = 0;
  readonly taken: Record<Kind, number> = { puff: 0, hop: 0, big: 0 };
  over = false;
  player: Floor;
  readonly #spread: number;
  readonly #random: () => number;
  #ticks = 0;
  #rest = 0;
  #wait = 0.4;
  #events: GameEvent[] = [];

  /** @param spread 遊ぶ人から見て、ほこりが出てくる左右の広さ（中央からの角度） */
  constructor(seed: number, player: Floor, spread: number) {
    this.#random = random(seed);
    this.player = player;
    this.#spread = spread;
  }

  get time(): number {
    return this.#ticks * TICK;
  }
  get left(): number {
    return Math.max(0, SECONDS - this.time);
  }

  /** 時間を進め、起きたことを返す。画面が止まっていた時間が長くても、0.25秒分しか進めない。 */
  step(seconds: number, player: Floor = this.player): GameEvent[] {
    this.player = player;
    this.#rest += Math.min(Math.max(seconds, 0), 0.25);
    while (this.#rest >= TICK) {
      this.#rest -= TICK;
      this.#tick();
    }
    return this.#events.splice(0);
  }

  /** 線の先にある、一番手前のほこりを叩く。起きたことは、次の `step` が返す。 */
  shoot({ from, dir }: Ray): void {
    if (this.over) return;
    const length = Math.hypot(...dir);
    let best: { slot: number; t: number } | undefined;
    for (const [slot, d] of this.dust.entries()) {
      if (d.state !== "alive") continue;
      const { radius } = KINDS[d.kind];
      const to = [d.x - from[0], d.y + radius - from[1], d.z - from[2]] as const;
      const t = (to[0] * dir[0] + to[1] * dir[1] + to[2] * dir[2]) / length;
      const off = to[0] ** 2 + to[1] ** 2 + to[2] ** 2 - t * t;
      if (t > 0 && off < (radius + EASY) ** 2 && (!best || t < best.t)) best = { slot, t };
    }
    const d = best && this.dust[best.slot];
    if (!d) {
      this.combo = 0;
      this.#events.push({ type: "miss" });
      return;
    }
    const { hits, points } = KINDS[d.kind];
    if (++d.hits < hits) {
      this.#back(d, 0.35);
      this.#events.push({ type: "hit", slot: best?.slot ?? 0 });
      return;
    }
    const gained = points * times(this.combo);
    this.score += gained;
    this.combo++;
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    this.taken[d.kind]++;
    this.#events.push({ type: "take", slot: best?.slot ?? 0, points: gained, combo: this.combo });
    this.#leave(d);
    if (d.kind === "big")
      for (const side of [-0.35, 0, 0.35]) this.#spawn("puff", d.x + side, d.z - 0.1);
  }

  #leave(d: Dust): void {
    d.state = "taken";
    d.age = 0;
  }
  /** 遊ぶ人から遠ざける */
  #back(d: Dust, by: number): void {
    const [dx, dz] = [d.x - this.player.x, d.z - this.player.z];
    const far = Math.hypot(dx, dz) || 1;
    d.x += (dx / far) * by;
    d.z += (dz / far) * by;
  }
  #spawn(kind: Kind, x: number, z: number): void {
    const d = this.dust.find((v) => v.kind === kind && v.state === "none");
    if (!d) return;
    Object.assign(d, { state: "alive", age: 0, x, y: 0, z, hits: 0, phase: this.#random() * 6 });
  }

  #tick(): void {
    if (this.over) {
      for (const d of this.dust) this.#age(d);
      return;
    }
    this.#ticks++;
    const { player } = this;
    this.#wait -= TICK;
    if (this.#wait <= 0) {
      const progress = this.time / SECONDS;
      // 1.15秒おきから、0.5秒おきまで、だんだん詰まる
      this.#wait += 1.15 - 0.65 * progress;
      const pick = this.#random();
      const kind =
        pick < 0.12 * Math.min(1, progress * 4)
          ? "big"
          : pick < 0.2 + 0.3 * progress
            ? "hop"
            : "puff";
      // 置いた場所（原点）の向きに出す。遊ぶ人が原点に立っていたら、奥（-z）を向いていることにする
      const near = Math.hypot(player.x, player.z) < 0.2;
      const angle =
        (near ? Math.PI : Math.atan2(-player.x, -player.z)) +
        (this.#random() * 2 - 1) * this.#spread;
      const far = START * (0.9 + 0.2 * this.#random());
      this.#spawn(kind, player.x + Math.sin(angle) * far, player.z + Math.cos(angle) * far);
    }
    for (const [slot, d] of this.dust.entries()) {
      this.#age(d);
      if (d.state !== "alive") continue;
      const { speed } = KINDS[d.kind];
      const [dx, dz] = [player.x - d.x, player.z - d.z];
      const far = Math.hypot(dx, dz) || 1;
      // 左右に揺れながら近づく。はねる物は、床に着く瞬間に止まって見えないよう、そのまま進む
      const sway = d.kind === "puff" ? 0.25 * Math.cos(d.age * 2.4 + d.phase) : 0;
      d.x += ((dx * speed - dz * sway) / far) * TICK;
      d.z += ((dz * speed + dx * sway) / far) * TICK;
      d.y = d.kind === "hop" ? 0.28 * Math.abs(Math.sin(d.age * 5 + d.phase)) : 0;
      if (far < REACH) {
        this.combo = 0;
        this.arrived++;
        this.#events.push({ type: "arrive", slot });
        this.#leave(d);
      }
    }
    if (this.#ticks >= SECONDS / TICK) {
      this.over = true;
      for (const d of this.dust) if (d.state === "alive") this.#leave(d);
      this.#events.push({ type: "end" });
    }
  }
  #age(d: Dust): void {
    d.age += TICK;
    if (d.state === "taken" && d.age >= LEAVE) d.state = "none";
  }
}
