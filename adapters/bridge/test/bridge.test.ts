import { FakeAdapter, profiles } from "@spatial-framework/adapter-fake";
import { UnsupportedError, World } from "@spatial-framework/core";
import { expect, it } from "vitest";
import { BridgeAdapter, type ToNative, type ToScript } from "../src/index.ts";

/** ネイティブ側の代役。文字列だけを受け渡す。 */
function connect(fake: FakeAdapter): BridgeAdapter {
  const reply = (message: ToScript) => bridge.receive(JSON.stringify(message));
  const bridge = new BridgeAdapter(
    {
      name: fake.name,
      strategies: { bounded: fake.grabStrategies(), immersive: fake.grabStrategies() },
    },
    (json) => {
      const message: ToNative = JSON.parse(json);
      if (message.type === "apply") return fake.apply(message.commands);
      const { call } = message;
      const work =
        message.type === "capability"
          ? fake.capability(message.key)
          : message.type === "open"
            ? fake.open()
            : fake.close(message.id);
      work.then(
        (value) => reply({ type: "reply", call, value }),
        (error) => reply({ type: "failed", call, reason: error.message }),
      );
    },
  );
  fake.connect((events) => reply({ type: "events", events }));
  return bridge;
}

const pose = { p: [0, 1, 0], q: [0, 0, 0, 1] } as const;

it("文字列の往復だけで、掴む・閉じるが動く", async () => {
  const fake = new FakeAdapter(profiles.sceneCoreLike);
  const log: string[] = [];
  const room = await new World(connect(fake), (d) => log.push(d.code)).open("bounded", "immersive");
  const box = room.add({ kind: "box", size: [1, 1, 1], color: "#ffffff" }, pose);
  box.grabbable({}, { onEnd: (e, reason) => log.push(`${reason} ${e.pose.p}`) });
  fake.grab(box.id);
  fake.move(box.id, { ...pose, p: [2, 1, 0] });
  fake.end(box.id, "released");
  await room.close();
  expect(log).toEqual(["unknown 2,1,0"]);
  expect(box.alive).toBe(false);
});

it("ネイティブ側の失敗理由が、アプリの例外まで届く", async () => {
  const fake = new FakeAdapter(profiles.sceneCoreLike);
  fake.open = () => Promise.reject(new Error("no focus"));
  const failure = new World(connect(fake), () => {}).open("immersive");
  await expect(failure).rejects.toThrow(UnsupportedError);
  await expect(failure).rejects.toThrow("no focus");
});
