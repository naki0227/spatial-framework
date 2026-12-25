import type { GrabSpec, HostEvent, Pose, Vec3 } from "@spatial-framework/core";
import { Mesh, PlaneGeometry } from "three";
import { beforeEach, describe, expect, it } from "vitest";
import { toMatrix } from "../src/grip.ts";
import { Scene3D } from "../src/scene.ts";
import { XRGrab } from "../src/xr.ts";

// WebXRのイベント順は仕様どおりに再現している。実際のブラウザや端末の挙動の証明ではない。
const at = (...p: Vec3): Pose => ({ p, q: [0, 0, 0, 1] });

class Source {
  readonly targetRaySpace = { of: this, kind: "ray" };
  readonly gripSpace: object | undefined;
  readonly targetRayMode = "tracked-pointer";
  ray: Pose | undefined;
  grip: Pose | undefined;
  constructor(hasGrip: boolean, pose: Pose) {
    this.gripSpace = hasGrip ? { of: this, kind: "grip" } : undefined;
    this.ray = pose;
    this.grip = pose;
  }
}

class Session extends EventTarget {
  inputSources: Source[] = [];
  frame = {
    getPose: ({ of, kind }: { of: Source; kind: "ray" | "grip" }) => {
      const pose = of[kind];
      return pose ? { transform: { matrix: toMatrix(pose).elements } } : null;
    },
  };
  fire(type: string, inputSource: Source) {
    this.dispatchEvent(Object.assign(new Event(type), { inputSource, frame: this.frame }));
  }
}

let events: HostEvent[];
let stage: Scene3D;
let session: Session;
let grab: XRGrab;

function start(spec: GrabSpec = {}) {
  events = [];
  stage = new Scene3D((e) => events.push(e));
  session = new Session();
  grab = new XRGrab(stage, session as unknown as XRSession, () => ({}) as XRReferenceSpace);
  stage.create("box", at(0, 1, -1), 1, { kind: "box", size: [0.2, 0.2, 0.2], color: "#ffffff" });
  const box = stage.bodies.get("box");
  if (box) box.grab = spec;
}
const tick = () => grab.update(session.frame as unknown as XRFrame);
const down = (source: Source) => {
  session.inputSources.push(source);
  session.fire("selectstart", source);
};
const up = (source: Source, selected = true) => {
  if (selected) session.fire("select", source);
  session.fire("selectend", source);
};
const last = () => events.at(-1);
const types = () => events.map((e) => e.type);

beforeEach(() => start());

describe("XRGrab", () => {
  it("つまんだ間だけ現れる入力源でも、離れた箱を視線の先で掴める", () => {
    const pinch = new Source(false, at(0, 1, 0));
    down(pinch);
    pinch.ray = at(0.3, 1, 0);
    tick();
    up(pinch);
    expect(types()).toEqual(["grab.began", "grab.updated", "grab.finished"]);
    expect(last()).toMatchObject({ pose: { p: [0.3, 1, -1] }, reason: "released" });
  });

  it("手の近くに箱があれば、線が外れていても掴める", () => {
    const hand = new Source(true, at(0, 1.12, -1));
    hand.ray = { p: [0, 1.12, -1], q: [0, 1, 0, 0] };
    down(hand);
    expect(types()).toEqual(["grab.began"]);
  });

  it("途切れたフレームでは動かさず、selectのない終了は中断として扱う", () => {
    const hand = new Source(false, at(0, 1, 0));
    down(hand);
    hand.ray = undefined;
    tick();
    expect(types()).toEqual(["grab.began"]);
    up(hand, false);
    expect(last()).toMatchObject({ type: "grab.finished", reason: "cancelled" });
  });

  it("入力源ごと消えた場合はlostになる", () => {
    const hand = new Source(false, at(0, 1, 0));
    down(hand);
    session.inputSources = [];
    up(hand, false);
    expect(last()).toMatchObject({ reason: "lost" });
  });

  it.each([
    [true, 2],
    [false, 1],
  ])("両手の拡縮: scale=%s なら %s 倍", (scale, expected) => {
    start({ scale });
    const [a, b] = [new Source(true, at(-0.05, 1, -1)), new Source(true, at(0.05, 1, -1))];
    down(a);
    down(b);
    b.grip = at(0.15, 1, -1);
    tick();
    expect(events.filter((e) => e.type === "grab.began")).toHaveLength(1);
    expect((last() as { scale: number }).scale).toBeCloseTo(expected);
    up(b);
    expect(last()?.type).toBe("grab.updated");
    up(a);
    expect(last()?.type).toBe("grab.finished");
  });

  it("先に掴んだ手を離しても、残った手で掴み続ける", () => {
    start({ scale: true });
    const [a, b] = [new Source(true, at(-0.05, 1, -1)), new Source(true, at(0.05, 1, -1))];
    down(a);
    down(b);
    up(a);
    expect(types()).toEqual(["grab.began"]);
    b.grip = at(0.25, 1, -1);
    tick();
    expect(last()).toMatchObject({ pose: { p: [expect.closeTo(0.2), 1, -1] }, scale: 1 });
    up(b);
    expect(last()).toMatchObject({ type: "grab.finished", reason: "released" });
  });

  it("持っている間に箱が消えても、終了を二重に送らない", () => {
    const hand = new Source(false, at(0, 1, 0));
    down(hand);
    const box = stage.bodies.get("box");
    if (box) stage.remove(box);
    tick();
    up(hand);
    expect(types()).toEqual(["grab.began"]);
  });
});

describe("板のボタン", () => {
  // 板は幅1m・高さ1mで、左半分がundo、右半分がredo
  function withPanel() {
    start();
    const pressed: string[] = [];
    const hovered: string[] = [];
    const mesh = new Mesh(new PlaneGeometry(1, 1));
    mesh.position.set(0, 3, -1);
    stage.scene.add(mesh);
    grab = new XRGrab(stage, session as unknown as XRSession, () => ({}) as XRReferenceSpace, {
      mesh,
      at: (uv) => (uv.x < 0.5 ? "undo" : "redo"),
      press: (id) => pressed.push(id),
      hover: (ids) => hovered.push(ids.join()),
    });
    return { pressed, hovered };
  }

  it("狙って押して離すと、1回だけ届く。物は掴まない", () => {
    const { pressed, hovered } = withPanel();
    const hand = new Source(true, at(-0.2, 3, 0));
    down(hand);
    tick();
    up(hand);
    expect([pressed, hovered, events]).toEqual([["undo"], ["undo"], []]);
  });

  it("別のボタンの上や、中断で離した時は、押したことにならない", () => {
    const { pressed } = withPanel();
    const hand = new Source(true, at(-0.2, 3, 0));
    down(hand);
    hand.ray = at(0.2, 3, 0);
    up(hand);
    hand.ray = at(-0.2, 3, 0);
    session.fire("selectstart", hand);
    up(hand, false);
    expect(pressed).toEqual([]);
  });

  it("板の手前に物があれば、物を掴む", () => {
    const { pressed } = withPanel();
    const hand = new Source(true, at(-0.2, 3, 0));
    const box = stage.bodies.get("box");
    if (box) stage.place(box, at(-0.2, 3, -0.5), 1);
    down(hand);
    up(hand);
    expect(pressed).toEqual([]);
    expect(types()).toEqual(["grab.began", "grab.finished"]);
  });
});
