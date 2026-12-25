import {
  Box3,
  BoxGeometry,
  BufferGeometry,
  Color,
  DirectionalLight,
  HemisphereLight,
  Line,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  PerspectiveCamera,
  Plane,
  Raycaster,
  Scene,
  Vector3,
  WebGLRenderer,
} from "three";
import { DragControls } from "three/addons/controls/DragControls.js";
import { XRButton } from "three/addons/webxr/XRButton.js";
import {
  catalog,
  FLOOR,
  findSpace,
  fits,
  INITIAL,
  type Item,
  positionOf,
  ROOM,
  restore,
  save,
  sizeOf,
  snap,
  turn,
} from "./layout";

const canvas = document.querySelector<HTMLCanvasElement>("#view")!;
const message = document.querySelector<HTMLElement>("#message")!;
const undo = document.querySelector<HTMLButtonElement>("#undo")!;
const redo = document.querySelector<HTMLButtonElement>("#redo")!;
const turnButton = document.querySelector<HTMLButtonElement>("#turn")!;
const removeButton = document.querySelector<HTMLButtonElement>("#remove")!;

const renderer = new WebGLRenderer({ canvas, antialias: true });
const camera = new PerspectiveCamera(50, 1, 0.01, 100);
const scene = new Scene();
scene.background = new Color("#eef1f4");
const sun = new DirectionalLight(0xffffff, 2);
sun.position.set(1, 3, 2);
scene.add(new HemisphereLight(0xffffff, 0x667788, 2), sun);

function addBox(size: readonly [number, number, number], color: string, position: readonly [number, number, number]) {
  const mesh = new Mesh(new BoxGeometry(...size), new MeshStandardMaterial({ color }));
  mesh.position.set(...position);
  scene.add(mesh);
  return mesh;
}
addBox([ROOM[0], 0.02, ROOM[1]], "#d9d2c5", [0, FLOOR - 0.01, -0.6]);

// 状態
let history = [restore(localStorage.getItem("room")) ?? INITIAL];
let at = 0;
const current = () => history[at];
let nextId = Math.max(-1, ...current().map(({ id }) => id)) + 1;
let selected = -1; // 最後に掴むか足した家具
const target = () => current().find(({ id }) => id === selected);
const meshes = new Map<number, Mesh>();
const furniture: Mesh[] = [];
let held: Mesh | undefined;

function show(item: Item) {
  const mesh = addBox(sizeOf(item), catalog[item.kind].color, positionOf(item));
  mesh.userData.item = item.id;
  meshes.set(item.id, mesh);
  furniture.push(mesh);
}

function hide(id: number, mesh: Mesh) {
  scene.remove(mesh);
  mesh.geometry.dispose();
  (mesh.material as MeshStandardMaterial).dispose();
  meshes.delete(id);
  furniture.splice(furniture.indexOf(mesh), 1);
}

/** 表示を今の配置に合わせる。 */
function sync() {
  for (const [id, mesh] of meshes) if (!current().some((item) => item.id === id)) hide(id, mesh);
  for (const item of current()) {
    if (!meshes.has(item.id)) show(item);
    const mesh = meshes.get(item.id)!;
    mesh.position.set(...positionOf(item));
    mesh.rotation.y = item.turned ? Math.PI / 2 : 0;
  }
}

function tell(text: string) {
  const item = target();
  message.textContent = text || (item ? `選択中: ${catalog[item.kind].label}` : "");
  localStorage.setItem("room", save(current()));
  document.body.dataset.layout = JSON.stringify(current());
  undo.disabled = at === 0;
  redo.disabled = at === history.length - 1;
  turnButton.disabled = removeButton.disabled = !item;
}

function commit(items: readonly Item[]) {
  history = [...history.slice(0, ++at), items];
  sync();
  tell("");
}

function go(to: number) {
  // 掴んでいる物の位置を、横から変えない
  if (!history[to] || held) return;
  at = to;
  sync();
  tell("");
}
undo.onclick = () => go(at - 1);
redo.onclick = () => go(at + 1);

for (const [name, { label }] of Object.entries(catalog)) {
  const add = document.createElement("button");
  add.type = "button";
  add.textContent = `${label}を足す`;
  add.onclick = () => {
    if (held) return;
    const item = findSpace(current(), nextId, name as Item["kind"]);
    if (!item) return tell("置く場所がありません");
    nextId++;
    selected = item.id;
    commit([...current(), item]);
  };
  document.querySelector("#catalog")!.append(add);
}
removeButton.onclick = () => {
  const item = target();
  if (item && !held) commit(current().filter((other) => other !== item));
};
turnButton.onclick = () => {
  const item = target();
  if (!item || held) return;
  const turned = turn(item);
  if (!fits(current(), turned)) return tell("ここでは回せません");
  commit(current().map((other) => (other === item ? turned : other)));
};

function letGo(completed: boolean) {
  if (!held) return;
  const mesh = held;
  held = undefined;
  holder = undefined;
  const before = current().find(({ id }) => id === mesh.userData.item)!;
  const after = completed ? snap(before, mesh.position.x, mesh.position.z) : before;
  const free = fits(current(), after);
  if (free && (after.col !== before.col || after.row !== before.row)) {
    commit(current().map((item) => (item.id === after.id ? after : item)));
    return;
  }
  sync();
  tell(free ? "" : "そこには置けません");
}

// ページ内: ドラッグで床の上を動かす
const drag = new DragControls(furniture, camera, canvas);
drag.mouseButtons.RIGHT = null;
// DragControlsは画面に平行な面の上で動かすので、掴んだ点を通る床に平行な面で計算し直す
const floor = new Plane(new Vector3(0, 1, 0));
const pointer = new Vector3();
const dragOffset = new Vector3();
drag.addEventListener("dragstart", ({ object }) => {
  held = object as Mesh;
  selected = object.userData.item;
  pointer.copy(drag.raycaster.intersectObject(object)[0].point);
  floor.constant = -pointer.y;
  dragOffset.subVectors(object.position, pointer);
});
drag.addEventListener("drag", ({ object }) => {
  if (drag.raycaster.ray.intersectPlane(floor, pointer)) {
    object.position.addVectors(pointer, dragOffset);
  }
});
drag.addEventListener("dragend", () => letGo(true));
// DragControlsはpointerleaveで離した扱いにするので、パネルの上を通っても掴み続けるように捕捉する
canvas.addEventListener("pointerdown", (event) => canvas.setPointerCapture(event.pointerId));
// DragControlsは中断を区別しない。後に続くpointerleaveより先に、ここで元へ戻す
canvas.addEventListener("pointercancel", () => letGo(false));

// 没入: コントローラーか手で掴む
let holder: Object3D | undefined;
const holdPoint = new Vector3();
const raycaster = new Raycaster();

function reached(controller: Object3D): Mesh | undefined {
  // 視線入力などは、選択と同時に現れるので前のフレームの行列がない
  controller.updateWorldMatrix(true, false);
  raycaster.ray.origin.setFromMatrixPosition(controller.matrixWorld);
  raycaster.ray.direction.set(0, 0, -1).transformDirection(controller.matrixWorld);
  // 箱の内側から出る光線は面に当たらないので、手が箱の中にある場合を別に見る
  const inside = furniture.find((m) => new Box3().setFromObject(m).containsPoint(raycaster.ray.origin));
  return inside ?? (raycaster.intersectObjects(furniture)[0]?.object as Mesh | undefined);
}

for (const controller of [renderer.xr.getController(0), renderer.xr.getController(1)]) {
  const ray = new BufferGeometry().setFromPoints([new Vector3(), new Vector3(0, 0, -1)]);
  controller.add(new Line(ray));
  scene.add(controller);
  controller.addEventListener("selectstart", () => {
    const mesh = held ? undefined : reached(controller);
    if (!mesh) return;
    held = mesh;
    selected = mesh.userData.item;
    holder = controller;
    controller.worldToLocal(holdPoint.copy(mesh.position));
  });
  // selectは正常に離したときだけ、selectendより先に届く
  controller.addEventListener("select", () => {
    if (holder === controller) letGo(true);
  });
  for (const type of ["selectend", "disconnected"] as const) {
    controller.addEventListener(type, () => {
      if (holder === controller) letGo(false);
    });
  }
}

document.body.append(XRButton.createButton(renderer));
renderer.xr.enabled = true;
renderer.xr.addEventListener("sessionstart", () => {
  drag.enabled = false;
});
renderer.xr.addEventListener("sessionend", () => {
  letGo(false);
  drag.enabled = true;
  resetView();
});

// three.jsはXRの間カメラを頭の位置で上書きし、終わっても位置を戻さない
function resetView() {
  if (renderer.xr.isPresenting) return;
  camera.position.set(0, 1.5, 0.4);
  camera.lookAt(0, 0.8, -0.6);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight);
}
addEventListener("resize", resetView);

sync();
tell("");
resetView();
renderer.setAnimationLoop(() => {
  // 追跡が切れると、three.jsはコントローラーごと隠す
  if (holder && !holder.visible) letGo(false);
  if (held && holder) {
    held.position.copy(holder.localToWorld(holdPoint.clone())).setY(held.position.y);
  }
  renderer.render(scene, camera);
});
