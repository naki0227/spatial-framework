import type * as Iwer from "iwer";
import { PerspectiveCamera, Vector3 } from "three";
import { expect, type Page, test } from "./test.ts";

declare const IWER: typeof Iwer;
declare global {
  interface Window {
    findNearest: typeof findNearest;
  }
}

test.use({ baseURL: "http://localhost:4178" });
// それぞれ別のページなので、同時に走らせて待ちを減らす
test.describe.configure({ mode: "parallel" });

const state = (page: Page, name: string, timeout = 20_000) =>
  expect(page.locator("body")).toHaveAttribute("data-state", name, { timeout });
/** CIには絵を描く装置がなく、大きい画面では1秒に数コマしか進まない。大きさを見ない試験は、小さい画面で行う。 */
const SMALL = { width: 360, height: 480 };
async function ready(page: Page): Promise<void> {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "はじめる" })).toBeEnabled({ timeout: 20_000 });
}
const score = async (page: Page) => Number(await page.locator("#score").textContent());
/** 絵の中で一番手前にいるほこりの、見た目の真ん中。規則の側の記録ではなく、描いている物を見る。ページの中で動く。 */
function findNearest(): readonly [number, number, number] | undefined {
  const meshes = document.querySelector("three-live")?.viewer?.meshes ?? [];
  const [m] = meshes
    .filter((m) => /^(puff|hop|big)-/.test(m.name ?? "") && (m.transform[5] ?? 0) > 0.08)
    .sort((a, b) => (b.transform[14] ?? 0) - (a.transform[14] ?? 0));
  const at = (i: number) => m?.transform[i] ?? 0;
  return m && [at(12), at(13) + at(5), at(14)];
}
const nearest = (page: Page) => page.evaluate(findNearest);
/** ほこりが出てくるまで待つ。 */
async function dust(page: Page) {
  await expect.poll(() => nearest(page), { timeout: 10_000 }).toBeTruthy();
  const found = await nearest(page);
  if (!found) throw new Error("ほこりがない");
  return found;
}
/**
 * 一番手前のほこりを押す。遅いCIでは、狙いを付けてから押すまでの間にほこりが動いて外れるので、
 * 両方をページの中で続けて行う。その場所で一番上にある物を押すので、紙やボタンに隠れていれば届かない。
 */
async function tap(page: Page): Promise<void> {
  await dust(page);
  const v = await page.evaluate(() => {
    const view = document.querySelector("three-live");
    if (!view) throw new Error("表示がない");
    const { width, height } = view.getBoundingClientRect();
    const { x, y, z } = view.getCameraTarget();
    return { width, height, ...view.getCameraOrbit(), x, y, z, fov: view.getFieldOfView() };
  });
  const camera = new PerspectiveCamera(v.fov, v.width / v.height, 0.01, 100);
  const target = new Vector3(v.x, v.y, v.z);
  camera.position.setFromSphericalCoords(v.radius, v.phi, v.theta).add(target);
  camera.lookAt(target);
  camera.updateMatrixWorld();
  const toScreen = camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse).elements;
  await page.evaluate(`window.findNearest = ${findNearest}`);
  await page.evaluate((m) => {
    const at = window.findNearest();
    if (!at) return;
    const row = (i: number) =>
      (m[i] ?? 0) * at[0] + (m[i + 4] ?? 0) * at[1] + (m[i + 8] ?? 0) * at[2] + (m[i + 12] ?? 0);
    const clientX = ((row(0) / row(3) + 1) / 2) * innerWidth;
    const clientY = ((1 - row(1) / row(3)) / 2) * innerHeight;
    document.elementFromPoint(clientX, clientY)?.dispatchEvent(
      new PointerEvent("pointerdown", {
        clientX,
        clientY,
        isPrimary: true,
        bubbles: true,
        composed: true,
      }),
    );
  }, toScreen);
}

for (const [name, viewport] of [
  ["パソコン", { width: 1000, height: 700 }],
  ["縦長のスマホ", { width: 390, height: 844 }],
] as const)
  test(`${name}の画面で、ほこりを押すと点が入る`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await ready(page);
    await expect(page.getByRole("button", { name: "カメラで自分の部屋で遊ぶ" })).toBeHidden();
    await page.getByRole("button", { name: "はじめる" }).click();
    await state(page, "playing");
    await expect(page.locator("#card")).toBeHidden();
    await expect(async () => {
      await tap(page);
      // 点の文字は次のコマで変わる。秒で待つと、読むだけで時間切れになるほど遅いCIで失敗する
      await page.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
      );
      expect(await score(page)).toBeGreaterThan(0);
    }).toPass({ timeout: 15_000 });
  });

test("60秒たつと結果が出て、もう一度遊べる。最高の点は残る", async ({ page }) => {
  // 1コマは0.25秒までしか進まないので、時計を速めて、コマは普通に進める
  await page.setViewportSize(SMALL);
  await page.addInitScript(() => {
    localStorage.setItem("dust-game-best", "70");
    const now = performance.now.bind(performance);
    performance.now = () => now() * 20;
  });
  await ready(page);
  await page.getByRole("button", { name: "はじめる" }).click();
  // 絵を描く装置のないCIでは、描くだけで1秒に数コマになる。ここで見るのは流れと文字なので、絵は止める
  await page.evaluate(() => {
    const viewer = document.querySelector("three-live")?.viewer;
    if (viewer) viewer.requestRender = () => {};
  });
  await state(page, "over", 25_000);
  await expect(page.locator("#title")).toHaveText("まだまだほこりっぽい");
  await expect(page.locator("#lines")).toContainText("これまでの最高 70");
  expect(await page.evaluate(() => localStorage.getItem("dust-game-best"))).toBe("70");
  await page.getByRole("button", { name: "もう一度" }).click();
  await state(page, "playing");
});

test("ARで床に置き、引き金で始めて、ほこりを取る", async ({ page }) => {
  await page.setViewportSize(SMALL);
  await page.addInitScript({ path: "node_modules/iwer/build/iwer.min.js" });
  await page.addInitScript(() => {
    window.device = new IWER.XRDevice(IWER.metaQuest3);
    window.device.installRuntime({ forceInstall: true });
  });
  await ready(page);
  await page.getByRole("button", { name: "カメラで自分の部屋で遊ぶ" }).click();
  await expect.poll(() => page.evaluate(() => Boolean(window.device.activeSession))).toBe(true);
  // 部屋の絵は、ARでは出さない
  const names = await page.evaluate(() =>
    document.querySelector("three-live")?.viewer?.meshes.map((m) => m.name),
  );
  expect(names).toContain("puff-0");
  expect(names).not.toContain("floor");

  await page.evaluate(`window.findNearest = ${findNearest}`);
  /**
   * 置いた場所の真ん中か、一番手前のほこりを、その1 m上・1 m手前から指して、引き金を引いて離す。
   * 遅いCIでは1コマの間にほこりが大きく動くので、狙いを付けるのと離すのを、同じコマの中で行う。
   */
  const pull = (target: "middle" | "nearest") =>
    page.evaluate(async (target) => {
      const session = window.device.activeSession;
      const hand = window.device.controllers.right;
      if (!session || !hand) throw new Error("ARが開いていない");
      /** 次のコマの処理が、全部終わるまで待つ */
      const frame = () =>
        new Promise<void>((done) => session.requestAnimationFrame(() => setTimeout(done)));
      hand.updateButtonValue("trigger", 1);
      await frame();
      const root = document.querySelector("three-live")?.viewer?.modelRootMatrix;
      const [x, y, z] = (target === "nearest" && window.findNearest()) || [0, 0, 0];
      const on = (i: number) =>
        (root?.[i] ?? 0) * x +
        (root?.[i + 4] ?? 0) * y +
        (root?.[i + 8] ?? 0) * z +
        (root?.[i + 12] ?? 0);
      // three-liveは目の高さ（1.6 m）を0とする
      hand.position.set(on(0), on(1) + 1.6 + 1, on(2) + 1);
      hand.quaternion.set(-Math.sin(Math.PI / 8), 0, 0, Math.cos(Math.PI / 8));
      hand.updateButtonValue("trigger", 0);
      // 離したことが届くコマと、点の文字が変わるコマ
      await frame();
      await frame();
    }, target);
  await pull("middle");
  await expect(page.locator("#lines")).toContainText("もう一度押すと始まる");
  await state(page, "ready");
  await pull("middle");
  await state(page, "playing");
  await expect(async () => {
    await dust(page);
    await pull("nearest");
    expect(await score(page)).toBeGreaterThan(0);
  }).toPass({ timeout: 15_000 });

  await page.evaluate(() => window.device.activeSession?.end());
  await state(page, "ready");
  await expect(page.getByRole("button", { name: "はじめる" })).toBeEnabled();
});
