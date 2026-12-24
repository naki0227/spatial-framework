import type { Pose, Quat, Vec3 } from "@spatial-framework/core";
import { readViconFrame } from "@spatial-framework/tracking";
import { expect, test } from "vitest";
import { guide } from "../src/guide.ts";
import { demoLine } from "../src/source.ts";

const S = Math.SQRT1_2;
const at = (p: Vec3, q: Quat = [0, 0, 0, 1]): Pose => ({ p, q });
const scene = { box: at([0, 0.9, -0.6]), wearer: at([0, 1.6, 0]), arrived: false };
const title = (goal: Vec3, wearer: Pose | null = scene.wearer) =>
  guide({ ...scene, goal, wearer }).title;

test("着用者から見た方向で案内する", () => {
  expect(title([0.25, 0.9, -0.6])).toBe("右へ 25 cm");
  expect(title([-0.25, 0.9, -0.6])).toBe("左へ 25 cm");
  expect(title([0, 0.9, -1])).toBe("奥へ 40 cm");
  expect(title([0, 0.7, -0.6])).toBe("下へ 20 cm");
  // 左を向けば、部屋の右は手前になる
  expect(title([0.25, 0.9, -0.6], at([0, 1.6, 0], [0, S, 0, S]))).toBe("手前へ 25 cm");
  // 机を見下ろして60度うつむいても変わらない
  expect(title([0.25, 0.9, -0.6], at([0, 1.6, 0], [-0.5, 0, 0, Math.sqrt(0.75)]))).toBe(
    "右へ 25 cm",
  );
});

test("分からないことを、分かったふりで案内しない", () => {
  const goal: Vec3 = [0.25, 0.9, -0.6];
  expect(guide({ ...scene, box: null, goal }).title).toBe("箱が見えません");
  expect(title(goal, null)).toBe("目標まで 25 cm");
  // 真下を向くと正面が決まらない
  expect(title(goal, at([0, 1.6, 0], [-S, 0, 0, S]))).toBe("目標まで 25 cm");
});

test("目標の境目で表示がちらつかない", () => {
  const near = { ...scene, goal: [0.06, 0.9, -0.6] as Vec3 };
  expect(guide(near).title).toBe("右へ 5 cm");
  expect(guide({ ...near, arrived: true }).title).toBe("ここです");
});

test("合成データは橋渡しと同じ形で、途中で隠れる", () => {
  expect(readViconFrame(demoLine(1)).samples[0]).toMatchObject({ pose: { p: [0.25, 0.9, -0.6] } });
  expect(readViconFrame(demoLine(8.5)).samples[0]).toEqual({ body: "box", lost: true });
});
