import type { Ray } from "./game.ts";
import { Play, ROOM } from "./play.ts";
import { sceneCode } from "./scene.ts";
import { type SoundName, sound } from "./sound.ts";

/**
 * ネイティブのアプリとの口。アプリは `app.…` を呼び、JSONの文字列を受け取る。
 * JSエンジンの種類にも、端末にも依存しない。
 */
let play = new Play(0);

const app = {
  open: (best: number): void => {
    play = new Play(best);
  },
  room: (): string => JSON.stringify(ROOM),
  /** 名前と、three-liveに渡すコード。AR（room = false）では、床や棚を出さない */
  scene: (room: boolean): string =>
    JSON.stringify({
      names: play.view.poses.map((p) => p.name),
      code: sceneCode(play.view.poses, room),
    }),
  ready: (line?: string): void => play.ready(line === undefined ? undefined : [line]),
  begin: (seed: number, x?: number, z?: number, aspect?: number): void =>
    play.begin(seed, x === undefined || z === undefined ? undefined : { x, z }, aspect),
  shoot: (...[x, y, z, dx, dy, dz]: [number, number, number, number, number, number]): void => {
    const ray: Ray = { from: [x, y, z], dir: [dx, dy, dz] };
    play.shoot(ray);
  },
  /** 1コマ進める。`poses` は1つにつき [x, y, z, 向き, 幅, 高さ] */
  frame: (seconds: number, x: number, z: number): string => {
    const sounds = play.frame(seconds, { x, z });
    return JSON.stringify({
      state: play.state,
      best: play.best,
      hud: play.hud,
      card: play.card,
      sounds,
      poses: play.view.poses.flatMap((p) => [p.x, p.y, p.z, p.turn, p.width, p.height]),
    });
  },
  /** 音の波。-32767〜32767 */
  sound: (name: SoundName, combo: number): string =>
    JSON.stringify([...sound(name, combo)].map((v) => Math.round(v * 32767))),
};
export type App = typeof app;
Object.assign(globalThis, { app });
