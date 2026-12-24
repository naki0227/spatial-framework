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
  Quaternion,
  Raycaster,
  Scene,
  Vector3,
  WebGLRenderer,
} from "three";
import { DragControls } from "three/addons/controls/DragControls.js";
import { XRButton } from "three/addons/webxr/XRButton.js";

const HOME = new Vector3(-0.25, 0.9, -0.6);
const GOAL = new Vector3(0.25, 0.803, -0.6);
const COLOR = { idle: "#e08a3c", held: "#f2c14e", placed: "#3fa66b", dropped: "#e08a3c" };

const canvas = document.querySelector<HTMLCanvasElement>("#view")!;
const status = document.querySelector<HTMLOutputElement>("#status")!;

const renderer = new WebGLRenderer({ canvas, antialias: true });
const camera = new PerspectiveCamera(50, 1, 0.01, 100);
const scene = new Scene();
scene.background = new Color("#eef1f4");
const sun = new DirectionalLight(0xffffff, 2);
sun.position.set(1, 3, 2);
scene.add(new HemisphereLight(0xffffff, 0x667788, 2), sun);

function addBox(size: [number, number, number], color: string, position: Vector3) {
  const mesh = new Mesh(new BoxGeometry(...size), new MeshStandardMaterial({ color }));
  mesh.position.copy(position);
  scene.add(mesh);
  return mesh;
}
addBox([0.9, 0.04, 0.5], "#8d99ae", new Vector3(0, 0.78, -0.6));
addBox([0.26, 0.006, 0.26], "#2b6777", GOAL);
const box = addBox([0.2, 0.2, 0.2], COLOR.idle, HOME);

// 状態
let state: keyof typeof COLOR;
const startPosition = new Vector3();
const startRotation = new Quaternion();

function become(next: typeof state) {
  state = next;
  box.material.color.set(COLOR[next]);
  status.textContent = next;
}

function grab() {
  startPosition.copy(box.position);
  startRotation.copy(box.quaternion);
  become("held");
}

function letGo(completed: boolean) {
  if (state !== "held") return;
  holder = undefined;
  scene.attach(box);
  if (completed) {
    const { x, y, z } = box.position;
    const onGoal =
      Math.abs(x - GOAL.x) < 0.1 && Math.abs(z - GOAL.z) < 0.1 && Math.abs(y - HOME.y) < 0.1;
    become(onGoal ? "placed" : "dropped");
  } else {
    box.position.copy(startPosition);
    box.quaternion.copy(startRotation);
    become("idle");
  }
}

// ページ内: 左ドラッグで移動、右ドラッグで回転
const drag = new DragControls([box], camera, canvas);
drag.addEventListener("dragstart", grab);
drag.addEventListener("dragend", () => letGo(true));
// DragControlsはpointerleaveで離した扱いにするので、パネルの上を通っても掴み続けるように捕捉する
canvas.addEventListener("pointerdown", (event) => canvas.setPointerCapture(event.pointerId));
// DragControlsは中断を区別しない。後に続くpointerleaveより先に、ここで元へ戻す
canvas.addEventListener("pointercancel", () => letGo(false));

// 没入: コントローラーか手で掴む
let holder: Object3D | undefined;
const raycaster = new Raycaster();

function reaches(controller: Object3D) {
  // 視線入力などは、選択と同時に現れるので前のフレームの行列がない
  controller.updateWorldMatrix(true, false);
  raycaster.ray.origin.setFromMatrixPosition(controller.matrixWorld);
  raycaster.ray.direction.set(0, 0, -1).transformDirection(controller.matrixWorld);
  // 箱の内側から出る光線は面に当たらないので、手が箱の中にある場合を別に見る
  return (
    new Box3().setFromObject(box).containsPoint(raycaster.ray.origin) ||
    raycaster.intersectObject(box).length > 0
  );
}

for (const controller of [renderer.xr.getController(0), renderer.xr.getController(1)]) {
  const ray = new BufferGeometry().setFromPoints([new Vector3(), new Vector3(0, 0, -1)]);
  controller.add(new Line(ray));
  scene.add(controller);
  controller.addEventListener("selectstart", () => {
    if (holder || !reaches(controller)) return;
    holder = controller;
    grab();
    controller.attach(box);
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
  drag.enabled = true;
  resetView();
});

// three.jsはXRの間カメラを頭の位置で上書きし、終わっても位置を戻さない
function resetView() {
  if (renderer.xr.isPresenting) return;
  camera.position.set(0, 1.5, 0.5);
  camera.lookAt(0, 0.85, -0.6);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight);
}
addEventListener("resize", resetView);

become("idle");
resetView();
renderer.setAnimationLoop(() => {
  // 追跡が切れると、three.jsはコントローラーごと箱を隠す
  if (holder && !holder.visible) letGo(false);
  renderer.render(scene, camera);
});
