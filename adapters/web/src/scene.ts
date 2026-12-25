import type {
  Diagnostic,
  GrabEnd,
  GrabSpec,
  HostEvent,
  Pose,
  Visual,
} from "@spatial-framework/core";
import {
  BoxGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  type Intersection,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  PerspectiveCamera,
  type Raycaster,
  Scene,
  type Vector3,
} from "three";

export interface Body {
  readonly id: string;
  readonly node: Group;
  pose: Pose;
  scale: number;
  grab: GrabSpec | undefined;
  held: boolean;
}

/** 1つのPresentationの中身。描画の種類（ページ内 / WebXR）を知らない。 */
export class Scene3D {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(50, 1, 0.01, 100);
  readonly bodies = new Map<string, Body>();
  readonly #emit: (event: HostEvent) => void;

  constructor(emit: (event: HostEvent) => void) {
    this.#emit = emit;
    const sun = new DirectionalLight(0xffffff, 2);
    sun.position.set(1, 3, 2);
    this.scene.add(new HemisphereLight(0xffffff, 0x667788, 2), sun);
  }

  create(id: string, pose: Pose, scale: number, visual: Visual): void {
    const node = new Group();
    const body: Body = { id, node, pose, scale, grab: undefined, held: false };
    this.bodies.set(id, body);
    this.scene.add(node);
    this.place(body, pose, scale);
    if (visual.kind === "box") {
      const material = new MeshStandardMaterial({ color: visual.color });
      node.add(new Mesh(new BoxGeometry(...visual.size), material));
    } else {
      void this.#load(body, visual.uri);
    }
  }

  async #load(body: Body, uri: string): Promise<void> {
    try {
      const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
      const { scene } = await new GLTFLoader().loadAsync(uri);
      if (this.bodies.get(body.id) === body) body.node.add(scene);
      else dispose(scene);
    } catch (error) {
      const diagnostic: Diagnostic = {
        code: "ASSET_FAILED",
        severity: "error",
        message: `${uri}: ${error instanceof Error ? error.message : String(error)}`,
        target: body.id,
      };
      this.#emit({ type: "diagnostic", diagnostic });
    }
  }

  place(body: Body, pose: Pose, scale: number): void {
    body.pose = pose;
    body.scale = scale;
    body.node.position.set(...pose.p);
    body.node.quaternion.set(...pose.q);
    body.node.scale.setScalar(scale);
    body.node.updateMatrixWorld(true);
  }

  color(body: Body, color: string): void {
    body.node.traverse((node) => {
      if (node instanceof Mesh && node.material instanceof MeshStandardMaterial) {
        node.material.color.set(color);
      }
    });
  }

  remove(body: Body): void {
    this.bodies.delete(body.id);
    body.held = false;
    this.scene.remove(body.node);
    dispose(body.node);
  }

  clear(): void {
    for (const body of [...this.bodies.values()]) this.remove(body);
  }

  /** 最も手前にある、掴める物体。掴めない物体に遮られていれば何も返さない。 */
  pick(ray: Raycaster): { body: Body; point: Vector3 } | undefined {
    const hit = this.hit(ray);
    const body = hit && this.#owner(hit.object);
    return hit && body?.grab ? { body, point: hit.point } : undefined;
  }

  /** 物体と板のうち、最も手前で当たったもの */
  hit(ray: Raycaster): Intersection | undefined {
    // 追加直後でまだ描画していない見た目も、正しい位置で判定する
    this.scene.updateMatrixWorld();
    return ray.intersectObjects(this.scene.children, true)[0];
  }

  #owner(object: Object3D): Body | undefined {
    for (let node: Object3D | null = object; node; node = node.parent) {
      for (const body of this.bodies.values()) if (body.node === node) return body;
    }
    return undefined;
  }

  began(body: Body): void {
    body.held = true;
    this.#emit({ type: "grab.began", id: body.id });
  }

  moved(body: Body, pose: Pose, scale = body.scale): void {
    this.place(body, pose, scale);
    this.#emit({ type: "grab.updated", id: body.id, pose, scale });
  }

  finished(body: Body, reason: GrabEnd): void {
    // 操作の途中で物体が消えた場合、終了はCoreが伝えている
    if (!body.held) return;
    body.held = false;
    const { id, pose, scale } = body;
    this.#emit({ type: "grab.finished", id, pose, scale, reason });
  }
}

function dispose(root: Object3D): void {
  root.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    node.geometry.dispose();
    for (const material of [node.material].flat()) material.dispose();
  });
}
