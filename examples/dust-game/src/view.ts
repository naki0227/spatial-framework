import { ARRIVE, type Dust, type Game, KINDS, type Kind, LEAVE } from "./game.ts";

/**
 * 規則の状態を「どの名前の物を、どこに、どの大きさで描くか」に直す。どの端末でも、このまま使う。
 *
 * 物は始めに全部作っておき、遊ぶ間は動かすだけにする。使わない物は、見えない大きさに縮める。
 */
export interface Pose {
  readonly name: string;
  readonly kind: Kind | "fluff";
  x: number;
  y: number;
  z: number;
  /** 上から見た向き。0で+z、つまり手前を向く */
  turn: number;
  width: number;
  height: number;
}

const FLUFF = 18;
const FLUFF_SECONDS = 0.5;
const HIDDEN = 1e-4;
/** 始める前に並んでいる、ほこりたち。[種類, x, z, 向き] */
const WAITING: readonly (readonly [Kind, number, number, number])[] = [
  ["big", 0, -0.75, 0],
  ["puff", -0.5, -0.35, 0.3],
  ["puff", 0.48, -0.45, -0.3],
  ["puff", 0.22, 0.05, -0.1],
  ["hop", -0.2, 0.02, 0.2],
  ["hop", 0.68, -0.05, -0.4],
];

export class View {
  readonly poses: readonly Pose[];
  readonly #fluff: { age: number; from: Pose; angle: number }[] = [];
  #next = 0;

  constructor() {
    const pose = (name: string, kind: Pose["kind"]): Pose => ({
      name,
      kind,
      x: 0,
      y: 0,
      z: 0,
      turn: 0,
      width: HIDDEN,
      height: HIDDEN,
    });
    this.poses = [
      ...(Object.keys(KINDS) as Kind[]).flatMap((kind) =>
        Array.from({ length: KINDS[kind].slots }, (_, i) => pose(`${kind}-${i}`, kind)),
      ),
      ...Array.from({ length: FLUFF }, (_, i) => pose(`fluff-${i}`, "fluff")),
    ];
    this.wait();
  }

  /** 始める前の並びにする。 */
  wait(): void {
    this.#fluff.length = 0;
    for (const p of this.poses) p.width = p.height = HIDDEN;
    for (const [kind, x, z, turn] of WAITING) {
      const p = this.poses.find((v) => v.kind === kind && v.width === HIDDEN);
      const size = KINDS[kind].radius;
      if (p) Object.assign(p, { x, y: 0, z, turn, width: size, height: size });
    }
  }

  /** 叩いた所から、綿を散らす。 */
  burst(slot: number, count: number): void {
    const at = this.poses[slot];
    if (!at) return;
    for (let i = 0; i < count; i++) {
      this.#fluff[this.#next] = { age: 0, from: { ...at }, angle: (i / count) * Math.PI * 2 };
      this.#next = (this.#next + 1) % FLUFF;
    }
  }

  update(game: Game, seconds: number): void {
    for (const [i, d] of game.dust.entries()) {
      const p = this.poses[i];
      if (p) this.#place(p, d, game);
    }
    for (const [i, f] of this.#fluff.entries()) {
      const p = this.poses[game.dust.length + i];
      if (!p || !f) continue;
      f.age += seconds;
      const t = Math.min(1, f.age / FLUFF_SECONDS);
      const out = (1 - (1 - t) ** 2) * 0.32;
      p.x = f.from.x + Math.cos(f.angle) * out;
      p.y = f.from.y + KINDS.puff.radius + Math.sin(t * Math.PI) * 0.16;
      p.z = f.from.z + Math.sin(f.angle) * out;
      p.turn = f.angle + t * 3;
      p.width = p.height = t < 1 ? 0.045 * (1 - t) : HIDDEN;
    }
  }

  #place(p: Pose, d: Dust, { player }: Game): void {
    if (d.state === "none") {
      p.width = p.height = HIDDEN;
      return;
    }
    const size = KINDS[d.kind].radius * (1 - 0.13 * d.hits);
    [p.x, p.y, p.z] = [d.x, d.y, d.z];
    p.turn = Math.atan2(player.x - d.x, player.z - d.z);
    if (d.state === "taken") {
      // ぺたんとつぶれて消える
      const t = d.age / LEAVE;
      p.width = size * (1 + 0.7 * t);
      p.height = Math.max(HIDDEN, size * (1 - t) ** 2);
      return;
    }
    const grow = Math.min(1, d.age / ARRIVE);
    const breath = 0.06 * Math.sin(d.age * 7 + d.phase);
    p.width = size * grow * (1 - breath);
    p.height = size * grow * (1 + breath);
  }
}
