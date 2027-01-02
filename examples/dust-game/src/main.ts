import { ThreeLiveElement } from "three-live";
import engineUrl from "three-live/sandbox-engine.min.js?url";
import "three-live/xr";
import { rayAt } from "../../room-makeover/src/pick.ts";
import { arPlay } from "./ar.ts";
import type { Floor, Ray } from "./game.ts";
import { Play, ROOM, type Sound } from "./play.ts";
import { sceneCode } from "./scene.ts";
import { RATE, sound } from "./sound.ts";
import type { Pose } from "./view.ts";

ThreeLiveElement.sandboxEngineSrc = new URL(engineUrl, location.href).href;

const KEY = "dust-game-best";
const get = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const element = get<ThreeLiveElement>("view");
const hudRoot = get("hud");
const start = get<HTMLButtonElement>("start");
const ar = get<HTMLButtonElement>("ar");
const mute = get<HTMLButtonElement>("mute");

const play = new Play(Number(localStorage.getItem(KEY)) || 0);
let inAR = false;
/** ARでは、床に置くまで始められない */
let playable = false;
let overAt = 0;

const audio = new AudioContext();
let muted = false;
function ring({ name, combo }: Sound): void {
  if (muted || audio.state !== "running") return;
  const wave = sound(name, combo);
  const buffer = audio.createBuffer(1, wave.length, RATE);
  buffer.getChannelData(0).set(wave);
  const source = new AudioBufferSourceNode(audio, { buffer });
  source.connect(audio.destination);
  source.start();
}

/** 説明や結果の紙を出す。遊んでいる間は隠す。 */
function card(): void {
  const { card, state } = play;
  document.body.dataset.state = state;
  get("card").hidden = !card;
  get("tape").hidden = get("score").hidden = state === "ready";
  if (!card) return;
  get("title").textContent = card.title;
  get("total").textContent = card.score;
  get("total").hidden = card.score === "";
  get("lines").replaceChildren(
    ...card.lines.map((text) => Object.assign(document.createElement("li"), { textContent: text })),
  );
  start.textContent = card.button;
  start.disabled = !playable;
}

/** 計算した置き場所を、three-liveが描いている物へ写す。 */
function draw(): void {
  const meshes = element.viewer?.meshes;
  if (!meshes) return;
  const byName = new Map<string, Pose>(play.view.poses.map((p) => [p.name, p]));
  for (const { name, transform: t } of meshes) {
    const p = byName.get(name ?? "");
    if (!p) continue;
    const [c, s] = [Math.cos(p.turn) * p.width, Math.sin(p.turn) * p.width];
    [t[0], t[2], t[5], t[8], t[10]] = [c, -s, p.height, s, c];
    [t[12], t[13], t[14]] = [p.x, p.y, p.z];
  }
  element.viewer?.requestRender();
}

function begin(player: Floor = ROOM.seat): void {
  if (!playable) return;
  void audio.resume();
  const aspect = inAR ? undefined : element.clientWidth / element.clientHeight;
  play.begin(Date.now(), player, aspect);
  card();
}

function finish(): void {
  overAt = performance.now();
  card();
  try {
    localStorage.setItem(KEY, String(play.best));
  } catch {
    // 残せない設定のブラウザでも、遊ぶことはできる
  }
}

let last = performance.now();
function frame(player: Floor): void {
  const now = performance.now();
  const seconds = (now - last) / 1000;
  last = now;
  if (play.state === "ready") return;
  for (const s of play.frame(seconds, player)) {
    ring(s);
    if (s.name === "end") finish();
  }
  draw();
  const text = play.hud;
  if (!text) return;
  get("sheet").style.transform = `scaleX(${text.left})`;
  for (const id of ["seconds", "score", "combo"] as const) get(id).textContent = text[id];
}
function pageFrame(): void {
  if (!inAR) frame(ROOM.seat);
  requestAnimationFrame(pageFrame);
}

element.addEventListener("pointerdown", (e) => {
  if (inAR) return;
  const box = element.getBoundingClientRect();
  const { theta, phi, radius } = element.getCameraOrbit();
  const { x, y, z } = element.getCameraTarget();
  play.shoot(
    rayAt(
      { theta, phi, radius, target: [x, y, z], fov: element.getFieldOfView() },
      ((e.clientX - box.left) / box.width) * 2 - 1,
      1 - ((e.clientY - box.top) / box.height) * 2,
      box.width / box.height,
    ),
  );
});
start.addEventListener("click", () => begin(where));
mute.addEventListener("click", () => {
  muted = !muted;
  mute.setAttribute("aria-pressed", String(muted));
});

/** 形を作り直して、始まるのを待つ。 */
async function build(line?: string): Promise<void> {
  playable = false;
  play.ready(line === undefined ? undefined : [line]);
  card();
  get("combo").textContent = "";
  await element.executeScript(sceneCode(play.view.poses, !inAR));
  playable = !inAR;
  card();
  document.body.dataset.built = "yes";
}

/** 遊ぶ人の、今の位置 */
let where: Floor = ROOM.seat;
const arGame = arPlay({
  active: () => inAR,
  overlay: hudRoot,
  placed: () => {
    playable = true;
    play.ready(["もう一度押すと始まる。", "ほこりを画面で押すか、向けて引き金を引く。"]);
    card();
  },
  // 画面を重ねられないゴーグルでも始められるように、ボタンでなくてもよいことにする
  select: (ray: Ray, overlay) => {
    const again = play.state === "over" && !overlay && performance.now() - overAt > 1500;
    if (play.state === "ready" || again) begin(where);
    else play.shoot(ray);
  },
  frame: (player) => {
    where = player;
    frame(player);
  },
});
ThreeLiveElement.registerPlugin(arGame.plugin);
// 重ねたボタンを押した時に、後ろのほこりも叩いたことにしない
hudRoot.addEventListener("beforexrselect", (e) => {
  if ((e.target as Element).closest("button")) e.preventDefault();
});

const webxr = async (): Promise<boolean> =>
  (await navigator.xr?.isSessionSupported("immersive-ar").catch(() => false)) ?? false;
async function leaveAR(line?: string): Promise<void> {
  if (!inAR) return;
  inAR = false;
  where = ROOM.seat;
  get("leave").hidden = true;
  ar.hidden = false;
  await build(line);
}
ar.addEventListener("click", async () => {
  void audio.resume();
  inAR = true;
  ar.hidden = true;
  get("leave").hidden = false;
  try {
    await build("床を写して、1回押すと、ほこりたちを置ける。");
    const { success, error } = await element.activateAR();
    if (!success) throw error ?? new Error("ARを開けない");
  } catch (error) {
    await leaveAR(`カメラを開けません（${error instanceof Error ? error.message : error}）`);
  }
});
get("leave").addEventListener("click", arGame.leave);
element.addEventListener("ar-status", (e) => {
  const { status } = (e as CustomEvent<{ status: string }>).detail;
  if (status === "not-presenting") void leaveAR();
});

element.setAttribute("camera-target", ROOM.target.map((v) => `${v}m`).join(" "));
element.setAttribute("camera-orbit", `0deg ${ROOM.tilt}deg ${ROOM.distance}m`);
element.setAttribute("field-of-view", `${ROOM.fov}deg`);
await build();
ar.hidden = !(await webxr());
requestAnimationFrame(pageFrame);
