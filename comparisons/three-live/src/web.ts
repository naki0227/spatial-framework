// Web 用の配線。掴み・離しを場面の判定（KHR_interactivity）へ伝える。
import { ThreeLiveElement } from 'three-live';
import 'three-live/xr-engine';
import 'three-live/spatial';
import { sendInteractivityEvent } from 'three-live/interactivity';
import { type GrabHost, watchInterruptions } from './web-interrupt.js';

ThreeLiveElement.sandboxEngineSrc = '/three-live-sandbox-engine.min.js';

export async function mount(
  host: HTMLElement,
  sceneScript: string,
  options: { handleInterruptions: boolean },
): Promise<GrabHost> {
  const element = document.createElement('three-live') as unknown as GrabHost;
  element.setAttribute('ar', '');
  element.setAttribute('ar-modes', 'webxr');
  element.setAttribute('ar-scale', 'fixed');
  element.setAttribute('xr-hands', 'gestures');
  element.setAttribute('magnetic-snap', 'sockets');
  element.setAttribute('capabilities', 'scripts camera sensors');
  let held: { transform: Float32Array } | undefined;

  const finish = (event: 'released' | 'interrupted') => {
    if (!held || element.traitSystem.getGrabbedMeshes().length > 0) return;
    const position = Array.from(held.transform.slice(12, 15));
    held = undefined;
    sendInteractivityEvent(element, event, event === 'released' ? { position } : {});
  };
  element.addEventListener('xr-select-start', () => {
    const grabbed = element.traitSystem.getGrabbedMeshes()[0];
    if (!grabbed || held) return;
    held = grabbed;
    sendInteractivityEvent(element, 'grabbed');
  });
  element.addEventListener('xr-select-end', () => finish('released'));
  if (options.handleInterruptions) watchInterruptions(element, () => finish('interrupted'));

  const loaded = new Promise((resolve) => element.addEventListener('load', resolve, { once: true }));
  host.append(element);
  await element.executeScript(sceneScript);
  await loaded;
  return element;
}
