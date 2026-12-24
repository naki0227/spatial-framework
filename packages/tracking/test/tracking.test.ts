import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { readViconFrame, Tracker, viconToPose } from "../src/index.ts";

const lines = readFileSync("spec/cases/vicon-frames.jsonl", "utf8").trim().split("\n");
const S = Math.SQRT1_2;

/** qでvを回す */
function rotate([x, y, z, w]: readonly number[], v: readonly number[]): number[] {
  const [a = 0, b = 0, c = 0] = v;
  const [qx = 0, qy = 0, qz = 0, qw = 0] = [x, y, z, w];
  const t = [2 * (qy * c - qz * b), 2 * (qz * a - qx * c), 2 * (qx * b - qy * a)] as const;
  return [
    a + qw * t[0] + qy * t[2] - qz * t[1],
    b + qw * t[1] + qz * t[0] - qx * t[2],
    c + qw * t[2] + qx * t[1] - qy * t[0],
  ];
}

test("橋渡しの行を、m・+Y上・-Z前の位置として読む", () => {
  const [first, second] = lines.map(readViconFrame);
  expect(first).toMatchObject({ frame: 100, samples: [{ body: "box" }, { lost: true }] });
  expect(first?.samples[0]).toMatchObject({ pose: { p: [0.25, 0.9, -0.6] } });
  expect(second?.samples[0]).toEqual({ body: "box", lost: true });
});

test("回転も位置と同じ軸の置き換えになる", () => {
  // どの向き・点でも「回してから変換」と「変換してから回す」が一致する
  const q = [0.1, -0.3, 0.5, Math.sqrt(1 - 0.35)] as const;
  for (const v of [
    [1000, 0, 0],
    [0, 1000, 0],
    [0, 0, 1000],
  ] as const) {
    const turned = rotate(q, v) as [number, number, number];
    const expected = viconToPose(turned, q).p;
    const actual = rotate(viconToPose(v, q).q, viconToPose(v, q).p);
    actual.forEach((n, i) => {
      expect(n).toBeCloseTo(expected[i] ?? Number.NaN, 9);
    });
  }
  // 上から見て左へ90度。正面(-Z)が左(-X)を向く
  const [x, , z] = rotate(viconToPose([0, 0, 0], [0, 0, S, S]).q, [0, 0, -1]);
  expect([x, z].map((n) => Math.round(n ?? 0) + 0)).toEqual([-1, 0]);
});

test("壊れた値を位置として渡さない", () => {
  const line = (subject: object) =>
    JSON.stringify({ format: "vicon-frame/1", frame: 1, subjects: [subject] });
  expect(() => readViconFrame(line({ name: "box", t: [0, 0, null], q: [0, 0, 0, 1] }))).toThrow();
  expect(() => readViconFrame(line({ name: "box", t: [0, 0, 0], q: [0, 0, 0, 0] }))).toThrow();
  expect(() => readViconFrame('{"format":"other"}')).toThrow("Unknown tracking format");
});

test("隠れた・途切れた・計測が止まった時は、位置を返さない", () => {
  const tracker = new Tracker({ staleAfter: 200 });
  const pose = viconToPose([0, 0, 0], [0, 0, 0, 1]);
  const seen = (frame: number) => ({ frame, samples: [{ body: "box", pose }] });
  expect(tracker.pose("box", 0)).toBeNull();
  tracker.receive(seen(1), 0);
  expect(tracker.pose("box", 200)).toBe(pose);
  expect(tracker.pose("box", 201)).toBeNull();
  // 同じ番号が届き続けても、新しい計測ではない
  tracker.receive(seen(1), 300);
  expect(tracker.pose("box", 300)).toBeNull();
  tracker.receive({ frame: 2, samples: [{ body: "box", lost: true }] }, 310);
  expect(tracker.pose("box", 310)).toBeNull();
  // 記録を最初から流し直すと番号は戻る
  tracker.receive(seen(1), 320);
  expect(tracker.pose("box", 320)).toBe(pose);
});
