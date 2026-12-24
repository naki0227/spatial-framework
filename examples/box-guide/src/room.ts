import { WebAdapter } from "@spatial-framework/adapter-web";
import { World } from "@spatial-framework/core";
import { Tracker } from "@spatial-framework/tracking";
import { connect } from "./source.ts";

const status = document.getElementById("status") as HTMLElement;
const notes = document.getElementById("notes") as HTMLElement;
const world = new World(
  new WebAdapter({
    canvas: document.getElementById("view") as HTMLCanvasElement,
    background: "#eef1f4",
    eye: { from: [0, 1.5, 0.5], to: [0, 0.85, -0.6] },
  }),
  (d) => {
    notes.textContent = `${d.code}: ${d.message}`;
  },
);
const room = await world.open("bounded");
const still = [0, 0, 0, 1] as const;
room.add(
  { kind: "box", size: [0.9, 0.04, 0.5], color: "#8d99ae" },
  { p: [0, 0.78, -0.6], q: still },
);
const box = room.add(
  { kind: "box", size: [0.2, 0.2, 0.2], color: "#9aa5b1" },
  { p: [0, 0.9, -0.6], q: still },
);

const tracker = new Tracker();
connect(
  (frame) => tracker.receive(frame, performance.now()),
  (message) => {
    notes.textContent = message;
  },
);

// 見失った時は最後の位置に残し、灰色にする。止まった箱と見分けられるようにするため
let seen: boolean | undefined;
function follow(): void {
  const pose = tracker.pose("box", performance.now());
  if (pose) box.place(pose);
  if (seen !== (pose !== null)) {
    seen = pose !== null;
    box.setColor(seen ? "#e08a3c" : "#9aa5b1");
    status.textContent = seen ? "計測中" : "見失っています";
  }
  requestAnimationFrame(follow);
}
follow();
