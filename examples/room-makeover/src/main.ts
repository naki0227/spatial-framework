import { ThreeLiveElement } from "three-live";
import engineUrl from "three-live/sandbox-engine.min.js?url";
import { isQuickLookSupported, isSceneViewerSupported } from "three-live/xr";
import { arMover } from "./ar.ts";
import {
  type Axis,
  add,
  COLORS,
  catalog,
  INITIAL,
  type Item,
  kinds,
  type Layout,
  place,
  resize,
  restore,
  save,
} from "./layout.ts";
import { onPlane, pick, type Ray, rayAt } from "./pick.ts";
import { MARK, nameOf, sceneCode } from "./scene.ts";

// まとめて配る時は、場面のコードを動かすワーカーが読むファイルの場所を、自分で教える。
// 家具の部品はパッケージの入口（exports）に無いので、場所で指す
ThreeLiveElement.sandboxEngineSrc = new URL(engineUrl, location.href).href;
ThreeLiveElement.sandboxKitSrcs = {
  furniture: new URL(
    "../../../node_modules/three-live/dist/three-live-kit-furniture.min.js",
    import.meta.url,
  ).href,
};

const KEY = "room-makeover";
const get = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const view = get<ThreeLiveElement>("view");
const message = get("message");
const HINT = "家具は押さえて動かす。ほかの所で見る向きが変わる";

let layout: Layout = restore(localStorage.getItem(KEY)) ?? INITIAL;
let selected: number | undefined;
const past: Layout[] = [];
/** ARを開いている間と、その準備の間は、ページ側で組み直さない */
let inAR = false;

const current = (): Item | undefined => layout.items.find((i) => i.id === selected);

// 組み直しは重いので、重ねて頼まれたら最後の1回だけ行う
let wanted = 0;
let running: Promise<void> = Promise.resolve();
function rebuild(forAR = false): Promise<void> {
  const turn = ++wanted;
  running = running.then(async () => {
    if (turn !== wanted) return;
    await view.executeScript(sceneCode(layout, forAR));
    document.body.dataset.built = String(turn);
    highlight();
  });
  return running;
}

/**
 * 選んだ家具の下に印を置く。three-liveの `selected-meshes` は、家具を塗りつぶすので、
 * 選んだ布や木の色が見えなくなる。
 */
function highlight(item = current()): void {
  const t = view.viewer?.meshes.find((m) => m.name === MARK)?.transform;
  if (!t) return;
  if (!item) {
    t[13] = -0.02;
    return;
  }
  const a = (item.turn * Math.PI) / 180;
  const [w, d] = [item.size.w / 100 + 0.14, item.size.d / 100 + 0.14];
  [t[0], t[2], t[8], t[10]] = [Math.cos(a) * w, -Math.sin(a) * w, Math.sin(a) * d, Math.cos(a) * d];
  [t[12], t[13], t[14]] = [item.x / 100, 0.003, item.z / 100];
}

function render(): void {
  const item = current();
  get<HTMLFieldSetElement>("item").disabled = item === undefined;
  if (item) {
    get("name").textContent = catalog[item.kind].label;
    const range: Partial<Record<Axis, readonly [number, number]>> = catalog[item.kind].range;
    for (const axis of ["w", "d", "h"] as const) {
      const input = get<HTMLInputElement>(axis);
      const r = range[axis];
      (input.parentElement as HTMLElement).hidden = !r;
      if (r) [input.min, input.max] = r.map(String) as [string, string];
      input.value = String(item.size[axis]);
    }
  }
  get<HTMLInputElement>("room-w").value = String(layout.room.w);
  get<HTMLInputElement>("room-d").value = String(layout.room.d);
  get<HTMLButtonElement>("undo").disabled = past.length === 0;
  document.body.dataset.layout = save(layout);
}

function commit(next: Layout, moved = false): void {
  if (save(next) !== save(layout)) {
    past.push(layout);
    layout = next;
    try {
      localStorage.setItem(KEY, save(layout));
    } catch {
      message.textContent = "このブラウザでは、配置を残せません";
    }
    if (!moved) void rebuild();
  }
  render();
}

/** 組み直さずに、描いた物だけを動かす。 */
function show(item: Item): void {
  const { id, x, z } = item;
  if (id === selected) highlight(item);
  const mesh = view.viewer?.meshes.find((m) => m.name === nameOf(id));
  if (!mesh) return;
  mesh.transform[12] = x / 100;
  mesh.transform[14] = z / 100;
}

function rayOf(e: PointerEvent): Ray {
  const box = view.getBoundingClientRect();
  const { theta, phi, radius } = view.getCameraOrbit();
  const { x, y, z } = view.getCameraTarget();
  return rayAt(
    { theta, phi, radius, target: [x, y, z], fov: view.getFieldOfView() },
    ((e.clientX - box.left) / box.width) * 2 - 1,
    1 - ((e.clientY - box.top) / box.height) * 2,
    box.width / box.height,
  );
}

// three-liveのカメラ操作より先に受け取り、家具を押さえた時だけ、そちらへ渡さない
let drag: { pointer: number; y: number; dx: number; dz: number; item: Item } | undefined;
const stage = get("stage");
stage.addEventListener(
  "pointerdown",
  (e) => {
    if (inAR || drag || e.button !== 0) return;
    const ray = rayOf(e);
    if (!e.isPrimary) return;
    const hit = pick(layout.items, ray);
    selected = hit?.item.id;
    highlight();
    render();
    const at = hit && onPlane(ray, hit.y);
    if (!hit || !at) return;
    e.stopPropagation();
    stage.setPointerCapture(e.pointerId);
    const { item, y } = hit;
    drag = { pointer: e.pointerId, y, dx: item.x - at.x, dz: item.z - at.z, item };
  },
  { capture: true },
);
stage.addEventListener(
  "pointermove",
  (e) => {
    if (e.pointerId !== drag?.pointer) return;
    e.stopPropagation();
    const at = onPlane(rayOf(e), drag.y);
    if (!at) return;
    const next = place(layout, { ...drag.item, x: at.x + drag.dx, z: at.z + drag.dz });
    const item = next.items.find((i) => i.id === drag?.item.id);
    if (!item) return;
    drag.item = item;
    show(item);
  },
  { capture: true },
);
const drop = (e: PointerEvent, keep: boolean): void => {
  if (e.pointerId !== drag?.pointer) return;
  e.stopPropagation();
  const { item } = drag;
  drag = undefined;
  const before = current();
  if (keep) commit(place(layout, item), true);
  else if (before) show(before);
};
stage.addEventListener("pointerup", (e) => drop(e, true), { capture: true });
stage.addEventListener("pointercancel", (e) => drop(e, false), { capture: true });

for (const kind of kinds) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = `＋${catalog[kind].label}`;
  button.addEventListener("click", () => {
    const next = add(layout, kind);
    if (!next) {
      message.textContent = "これ以上は置けません。どれかを片づけてください";
      return;
    }
    selected = next.id;
    commit(next.layout);
  });
  get("add").append(button);
}

const edit = (change: (item: Item) => Item) => () => {
  const item = current();
  if (item) commit(place(layout, change(item)));
};
get("left").addEventListener(
  "click",
  edit((i) => ({ ...i, turn: i.turn + 15 })),
);
get("right").addEventListener(
  "click",
  edit((i) => ({ ...i, turn: i.turn - 15 })),
);
get("color").addEventListener(
  "click",
  edit((i) => ({ ...i, color: (i.color + 1) % COLORS })),
);
for (const axis of ["w", "d", "h"] as const) {
  const input = get<HTMLInputElement>(axis);
  input.addEventListener("change", () => {
    const value = input.valueAsNumber;
    if (Number.isFinite(value)) edit((i) => ({ ...i, size: { ...i.size, [axis]: value } }))();
    else render();
  });
}
get("remove").addEventListener("click", () => {
  const items = layout.items.filter((i) => i.id !== selected);
  selected = undefined;
  commit({ ...layout, items });
});
get("undo").addEventListener("click", () => {
  const before = past.pop();
  if (!before) return;
  layout = before;
  localStorage.setItem(KEY, save(layout));
  if (!current()) selected = undefined;
  render();
  void rebuild();
});
for (const axis of ["w", "d"] as const) {
  const input = get<HTMLInputElement>(`room-${axis}`);
  input.addEventListener("change", () => {
    const value = input.valueAsNumber;
    if (Number.isFinite(value)) commit(resize(layout, { ...layout.room, [axis]: value }));
    else render();
  });
}

const ar = get<HTMLButtonElement>("ar");
let arLayout: Layout | undefined;
ThreeLiveElement.registerPlugin(
  arMover({
    active: () => inAR,
    items: () => arLayout?.items ?? [],
    move: ({ id }, x, z) => {
      const item = arLayout?.items.find((i) => i.id === id);
      if (!arLayout || !item) return;
      // 部屋の外へも出せる。本物の部屋の広さは、入力した数字と違うことがある
      const next = { ...item, x: Math.round(x), z: Math.round(z) };
      arLayout = { ...arLayout, items: arLayout.items.map((i) => (i.id === id ? next : i)) };
      show(next);
      document.body.dataset.arItems = JSON.stringify(arLayout.items);
    },
  }),
);
/** ARで動かした配置を、ページの表示へ戻す。部屋の外へ出した物は、部屋の端に戻る。 */
async function leaveAR(): Promise<void> {
  if (!inAR) return;
  inAR = false;
  const moved = arLayout;
  arLayout = undefined;
  if (moved) commit(resize(moved, moved.room), true);
  await rebuild();
}
/** 対応していない端末でthree-liveのARを呼ぶと、立体のファイルの保存になる。先に見分ける。 */
async function canAR(): Promise<boolean> {
  if (isQuickLookSupported() || isSceneViewerSupported()) return true;
  return (await navigator.xr?.isSessionSupported("immersive-ar").catch(() => false)) ?? false;
}
ar.addEventListener("click", async () => {
  if (!(await canAR())) {
    message.textContent = "この端末では使えません。スマホでこのページを開いてください";
    return;
  }
  ar.disabled = true;
  inAR = true;
  arLayout = layout;
  message.textContent = "床を写して、画面を1回たたくと置けます";
  try {
    await rebuild(true);
    const { success, error, mode } = await view.activateAR();
    if (!success) throw error ?? new Error("ARを開けない");
    message.textContent = HINT;
    // iPhoneの表示（Quick Look）などは、別のアプリが開くので、閉じた知らせが来ない
    if (mode !== "webxr") await leaveAR();
  } catch (error) {
    message.textContent = `この端末では、カメラで置けません（${error instanceof Error ? error.message : error}）`;
    await leaveAR();
  }
  ar.disabled = false;
});
view.addEventListener("ar-status", (e) => {
  const { status } = (e as CustomEvent<{ status: string }>).detail;
  if (status === "not-presenting") void leaveAR();
});

render();
await rebuild();
ar.disabled = false;
message.textContent = HINT;
