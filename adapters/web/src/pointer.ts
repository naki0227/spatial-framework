import { Matrix4, Plane, Raycaster, Vector2, Vector3 } from "three";
import { clampScale, Grip } from "./grip.ts";
import type { Body, Scene3D } from "./scene.ts";

/** ページ内の表示で、マウス・タッチ・ペンによって掴む。 */
export function attachPointer(stage: Scene3D, canvas: HTMLCanvasElement): () => void {
  const ray = new Raycaster();
  let drag: { pointer: number; body: Body; plane: Plane; grip: Grip } | undefined;

  const aim = (event: PointerEvent): void => {
    const box = canvas.getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * 2 - 1;
    const y = 1 - ((event.clientY - box.top) / box.height) * 2;
    ray.setFromCamera(new Vector2(x, y), stage.camera);
  };
  const handAt = (point: Vector3) => new Matrix4().makeTranslation(point);

  const down = (event: PointerEvent): void => {
    if (drag || !event.isPrimary || event.button !== 0) return;
    aim(event);
    const hit = stage.pick(ray);
    if (!hit) return;
    const { body, point } = hit;
    const spec = body.grab ?? {};
    const facing = stage.camera.getWorldDirection(new Vector3());
    // 面の制約があれば、その面の上をなぞる。視線と面がほぼ平行だと交点が飛ぶので、画面に正対する面を使う
    const normal = new Vector3(...(spec.constrain?.direction ?? [0, 0, 0])).normalize();
    const along =
      spec.constrain?.shape === "plane" && Math.abs(normal.dot(ray.ray.direction)) > 0.1;
    const plane = new Plane().setFromNormalAndCoplanarPoint(along ? normal : facing, point);
    drag = {
      pointer: event.pointerId,
      body,
      plane,
      grip: new Grip(handAt(point), body.pose, spec),
    };
    canvas.setPointerCapture(event.pointerId);
    event.preventDefault();
    stage.began(body);
  };

  const move = (event: PointerEvent): void => {
    if (drag?.pointer !== event.pointerId) return;
    if (!drag.body.held) {
      drag = undefined;
      return;
    }
    aim(event);
    const point = ray.ray.intersectPlane(drag.plane, new Vector3());
    if (point) stage.moved(drag.body, drag.grip.follow(handAt(point)));
  };

  const finish = (reason: "released" | "cancelled") => (event: PointerEvent) => {
    if (drag?.pointer !== event.pointerId) return;
    const { body } = drag;
    drag = undefined;
    stage.finished(body, reason);
  };

  // 1本指・マウスには「両手」がないため、拡縮はホイールで代わりに行う
  const wheel = (event: WheelEvent): void => {
    if (!drag?.body.held || !drag.body.grab?.scale) return;
    event.preventDefault();
    const { body } = drag;
    stage.moved(body, body.pose, clampScale(body.scale * Math.exp(-event.deltaY / 500)));
  };

  const up = finish("released");
  const cancel = finish("cancelled");
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", cancel);
  canvas.addEventListener("wheel", wheel, { passive: false });
  return () => {
    canvas.removeEventListener("pointerdown", down);
    canvas.removeEventListener("pointermove", move);
    canvas.removeEventListener("pointerup", up);
    canvas.removeEventListener("pointercancel", cancel);
    canvas.removeEventListener("wheel", wheel);
  };
}
