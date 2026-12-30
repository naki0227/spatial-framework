import type {
  CapabilityKey,
  CapabilityState,
  Command,
  GrabStrategy,
  HostEvent,
  PlatformAdapter,
  PresentationKind,
} from "@spatial-framework/core";
import { Color, MathUtils, WebGLRenderer } from "three";
import type { XRPanel } from "./panel.ts";
import { attachPointer } from "./pointer.ts";
import { type Body, Scene3D } from "./scene.ts";
import { XRGrab } from "./xr.ts";

export { XRPanel } from "./panel.ts";

export interface WebOptions {
  /** 描画先。ページ内の表示では、この要素の大きさに合わせる */
  readonly canvas: HTMLCanvasElement;
  readonly background?: string;
  /** 没入中だけ見える、文とボタンの板 */
  readonly panel?: XRPanel;
  /** ページ内の表示での視点 (m) */
  readonly eye?: { readonly from: [number, number, number]; readonly to: [number, number, number] };
}

const COMPUTED: GrabStrategy = {
  id: "app-computed",
  rotate: "selectable",
  scale: "selectable",
  constrain: ["plane", "axis"],
  native: [],
};

/** three.jsで描き、ページ内ではポインター、没入中はWebXRの入力で掴む。 */
export class WebAdapter implements PlatformAdapter {
  readonly name = "web";
  readonly #options: WebOptions;
  readonly #stages = new Map<string, { stage: Scene3D; stop: () => Promise<void> }>();
  #emit: (events: readonly HostEvent[]) => void = () => {};
  #renderer: WebGLRenderer | undefined;
  #opening = false;

  constructor(options: WebOptions) {
    this.#options = options;
  }

  async capability(key: CapabilityKey): Promise<CapabilityState> {
    if (key !== "immersive") return { status: "available" };
    if (!navigator.xr) return { status: "unsupported" };
    return (await xrMode(navigator.xr)) ? { status: "available" } : { status: "unsupported" };
  }

  grabStrategies(_kind: PresentationKind): readonly GrabStrategy[] {
    return [COMPUTED];
  }

  connect(sink: (events: readonly HostEvent[]) => void): void {
    this.#emit = sink;
  }

  async open(id: string, kind: PresentationKind): Promise<void> {
    if (this.#opening || this.#stages.size > 0) {
      throw new Error("close the current presentation first");
    }
    this.#opening = true;
    try {
      const stage = new Scene3D((event) => this.#emit([event]));
      const stop = kind === "immersive" ? await this.#openXR(id, stage) : this.#openPage(stage);
      this.#stages.set(id, { stage, stop });
    } finally {
      this.#opening = false;
    }
  }

  apply(commands: readonly Command[]): void {
    for (const command of commands) {
      if (command.op === "create") {
        const target = this.#stages.get(command.in);
        target?.stage.create(command.id, command.pose, command.scale, command.visual);
        continue;
      }
      const found = this.#find(command.id);
      if (!found) continue;
      const { stage, body } = found;
      if (command.op === "place") stage.place(body, command.pose, command.scale);
      else if (command.op === "color") stage.color(body, command.color);
      else if (command.op === "grab") body.grab = command.use ? command.spec : undefined;
      else stage.remove(body);
    }
  }

  async close(id: string): Promise<void> {
    await this.#stages.get(id)?.stop();
    this.#closed(id);
  }

  /** three.jsのGroup。動かすとCoreの記録とずれるため、見た目の追加に使う。 */
  native(id: string): unknown {
    return this.#find(id)?.body.node;
  }

  #find(id: string): { stage: Scene3D; body: Body } | undefined {
    for (const { stage } of this.#stages.values()) {
      const body = stage.bodies.get(id);
      if (body) return { stage, body };
    }
    return undefined;
  }

  #closed(id: string): void {
    const entry = this.#stages.get(id);
    if (!entry) return;
    this.#stages.delete(id);
    this.#emit([{ type: "presentation", id, state: "closed" }]);
    entry.stage.clear();
  }

  #getRenderer(): WebGLRenderer {
    const { canvas } = this.#options;
    this.#renderer ??= new WebGLRenderer({ canvas, antialias: true, alpha: true });
    return this.#renderer;
  }

  #openPage(stage: Scene3D): () => Promise<void> {
    const { canvas, background, eye } = this.#options;
    const renderer = this.#getRenderer();
    renderer.xr.enabled = false;
    if (background) stage.scene.background = new Color(background);
    const { from, to } = eye ?? { from: [0, 1.5, 0.6], to: [0, 1, -0.6] };
    stage.camera.position.set(...from);
    stage.camera.lookAt(...to);
    const detach = attachPointer(stage, canvas);
    renderer.setAnimationLoop(() => {
      const { clientWidth: w, clientHeight: h } = canvas;
      const ratio = Math.min(devicePixelRatio, 2);
      if (canvas.width !== Math.floor(w * ratio) || canvas.height !== Math.floor(h * ratio)) {
        renderer.setPixelRatio(ratio);
        renderer.setSize(w, h, false);
      }
      // 開き直した場合もカメラは新しいので、canvasの大きさとは別に確かめる
      if (stage.camera.aspect !== w / h) {
        stage.camera.aspect = w / h;
        stage.camera.fov = fieldOfView(w / h);
        stage.camera.updateProjectionMatrix();
      }
      renderer.render(stage.scene, stage.camera);
    });
    return async () => {
      detach();
      renderer.setAnimationLoop(null);
    };
  }

  async #openXR(id: string, stage: Scene3D): Promise<() => Promise<void>> {
    const xr = navigator.xr;
    const mode = xr && (await xrMode(xr));
    if (!xr || !mode) throw new Error("WebXR is not available");
    const session = await xr.requestSession(mode, { requiredFeatures: ["local-floor"] });
    try {
      return await this.#startXR(id, stage, session, mode);
    } catch (error) {
      // 使えなかったセッションを残すと、後で終わったときに次の画面を巻き込む
      await session.end().catch(() => {});
      throw error;
    }
  }

  async #startXR(
    id: string,
    stage: Scene3D,
    session: XRSession,
    mode: XRSessionMode,
  ): Promise<() => Promise<void>> {
    const renderer = this.#getRenderer();
    renderer.xr.enabled = true;
    renderer.xr.setReferenceSpaceType("local-floor");
    const { background, panel } = this.#options;
    if (panel) stage.scene.add(panel.mesh);
    if (mode === "immersive-vr" && background) stage.scene.background = new Color(background);
    const grab = new XRGrab(stage, session, () => renderer.xr.getReferenceSpace(), panel);
    session.addEventListener("visibilitychange", () => {
      const state = session.visibilityState;
      const mapped =
        state === "visible" ? "interactive" : state === "hidden" ? "hidden" : "visible";
      this.#emit([{ type: "presentation", id, state: mapped }]);
    });
    session.addEventListener("end", () => {
      if (this.#stages.get(id)?.stage !== stage) return;
      grab.endAll();
      renderer.setAnimationLoop(null);
      this.#closed(id);
    });
    await renderer.xr.setSession(session);
    renderer.setAnimationLoop((_time, frame) => {
      if (frame) grab.update(frame);
      renderer.render(stage.scene, stage.camera);
    });
    return () => session.end();
  }
}

/** 縦の視野 (度)。縦長の画面では広げ、横の端が切れないようにする。 */
export function fieldOfView(aspect: number): number {
  const half = Math.tan(MathUtils.degToRad(25)) * Math.max(1, 1.2 / aspect);
  return MathUtils.radToDeg(2 * Math.atan(half));
}

/** 現実が見える方を優先する。visionOSのSafariのようにVRだけの環境もある。 */
async function xrMode(xr: XRSystem): Promise<"immersive-ar" | "immersive-vr" | undefined> {
  for (const mode of ["immersive-ar", "immersive-vr"] as const) {
    if (await xr.isSessionSupported(mode).catch(() => false)) return mode;
  }
  return undefined;
}
