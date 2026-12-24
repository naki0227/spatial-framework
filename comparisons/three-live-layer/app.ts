// 形はThree-Live、掴みの契約はこのフレームワークが受け持つ。
import { WebAdapter } from "@spatial-framework/adapter-web";
import { World } from "@spatial-framework/core";

const log: string[] = [];
const world = new World(
  new WebAdapter({
    canvas: document.querySelector("canvas") as HTMLCanvasElement,
    background: "#eef1f4",
    eye: { from: [0, 1.5, 0.5], to: [0, 0.85, -0.6] },
  }),
  (d) => log.push(d.code),
);
const space = await world.open("bounded");
space.add({ kind: "box", size: [0.9, 0.04, 0.5], color: "#8d99ae" }, { p: [0, 0.78, -0.6], q: [0, 0, 0, 1] });
const mug = space.add({ kind: "glb", uri: "/mug.glb" }, { p: [-0.25, 0.89, -0.6], q: [0, 0, 0, 1] });
mug.grabbable(
  { rotate: false, constrain: { shape: "plane", direction: [0, 1, 0] } },
  { onStart: () => log.push("start"), onEnd: (_, reason) => log.push(`end:${reason}`) },
);
Object.assign(globalThis, { log, mug });
