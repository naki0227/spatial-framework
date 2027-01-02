import type { Item } from "./layout.ts";

export type Vec3 = readonly [number, number, number];
export interface Ray {
  readonly from: Vec3;
  readonly dir: Vec3;
}
export interface Camera {
  /** ラジアン。three-liveの `getCameraOrbit()` と同じ向き */
  readonly theta: number;
  readonly phi: number;
  readonly radius: number;
  readonly target: Vec3;
  /** 縦の視野角（度） */
  readonly fov: number;
}

/** 画面の位置（-1〜1、上が正）から、部屋へ伸びる線を作る。 */
export function rayAt(camera: Camera, x: number, y: number, aspect: number): Ray {
  const { theta, phi, radius, target } = camera;
  const back: Vec3 = [
    Math.sin(phi) * Math.sin(theta),
    Math.cos(phi),
    Math.sin(phi) * Math.cos(theta),
  ];
  const right: Vec3 = [Math.cos(theta), 0, -Math.sin(theta)];
  const up: Vec3 = [
    -Math.cos(phi) * Math.sin(theta),
    Math.sin(phi),
    -Math.cos(phi) * Math.cos(theta),
  ];
  const t = Math.tan((camera.fov * Math.PI) / 360);
  const mix = (i: 0 | 1 | 2) => right[i] * x * t * aspect + up[i] * y * t - back[i];
  const at = (i: 0 | 1 | 2) => target[i] + back[i] * radius;
  return { from: [at(0), at(1), at(2)], dir: [mix(0), mix(1), mix(2)] };
}

/** 線が、高さy（メートル）の水平な面に当たる所。cmで返す。 */
export function onPlane({ from, dir }: Ray, y: number): { x: number; z: number } | undefined {
  const t = (y - from[1]) / dir[1];
  if (!Number.isFinite(t) || t <= 0) return undefined;
  return { x: (from[0] + dir[0] * t) * 100, z: (from[2] + dir[2] * t) * 100 };
}

/** 線が最初に当たる家具と、当たった高さ（メートル）。家具は、囲む箱として扱う。 */
export function pick(items: readonly Item[], ray: Ray): { item: Item; y: number } | undefined {
  let best: { item: Item; t: number } | undefined;
  for (const item of items) {
    const a = (item.turn * Math.PI) / 180;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const local = (x: number, z: number): [number, number] => [x * c - z * s, x * s + z * c];
    const [fx, fz] = local(ray.from[0] - item.x / 100, ray.from[2] - item.z / 100);
    const [dx, dz] = local(ray.dir[0], ray.dir[2]);
    const [w, d, h] = [item.size.w / 200, item.size.d / 200, item.size.h / 100];
    let [near, far] = [0, Number.POSITIVE_INFINITY];
    for (const [f, v, min, max] of [
      [fx, dx, -w, w],
      [ray.from[1], ray.dir[1], 0, h],
      [fz, dz, -d, d],
    ] as const) {
      const [t1, t2] = [(min - f) / v, (max - f) / v];
      near = Math.max(near, Math.min(t1, t2));
      far = Math.min(far, Math.max(t1, t2));
    }
    if (near <= far && (!best || near < best.t)) best = { item, t: near };
  }
  return best && { item: best.item, y: ray.from[1] + ray.dir[1] * best.t };
}
