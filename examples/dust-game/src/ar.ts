import { toRoom } from "../../room-makeover/src/ar.ts";
import type { Floor, Ray } from "./game.ts";

export interface ARHost {
  readonly active: () => boolean;
  /** 床に置いた */
  readonly placed: () => void;
  /** 置いた後に、押した・つまんだ。`overlay` は、画面を映像に重ねられる端末か */
  readonly select: (ray: Ray, overlay: boolean) => void;
  readonly frame: (player: Floor) => void;
  /** カメラの映像に重ねる画面 */
  readonly overlay: HTMLElement;
}

/** three-liveのARに、置いた後の操作と、遊ぶ人の位置をつなぐ。 */
export function arPlay(host: ARHost) {
  const known = new WeakSet<XRSession>();
  let root: ArrayLike<number> | undefined;
  let space: XRReferenceSpace | undefined;
  let placed = false;
  let current: XRSession | undefined;

  // 置いた後に指を動かすと、three-liveは置いた場所ごと動かす。遊ぶ間は届かせない
  window.addEventListener(
    "touchmove",
    (e) => {
      if (host.active() && placed) e.stopPropagation();
    },
    { capture: true, passive: true },
  );
  const rayOf = (t: ArrayLike<number>): Ray | undefined => {
    const at = (i: number) => t[i] ?? 0;
    return root && toRoom(root, { from: [at(12), at(13), at(14)], dir: [-at(8), -at(9), -at(10)] });
  };

  const plugin = {
    name: "dust-game-ar",
    onConfigureXRSessionInit(_: unknown, init: XRSessionInit): void {
      if (!host.active()) return;
      init.optionalFeatures = [...new Set([...(init.optionalFeatures ?? []), "dom-overlay"])];
      init.domOverlay = { root: host.overlay };
    },
    onXRFrame(
      viewer: { modelRootMatrix?: ArrayLike<number> | null },
      session: XRSession,
      frame: XRFrame,
      refSpace: XRReferenceSpace,
    ): void {
      if (!host.active() || !viewer.modelRootMatrix) return;
      root = viewer.modelRootMatrix;
      space = refSpace;
      if (!known.has(session)) {
        known.add(session);
        placed = false;
        current = session;
        // 置くのに使った1回の "select" は、three-liveがここへ渡さない。離した知らせは届く
        session.addEventListener("selectend", () => {
          if (placed) return;
          placed = true;
          host.placed();
        });
        session.addEventListener("select", (e) => {
          const t = space && e.frame.getPose(e.inputSource.targetRaySpace, space)?.transform.matrix;
          const ray = t && rayOf(t);
          if (ray) host.select(ray, Boolean(session.domOverlayState));
        });
      }
      const head = frame.getViewerPose(refSpace)?.transform.matrix;
      const from = head && rayOf(head)?.from;
      if (from) host.frame({ x: from[0], z: from[2] });
    },
  };
  const leave = (): void => void current?.end().catch(() => {});
  return { plugin, leave };
}
