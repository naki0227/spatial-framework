import { ThreeLiveElement } from "three-live";
import engineUrl from "three-live/sandbox-engine.min.js?url";
import "three-live/xr";
import { rayAt } from "../../room-makeover/src/pick.ts";
import { arPlay } from "./ar.ts";
import { type Floor, Game, type Ray } from "./game.ts";
import { hud, type Result, result } from "./hud.ts";
import { sceneCode } from "./scene.ts";
import { RATE, type SoundName, sound } from "./sound.ts";
import { type Pose, View } from "./view.ts";

ThreeLiveElement.sandboxEngineSrc = new URL(engineUrl, location.href).href;

const KEY = "dust-game-best";
const get = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const element = get<ThreeLiveElement>("view");
const hudRoot = get("hud");
const start = get<HTMLButtonElement>("start");
const ar = get<HTMLButtonElement>("ar");
const mute = get<HTMLButtonElement>("mute");

const HOW: Result = {
  title: "ほこりとり60",
  score: "",
  lines: ["60秒、近づいてくるほこりを押して取る。", "続けて取ると点が増える。大きいのは3回。"],
};
/** カメラを使わない時に、遊ぶ人がいる所 */
const SEAT: Floor = { x: 0, z: 1.35 };

const view = new View();
let game: Game | undefined;
let inAR = false;
let playable = false;
let overAt = 0;

const audio = new AudioContext();
let muted = false;
function play(name: SoundName, combo = 0): void {
  if (muted || audio.state !== "running") return;
  const wave = sound(name, combo);
  const buffer = audio.createBuffer(1, wave.length, RATE);
  buffer.getChannelData(0).set(wave);
  const source = new AudioBufferSourceNode(audio, { buffer });
  source.connect(audio.destination);
  source.start();
}

function card({ title, score, lines }: Result, startLabel = "はじめる"): void {
  get("card").hidden = false;
  get("title").textContent = title;
  get("total").textContent = score;
  get("total").hidden = score === "";
  get("lines").replaceChildren(
    ...lines.map((text) => Object.assign(document.createElement("li"), { textContent: text })),
  );
  start.textContent = startLabel;
  ar.hidden = inAR;
}

/** 計算した置き場所を、three-liveが描いている物へ写す。 */
function draw(): void {
  const meshes = element.viewer?.meshes;
  if (!meshes) return;
  const byName = new Map<string, Pose>(view.poses.map((p) => [p.name, p]));
  for (const { name, transform: t } of meshes) {
    const p = byName.get(name ?? "");
    if (!p) continue;
    const [c, s] = [Math.cos(p.turn) * p.width, Math.sin(p.turn) * p.width];
    [t[0], t[2], t[5], t[8], t[10]] = [c, -s, p.height, s, c];
    [t[12], t[13], t[14]] = [p.x, p.y, p.z];
  }
  element.viewer?.requestRender();
}

function begin(): void {
  if (!playable) return;
  void audio.resume();
  // 縦長の画面では左右が狭いので、出てくる広さも狭める
  const { clientWidth, clientHeight } = element;
  const spread = inAR ? 0.7 : Math.min(0.5, 0.33 * (clientWidth / clientHeight));
  game = new Game(Date.now(), SEAT, spread);
  get("card").hidden = true;
  get("tape").hidden = get("score").hidden = false;
  document.body.dataset.state = "playing";
}

function finish(done: Game): void {
  overAt = performance.now();
  const best = Number(localStorage.getItem(KEY)) || 0;
  card(result(done, best), "もう一度");
  try {
    localStorage.setItem(KEY, String(Math.max(best, done.score)));
  } catch {
    // 残せない設定のブラウザでも、遊ぶことはできる
  }
  document.body.dataset.state = "over";
}

let last = performance.now();
function frame(player: Floor): void {
  const now = performance.now();
  const seconds = Math.min(0.25, (now - last) / 1000);
  last = now;
  if (!game) return;
  for (const event of game.step(seconds, player)) {
    play(event.type, event.type === "take" ? event.combo : 0);
    if (event.type === "take")
      view.burst(event.slot, game.dust[event.slot]?.kind === "big" ? 9 : 5);
    if (event.type === "hit") view.burst(event.slot, 3);
    if (event.type === "end") finish(game);
  }
  view.update(game, seconds);
  draw();
  const text = hud(game);
  get("sheet").style.transform = `scaleX(${text.left})`;
  for (const id of ["seconds", "score", "combo"] as const) get(id).textContent = text[id];
}
function pageFrame(): void {
  if (!inAR) frame(SEAT);
  requestAnimationFrame(pageFrame);
}

const shoot = (ray: Ray): void => game?.shoot(ray);
element.addEventListener("pointerdown", (e) => {
  if (inAR) return;
  const box = element.getBoundingClientRect();
  const { theta, phi, radius } = element.getCameraOrbit();
  const { x, y, z } = element.getCameraTarget();
  shoot(
    rayAt(
      { theta, phi, radius, target: [x, y, z], fov: element.getFieldOfView() },
      ((e.clientX - box.left) / box.width) * 2 - 1,
      1 - ((e.clientY - box.top) / box.height) * 2,
      box.width / box.height,
    ),
  );
});
start.addEventListener("click", begin);
mute.addEventListener("click", () => {
  muted = !muted;
  mute.setAttribute("aria-pressed", String(muted));
});

async function build(): Promise<void> {
  game = undefined;
  view.wait();
  get("tape").hidden = get("score").hidden = true;
  get("combo").textContent = "";
  await element.executeScript(sceneCode(view.poses, !inAR));
  playable = !inAR;
  start.disabled = false;
  document.body.dataset.state = "ready";
}

const arGame = arPlay({
  active: () => inAR,
  overlay: hudRoot,
  placed: () => {
    playable = true;
    card({
      ...HOW,
      lines: ["もう一度押すと始まる。", "ほこりを画面で押すか、向けて引き金を引く。"],
    });
  },
  // 画面を重ねられないゴーグルでも始められるように、ボタンでなくてもよいことにする
  select: (ray, overlay) => {
    const waited = performance.now() - overAt > 1500;
    if (!game || (game.over && !overlay && waited)) begin();
    else if (!game.over) shoot(ray);
  },
  frame,
});
ThreeLiveElement.registerPlugin(arGame.plugin);
// 重ねたボタンを押した時に、後ろのほこりも叩いたことにしない
hudRoot.addEventListener("beforexrselect", (e) => {
  if ((e.target as Element).closest("button")) e.preventDefault();
});

const webxr = async (): Promise<boolean> =>
  (await navigator.xr?.isSessionSupported("immersive-ar").catch(() => false)) ?? false;
async function leaveAR(): Promise<void> {
  if (!inAR) return;
  inAR = false;
  get("leave").hidden = true;
  await build();
  card(HOW);
}
ar.addEventListener("click", async () => {
  void audio.resume();
  ar.disabled = true;
  inAR = true;
  card({ ...HOW, lines: ["床を写して、1回押すと、ほこりたちを置ける。"] });
  get("leave").hidden = false;
  try {
    await build();
    start.disabled = true;
    const { success, error } = await element.activateAR();
    if (!success) throw error ?? new Error("ARを開けない");
  } catch (error) {
    await leaveAR();
    card({
      ...HOW,
      lines: [`カメラを開けません（${error instanceof Error ? error.message : error}）`],
    });
  }
  ar.disabled = false;
});
get("leave").addEventListener("click", arGame.leave);
element.addEventListener("ar-status", (e) => {
  const { status } = (e as CustomEvent<{ status: string }>).detail;
  if (status === "not-presenting") void leaveAR();
});

await build();
card(HOW);
if (await webxr()) ar.disabled = false;
else ar.hidden = true;
requestAnimationFrame(pageFrame);
