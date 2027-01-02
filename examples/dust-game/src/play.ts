import { type Floor, Game, type Ray } from "./game.ts";
import { type Hud, hud, type Result, result } from "./hud.ts";
import type { SoundName } from "./sound.ts";
import { View } from "./view.ts";

/** カメラの映像を使わない時の、部屋の見え方と、遊ぶ人のいる所 */
export const ROOM = {
  seat: { x: 0, z: 1.35 },
  target: [0, -0.1, -0.3],
  /** 真上から測った、見下ろす角度（度）と、見る点までの距離と、縦の視野角（度） */
  tilt: 56,
  distance: 3.4,
  fov: 44,
} as const;
const HOW = "ほこりとり60";

export interface Card extends Result {
  readonly button: string;
}
export interface Sound {
  readonly name: SoundName;
  readonly combo: number;
}

/** 始まりから結果までの流れ。端末の側は、絵・文字・音を出し、時間と操作を渡すだけにする。 */
export class Play {
  readonly view = new View();
  state: "ready" | "playing" | "over" = "ready";
  /** 出す紙。遊んでいる間は出さない */
  card: Card | undefined;
  #game: Game | undefined;
  #best: number;

  constructor(best: number) {
    this.#best = best;
    this.ready();
  }
  get best(): number {
    return this.#best;
  }
  get hud(): Hud | undefined {
    return this.#game && hud(this.#game);
  }

  /** ほこりたちを並べて、始まるのを待つ。 */
  ready(
    lines: readonly string[] = [
      "60秒、近づいてくるほこりを押して取る。",
      "続けて取ると点が増える。大きいのは3回。",
    ],
  ): void {
    this.#game = undefined;
    this.state = "ready";
    this.view.wait();
    this.card = { title: HOW, score: "", lines, button: "はじめる" };
  }

  /** @param aspect 画面の横÷縦。縦長の画面では左右が狭いので、出てくる広さも狭める。ARでは渡さない */
  begin(seed: number, player: Floor = ROOM.seat, aspect?: number): void {
    const spread = aspect === undefined ? 0.7 : Math.min(0.5, 0.33 * aspect);
    this.#game = new Game(seed, player, spread);
    this.state = "playing";
    this.card = undefined;
  }
  shoot(ray: Ray): void {
    this.#game?.shoot(ray);
  }

  /** 時間を進め、鳴らす音を返す。 */
  frame(seconds: number, player: Floor = ROOM.seat): Sound[] {
    const game = this.#game;
    if (!game) return [];
    const sounds = game.step(seconds, player).map((event): Sound => {
      if (event.type === "take")
        this.view.burst(event.slot, game.dust[event.slot]?.kind === "big" ? 9 : 5);
      if (event.type === "hit") this.view.burst(event.slot, 3);
      if (event.type === "end") {
        this.state = "over";
        this.card = { ...result(game, this.#best), button: "もう一度" };
        this.#best = Math.max(this.#best, game.score);
      }
      return { name: event.type, combo: event.type === "take" ? event.combo : 0 };
    });
    this.view.update(game, seconds);
    return sounds;
  }
}
