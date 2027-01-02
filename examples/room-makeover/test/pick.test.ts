import { PerspectiveCamera, Vector3 } from "three";
import { expect, test } from "vitest";
import { toRoom } from "../src/ar.ts";
import { catalog, type Item } from "../src/layout.ts";
import { onPlane, pick, type Ray, rayAt } from "../src/pick.ts";

const item = (id: number, over: Partial<Item> = {}): Item => ({
  id,
  kind: "sofa",
  size: catalog.sofa.size,
  x: 0,
  z: 0,
  turn: 0,
  color: 0,
  ...over,
});
const down = (x: number, z: number): Ray => ({ from: [x, 3, z], dir: [0, -1, 0] });

test("画面の位置から伸びる線が、three.jsのカメラと同じ向きになる", () => {
  const [theta, phi, radius, fov, aspect] = [0.7, 1.1, 5, 40, 0.6];
  const camera = new PerspectiveCamera(fov, aspect);
  camera.position.setFromSphericalCoords(radius, phi, theta).add(new Vector3(1, 0.5, -2));
  camera.lookAt(1, 0.5, -2);
  camera.updateMatrixWorld();
  const ray = rayAt({ theta, phi, radius, target: [1, 0.5, -2], fov }, 0.3, -0.8, aspect);
  const want = new Vector3(0.3, -0.8, 0.5).unproject(camera).sub(camera.position).normalize();
  expect(new Vector3(...ray.dir).normalize().distanceTo(want)).toBeLessThan(1e-6);
  expect(new Vector3(...ray.from).distanceTo(camera.position)).toBeLessThan(1e-6);
});

test("手前の家具を選び、外れれば何も選ばない", () => {
  const items = [item(0), item(1, { kind: "table", size: { w: 100, d: 50, h: 40 }, z: 150 })];
  const ray: Ray = { from: [0, 0.3, 5], dir: [0, 0, -1] };
  expect(pick(items, ray)?.item.id).toBe(1);
  expect(pick(items, { ...ray, dir: [0, 0, 1] })).toBeUndefined();
  const top = pick(items, down(0, 0));
  expect(top?.item.id).toBe(0);
  expect(top?.y).toBeCloseTo(0.8);
  expect(pick(items, down(2, 0))).toBeUndefined();
});

test("回した家具は、three.jsと同じ左回りの向きで当たりを見る", () => {
  const turned = [item(0, { turn: 30 })];
  const end = new Vector3(0.9, 0, 0).applyAxisAngle(new Vector3(0, 1, 0), Math.PI / 6);
  expect(pick(turned, down(end.x, end.z))).toBeDefined();
  expect(pick(turned, down(end.x, -end.z))).toBeUndefined();
});

test("床に当たらない線は、場所を返さない", () => {
  expect(onPlane(down(1, -0.5), 0)).toEqual({ x: 100, z: -50 });
  expect(onPlane({ from: [0, 1, 0], dir: [0, 1, 0] }, 0)).toBeUndefined();
  expect(onPlane({ from: [0, 1, 0], dir: [1, 0, 0] }, 0)).toBeUndefined();
});

test("ARで部屋を回し、縮めて置いても、現実の線が部屋の中の同じ所を指す", () => {
  const [c, s, k] = [Math.cos(0.6) * 0.5, Math.sin(0.6) * 0.5, 0.5];
  const root = [c, 0, -s, 0, 0, k, 0, 0, s, 0, c, 0, 2, -1, -3, 1];
  const world = (x: number, y: number, z: number): [number, number, number] => [
    c * x + s * z + 2,
    k * y - 1,
    -s * x + c * z - 3,
  ];
  const [from, to] = [world(1, 2, 3), world(0.5, 0, -1)];
  const ray = toRoom(root, { from, dir: [to[0] - from[0], to[1] - from[1], to[2] - from[2]] });
  const at = onPlane(ray, 0);
  expect(at?.x).toBeCloseTo(50);
  expect(at?.z).toBeCloseTo(-100);
});
