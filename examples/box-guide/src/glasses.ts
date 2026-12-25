import { WebGlance } from "@spatial-framework/adapter-glance-web";
import type { Vec3 } from "@spatial-framework/core";
import { GlanceView } from "@spatial-framework/glance";
import { Tracker } from "@spatial-framework/tracking";
import { arrived, guide, SET_GOAL } from "./guide.ts";
import { connect } from "./source.ts";

const tracker = new Tracker();
let goal: Vec3 | null = null;
let there = false;

const view = new GlanceView(new WebGlance(document.body), (id) => {
  if (id === SET_GOAL) goal = tracker.pose("box", performance.now())?.p ?? goal;
  update();
});

function update(): void {
  const now = performance.now();
  const [box, wearer] = [tracker.pose("box", now), tracker.pose("glasses", now)];
  const scene = { box, wearer, goal, arrived: there };
  view.show(guide(scene));
  there = arrived(scene);
}

connect(
  (frame) => tracker.receive(frame, performance.now()),
  (message) => console.error(message),
);
// 読める速さに抑える。計測が止まったことも、ここで気づく
setInterval(update, 200);
update();
