import { Box3, Matrix4, type Object3D, Raycaster, type Vector2, Vector3 } from "three";
import { Grip, Stretch } from "./grip.ts";
import type { Body, Scene3D } from "./scene.ts";

/** 近くの物体を直接つまむとみなす、手から物体の表面までの距離 (m) */
const NEAR = 0.05;

interface Hold {
  readonly body: Body;
  readonly grip: Grip;
  second?: { source: XRInputSource; stretch: Stretch };
}

/** 光線で押せる板 */
export interface PressTarget {
  readonly mesh: Object3D;
  at(uv: Vector2): string | undefined;
  hover(ids: readonly string[]): void;
  press(id: string): void;
}

/**
 * WebXRの入力で掴む。
 * visionOSのように「つまんだ間だけ現れる入力源」も、常に見えるコントローラーも、
 * selectstartからselectendまでだけを見るので同じ手順で扱える。
 */
export class XRGrab {
  readonly #stage: Scene3D;
  readonly #space: () => XRReferenceSpace | null;
  readonly #holds = new Map<XRInputSource, Hold>();
  readonly #selected = new WeakSet<XRInputSource>();
  readonly #presses = new Map<XRInputSource, string>();
  readonly #session: XRSession;
  readonly #panel: PressTarget | undefined;

  constructor(
    stage: Scene3D,
    session: XRSession,
    space: () => XRReferenceSpace | null,
    panel?: PressTarget,
  ) {
    this.#stage = stage;
    this.#session = session;
    this.#panel = panel;
    this.#space = space;
    session.addEventListener("selectstart", (event) => this.#start(event));
    session.addEventListener("select", ({ frame, inputSource }) => {
      this.#selected.add(inputSource);
      // 押した時と同じボタンの上で離した時だけ、押したとみなす
      const id = this.#presses.get(inputSource);
      if (id !== undefined && id === this.#button(frame, inputSource)) panel?.press(id);
    });
    session.addEventListener("selectend", (event) => this.#end(event, session));
  }

  /** 毎フレーム呼ぶ。姿勢が取れないフレームは直前の位置を保つ。 */
  update(frame: XRFrame): void {
    this.#hover(frame);
    for (const [source, { body, grip, second }] of this.#holds) {
      if (!body.held) {
        this.#holds.delete(source);
        continue;
      }
      const hand = this.#hand(frame, source);
      if (!hand) continue;
      const other = second && this.#hand(frame, second.source);
      const scale = other ? second.stretch.at(position(hand), position(other)) : body.scale;
      this.#stage.moved(body, grip.follow(hand), scale);
    }
  }

  endAll(): void {
    for (const { body } of this.#holds.values()) this.#stage.finished(body, "cancelled");
    this.#holds.clear();
  }

  #start({ frame, inputSource }: XRInputSourceEvent): void {
    this.#selected.delete(inputSource);
    this.#presses.delete(inputSource);
    const hand = this.#hand(frame, inputSource);
    const body = hand && this.#find(frame, inputSource, hand);
    if (!body) {
      const id = this.#button(frame, inputSource);
      if (id !== undefined) this.#presses.set(inputSource, id);
      return;
    }
    if (!body.held) {
      this.#holds.set(inputSource, { body, grip: new Grip(hand, body.pose, body.grab ?? {}) });
      this.#stage.began(body);
      return;
    }
    // 2つ目の手は、拡縮を許した物体でだけ意味を持つ
    if (!body.grab?.scale) return;
    for (const [source, hold] of this.#holds) {
      const first = hold.body === body && !hold.second && this.#hand(frame, source);
      if (!first) continue;
      const stretch = new Stretch(position(first), position(hand), body.scale);
      hold.second = { source: inputSource, stretch };
    }
  }

  #end({ frame, inputSource: source }: XRInputSourceEvent, session: XRSession): void {
    for (const hold of this.#holds.values()) if (hold.second?.source === source) delete hold.second;
    const hold = this.#holds.get(source);
    if (!hold) return;
    this.#holds.delete(source);
    // もう一方の手が残っていれば、その手で掴み続ける
    const { body, second } = hold;
    const other = second && this.#hand(frame, second.source);
    if (other) {
      this.#holds.set(second.source, { body, grip: new Grip(other, body.pose, body.grab ?? {}) });
      return;
    }
    // 仕様上、正常に離したときだけselectendの前にselectが届く
    const tracked = [...session.inputSources].includes(source);
    const reason = this.#selected.has(source) ? "released" : tracked ? "cancelled" : "lost";
    this.#stage.finished(body, reason);
  }

  #hand(frame: XRFrame, source: XRInputSource): Matrix4 | undefined {
    return this.#matrix(frame, source.gripSpace ?? source.targetRaySpace);
  }

  #matrix(frame: XRFrame, space: XRSpace): Matrix4 | undefined {
    const base = this.#space();
    const pose = base && frame.getPose(space, base);
    return pose ? new Matrix4().fromArray(pose.transform.matrix) : undefined;
  }

  #find(frame: XRFrame, source: XRInputSource, hand: Matrix4): Body | undefined {
    if (source.gripSpace) {
      const near = this.#nearest(position(hand));
      if (near) return near;
    }
    const ray = this.#ray(frame, source);
    return ray && this.#stage.pick(ray)?.body;
  }

  #ray(frame: XRFrame, source: XRInputSource): Raycaster | undefined {
    const aim = this.#matrix(frame, source.targetRaySpace);
    if (!aim) return undefined;
    return new Raycaster(position(aim), new Vector3(0, 0, -1).transformDirection(aim));
  }

  /** 狙っている板のボタン */
  #button(frame: XRFrame, source: XRInputSource): string | undefined {
    const ray = this.#panel && this.#ray(frame, source);
    const hit = ray && this.#stage.hit(ray);
    return hit?.uv && hit.object === this.#panel?.mesh ? this.#panel.at(hit.uv) : undefined;
  }

  /** 光線は表示していないので、狙っているボタンの色を変えて知らせる。 */
  #hover(frame: XRFrame): void {
    if (!this.#panel) return;
    const ids = [...this.#session.inputSources]
      .filter((source) => source.targetRayMode === "tracked-pointer" && !this.#holds.has(source))
      .map((source) => this.#button(frame, source));
    this.#panel.hover(ids.filter((id) => id !== undefined));
  }

  #nearest(point: Vector3): Body | undefined {
    let best: Body | undefined;
    let distance = NEAR;
    for (const body of this.#stage.bodies.values()) {
      if (!body.grab) continue;
      const d = new Box3().setFromObject(body.node).distanceToPoint(point);
      if (d < distance) [best, distance] = [body, d];
    }
    return best;
  }
}

const position = (matrix: Matrix4): Vector3 => new Vector3().setFromMatrixPosition(matrix);
