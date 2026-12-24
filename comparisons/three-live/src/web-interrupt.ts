// 入力源の消失とセッションの中断を拾う。three-live 2.0.1 は通知しないため、内部の状態を直接終わらせる。
import { ThreeLiveElement } from 'three-live';

export interface GrabHost extends HTMLElement {
  executeScript(code: string): Promise<unknown>;
  activateAR(): Promise<unknown>;
  viewer: { meshes: { name: string; transform: Float32Array }[] };
  traitSystem: {
    getGrabbedMeshes(): { transform: Float32Array }[];
    endGrab(hand: string, poses: Record<string, unknown>): void;
  };
  inputManager: { isPinching: Record<string, boolean>; handPoses: Record<string, unknown> };
}

export function watchInterruptions(element: GrabHost, onInterrupted: () => void): void {
  ThreeLiveElement.registerPlugin({
    name: 'box-carry-interruptions',
    onXRFrame(_viewer: unknown, session: unknown, frame: unknown, space: unknown) {
      const { visibilityState, inputSources } = session as XRSession;
      const tracked = new Set<string>();
      for (const source of inputSources) {
        const pose = (frame as XRFrame).getPose(source.targetRaySpace, space as XRReferenceSpace);
        if (pose) tracked.add(source.handedness === 'none' ? 'screen' : source.handedness);
      }
      const { isPinching, handPoses } = element.inputManager;
      for (const hand of Object.keys(isPinching)) {
        if (!isPinching[hand] || (tracked.has(hand) && visibilityState === 'visible')) continue;
        isPinching[hand] = false;
        element.traitSystem.endGrab(hand, handPoses);
        onInterrupted();
      }
    },
  });
}
