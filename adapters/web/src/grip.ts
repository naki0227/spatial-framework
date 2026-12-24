import { constrainPose, type GrabSpec, type Pose } from "@spatial-framework/core";
import { Matrix4, Quaternion, Vector3 } from "three";

const ONE = new Vector3(1, 1, 1);

export const toMatrix = ({ p, q }: Pose): Matrix4 =>
  new Matrix4().compose(new Vector3(...p), new Quaternion(...q), ONE);

export function toPose(matrix: Matrix4): Pose {
  const p = new Vector3();
  const q = new Quaternion();
  matrix.decompose(p, q, new Vector3());
  return { p: [p.x, p.y, p.z], q: [q.x, q.y, q.z, q.w] };
}

/** 掴んだ瞬間の手と物体の位置関係を保ち、手の動きから物体の姿勢を求める。 */
export class Grip {
  readonly #start: Pose;
  readonly #offset: Matrix4;
  readonly #spec: GrabSpec;

  constructor(hand: Matrix4, object: Pose, spec: GrabSpec) {
    this.#start = object;
    this.#offset = hand.clone().invert().multiply(toMatrix(object));
    this.#spec = spec;
  }

  follow(hand: Matrix4): Pose {
    return constrainPose(this.#start, toPose(hand.clone().multiply(this.#offset)), this.#spec);
  }
}

/** 両手がほぼ重なって始まると比が発散するため、間隔が狭い間は比でなく差で広げる。 */
export const stretch = (from: number, to: number, scale: number): number =>
  clampScale(scale * (1 + (to - from) / Math.max(from, 0.1)));

/** 両手の間隔の変化を倍率にする。 */
export class Stretch {
  readonly #distance: number;
  readonly #scale: number;

  constructor(a: Vector3, b: Vector3, scale: number) {
    this.#distance = a.distanceTo(b);
    this.#scale = scale;
  }

  at(a: Vector3, b: Vector3): number {
    return stretch(this.#distance, a.distanceTo(b), this.#scale);
  }
}

export const clampScale = (scale: number): number => Math.min(10, Math.max(0.1, scale));
