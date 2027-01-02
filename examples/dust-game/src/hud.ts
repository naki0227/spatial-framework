import { type Game, SECONDS, times } from "./game.ts";

/** 画面に出す文字。並べ方は、端末ごとに決める。 */
export interface Hud {
  /** 残り時間の割合。1から0へ減る */
  readonly left: number;
  readonly seconds: string;
  readonly score: string;
  /** 続けて取っている時だけ出す */
  readonly combo: string;
}
export const hud = (game: Game): Hud => ({
  left: game.left / SECONDS,
  seconds: String(Math.ceil(game.left)),
  score: String(game.score),
  combo: game.combo < 2 ? "" : `${game.combo}れんぞく ×${times(game.combo)}`,
});

export interface Result {
  readonly title: string;
  readonly score: string;
  readonly lines: readonly string[];
}
const TITLES = [
  [3500, "ぴかぴか名人"],
  [1500, "おそうじ上手"],
  [500, "きれい好き"],
  [0, "まだまだほこりっぽい"],
] as const;
export function result(game: Game, best: number): Result {
  const { puff, hop, big } = game.taken;
  return {
    title: TITLES.find(([score]) => game.score >= score)?.[1] ?? TITLES[3][1],
    score: String(game.score),
    lines: [
      game.score > best ? "これまでの最高" : `これまでの最高 ${best}`,
      `取ったほこり ${puff + hop + big}（大きいの ${big}）`,
      `一番続いた数 ${game.bestCombo}`,
      `足元に来た数 ${game.arrived}`,
    ],
  };
}
