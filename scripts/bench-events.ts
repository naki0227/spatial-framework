// 掴み中の1イベントに、CoreとJSONの橋が足す時間。描画・OS・ネイティブ側の時間は含まない。
import { BridgeAdapter } from "@spatial-framework/adapter-bridge";
import { FakeAdapter, profiles } from "@spatial-framework/adapter-fake";
import { type Pose, World } from "@spatial-framework/core";

const N = 100_000;
const pose = (x: number): Pose => ({ p: [x, 1, -0.6], q: [0, 0, 0, 1] });

function report(name: string, step: (i: number) => void): void {
  for (let i = 0; i < N; i++) step(i);
  const rounds = Array.from({ length: 9 }, () => {
    const from = performance.now();
    for (let i = 0; i < N; i++) step(i);
    return ((performance.now() - from) * 1000) / N;
  }).sort((a, b) => a - b);
  console.log(
    `${name}: ${rounds[4]?.toFixed(3)} us (min ${rounds[0]?.toFixed(3)}, max ${rounds[8]?.toFixed(3)})`,
  );
}

async function held(world: World, start: (id: string) => void): Promise<string> {
  const space = await world.open("immersive");
  const box = space.add({ kind: "box", size: [0.2, 0.2, 0.2], color: "#ffffff" }, pose(0));
  let seen = 0;
  box.grabbable({}, { onMove: () => seen++ });
  start(box.id);
  return box.id;
}

const fake = new FakeAdapter(profiles.webLike);
const direct = await held(new World(fake, console.error), (id) => fake.grab(id));
report("Core only", (i) =>
  fake.emit({ type: "grab.updated", id: direct, pose: pose(i / N), scale: 1 }),
);

const bridge = new BridgeAdapter(
  { name: "bench", strategies: { bounded: [], immersive: profiles.sceneCoreLike.strategies } },
  (json) => {
    const { call, type } = JSON.parse(json);
    if (call === undefined) return;
    const value = type === "capability" ? { status: "available" } : null;
    queueMicrotask(() => bridge.receive(JSON.stringify({ type: "reply", call, value })));
  },
);
const remote = await held(new World(bridge, console.error), (id) =>
  bridge.receive(JSON.stringify({ type: "events", events: [{ type: "grab.began", id }] })),
);
report("JSON + Core", (i) =>
  bridge.receive(
    JSON.stringify({
      type: "events",
      events: [{ type: "grab.updated", id: remote, pose: pose(i / N), scale: 1 }],
    }),
  ),
);
