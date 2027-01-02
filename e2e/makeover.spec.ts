import type * as Iwer from "iwer";
import { PerspectiveCamera, Vector3 } from "three";
import { type Layout, restore } from "../examples/room-makeover/src/layout.ts";
import { expect, type Page, test } from "./test.ts";

declare const IWER: typeof Iwer;

test.use({ baseURL: "http://localhost:4177" });

const layout = async (page: Page): Promise<Layout> => {
  const found = restore((await page.locator("body").getAttribute("data-layout")) ?? null);
  if (!found) throw new Error("配置が読めない");
  return found;
};
const item = async (page: Page, id: number) => {
  const found = (await layout(page)).items.find((i) => i.id === id);
  if (!found) throw new Error(`家具がない: ${id}`);
  return found;
};
/** three-liveが描いている物の位置（cm）。手元の記録だけが動いて、絵が動かない不具合を見つける。 */
const drawn = (page: Page, id: number) =>
  page.evaluate((name) => {
    const view = document.querySelector("three-live");
    const t = view?.viewer?.meshes.find((m) => m.name === name)?.transform;
    return [Math.round((t?.[12] ?? 9) * 100), Math.round((t?.[14] ?? 9) * 100)];
  }, `item-${id}`);
/** 家具が画面のどこに映っているか。見る向きはthree-liveに聞き、計算はthree.jsに任せる。 */
async function onScreen(page: Page, id: number, height: number): Promise<{ x: number; y: number }> {
  const view = await page.evaluate(() => {
    const view = document.querySelector("three-live");
    if (!view) throw new Error("表示がない");
    const { left, top, width, height } = view.getBoundingClientRect();
    const { theta, phi, radius } = view.getCameraOrbit();
    const { x, y, z } = view.getCameraTarget();
    return { left, top, width, height, theta, phi, radius, x, y, z, fov: view.getFieldOfView() };
  });
  const camera = new PerspectiveCamera(view.fov, view.width / view.height, 0.01, 100);
  const target = new Vector3(view.x, view.y, view.z);
  camera.position.setFromSphericalCoords(view.radius, view.phi, view.theta).add(target);
  camera.lookAt(target);
  camera.updateMatrixWorld();
  const [x = 0, z = 0] = await drawn(page, id);
  const p = new Vector3(x / 100, height, z / 100).project(camera);
  return {
    x: view.left + ((p.x + 1) / 2) * view.width,
    y: view.top + ((1 - p.y) / 2) * view.height,
  };
}

/**
 * 開いた後、家具が組み上がるまで待つ。絵を描く装置のないCIでは、既定の5秒を超えることがある。
 * 止まってしまう不具合なら、20秒でも落ちる。
 */
const loaded = (page: Page) => expect(page.locator("#ar")).toBeEnabled({ timeout: 20_000 });

async function ready(page: Page): Promise<void> {
  await page.goto("/");
  await loaded(page);
}
const built = (page: Page) => page.locator("body").getAttribute("data-built");
/** 押した後、絵が組み直されるまで待つ。 */
async function press(page: Page, name: string): Promise<void> {
  const before = await built(page);
  await page.getByRole("button", { name, exact: true }).click();
  await expect.poll(() => built(page)).not.toBe(before);
}

async function drag(page: Page, id: number, height: number, by: [number, number]) {
  const { x, y } = await onScreen(page, id, height);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + by[0], y + by[1], { steps: 8 });
  await page.mouse.up();
}

test("家具を動かし、大きさ・向き・数を変え、開き直しても残る", async ({ page }) => {
  await ready(page);
  const before = await item(page, 1);
  const from = await onScreen(page, 1, 0.3);
  await drag(page, 1, 0.3, [90, 40]);
  const moved = await item(page, 1);
  expect(moved.x).toBeGreaterThan(before.x + 20);
  expect(await drawn(page, 1)).toEqual([moved.x, moved.z]);
  // 押さえた所が、指の下に付いてくる
  const to = await onScreen(page, 1, 0.3);
  expect(Math.hypot(to.x - from.x - 90, to.y - from.y - 40)).toBeLessThan(8);

  await page.locator("#w").fill("240");
  const seen = await built(page);
  await page.locator("#w").press("Enter");
  await expect.poll(() => built(page)).not.toBe(seen);
  await press(page, "左に回す");
  expect(await item(page, 1)).toMatchObject({ size: { w: 240 }, turn: 15 });

  await press(page, "＋いす");
  expect((await layout(page)).items).toHaveLength(6);
  await press(page, "片づける");
  expect((await layout(page)).items).toHaveLength(5);
  await press(page, "元に戻す");
  expect((await layout(page)).items).toHaveLength(6);

  const last = await layout(page);
  await page.reload();
  await loaded(page);
  expect(await layout(page)).toEqual(last);
  const sofa = await item(page, 1);
  expect(await drawn(page, 1)).toEqual([sofa.x, sofa.z]);
});

test("何もない所を動かすと見る向きが変わり、家具を足しても、その向きのまま", async ({ page }) => {
  await ready(page);
  const theta = () =>
    page.evaluate(() => document.querySelector("three-live")?.getCameraOrbit().theta ?? 0);
  /** 指を離した後も少し滑る。遅い機械では長くかかるので、止まるまで待つ。 */
  const settled = async (): Promise<number> => {
    let last = Number.NaN;
    await expect
      .poll(
        async () => {
          const [before, now] = [last, await theta()];
          last = now;
          return Math.abs(now - before);
        },
        { intervals: [200] },
      )
      .toBeLessThan(1e-4);
    return last;
  };
  const [first, items] = [await theta(), await layout(page)];
  await page.mouse.move(60, 60);
  await page.mouse.down();
  await page.mouse.move(260, 60, { steps: 8 });
  await page.mouse.up();
  const turned = await settled();
  expect(Math.abs(turned - first)).toBeGreaterThan(0.2);
  expect(await layout(page)).toEqual(items);
  await press(page, "＋ランプ");
  expect(await settled()).toBeCloseTo(turned, 2);
});

test("ARで家具を1つだけ動かし、閉じるとページの配置に残る", async ({ page }) => {
  await page.addInitScript({ path: "node_modules/iwer/build/iwer.min.js" });
  await page.addInitScript(() => {
    window.device = new IWER.XRDevice(IWER.metaQuest3);
    window.device.installRuntime({ forceInstall: true });
  });
  await ready(page);
  const before = await layout(page);
  // 指の動きがwindowまで届くと、three-liveが部屋全体を動かす
  await page.evaluate(() => {
    window.addEventListener("touchmove", () => {
      document.body.dataset.reached = "yes";
    });
  });
  const reaches = () =>
    page.evaluate(() => {
      delete document.body.dataset.reached;
      const touch = new Event("touchmove", { bubbles: true });
      document.body.dispatchEvent(Object.assign(touch, { touches: [{ clientX: 9, clientY: 9 }] }));
      return document.body.dataset.reached === "yes";
    });
  await page.getByRole("button", { name: "カメラで部屋に置く" }).click();
  await expect.poll(() => page.evaluate(() => Boolean(window.device.activeSession))).toBe(true);

  /** 部屋の中の点（メートル）の1 m上・1 m手前から、その点を指す。 */
  const aim = async (x: number, y: number, z: number, trigger: number) => {
    await page.evaluate(
      ([x, y, z, trigger]) => {
        const root = document.querySelector("three-live")?.viewer?.modelRootMatrix;
        const hand = window.device.controllers.right;
        if (!root || !hand) throw new Error("ARが開いていない");
        const at = (i: number) =>
          (root[i] ?? 0) * x +
          (root[i + 4] ?? 0) * y +
          (root[i + 8] ?? 0) * z +
          (root[i + 12] ?? 0);
        // three-liveは目の高さ（1.6 m）を0とする
        hand.position.set(at(0), at(1) + 1.6 + 1, at(2) + 1);
        hand.quaternion.set(-Math.sin(Math.PI / 8), 0, 0, Math.cos(Math.PI / 8));
        hand.updateButtonValue("trigger", trigger);
      },
      [x, y, z, trigger] as const,
    );
    await page.waitForTimeout(100);
  };
  // 最初の1回は、部屋を床に置くのに使われ、家具は動かない
  await aim(-0.4, 0.4, -1.3, 0);
  await aim(-0.4, 0.4, -1.3, 1);
  await aim(0.1, 0.4, -1.3, 1);
  await aim(0.1, 0.4, -1.3, 0);
  expect(await drawn(page, 1)).toEqual([-40, -130]);

  await aim(-0.4, 0.4, -1.3, 0);
  await aim(-0.4, 0.4, -1.3, 1);
  expect(await reaches()).toBe(false);
  await aim(0.1, 0.4, -1.3, 1);
  await aim(0.1, 0.4, -1.3, 0);
  expect(await reaches()).toBe(true);
  const [x = 0, z = 0] = await drawn(page, 1);
  expect(Math.hypot(x - 10, z + 130)).toBeLessThan(3);
  expect(await drawn(page, 2)).toEqual([-40, -10]);

  await page.evaluate(() => window.device.activeSession?.end());
  await expect.poll(async () => (await item(page, 1)).x).toBe(x);
  const others = (l: Layout) => l.items.filter((i) => i.id !== 1);
  expect(others(await layout(page))).toEqual(others(before));
  await expect.poll(() => drawn(page, 1)).toEqual([x, z]);
  await loaded(page);
});

test("ARに対応しない端末では、ファイルを保存せずに知らせる", async ({ page }) => {
  await ready(page);
  await page.evaluate(() => Object.defineProperty(navigator, "xr", { value: undefined }));
  let saved = 0;
  page.on("download", () => saved++);
  await page.getByRole("button", { name: "カメラで部屋に置く" }).click();
  await expect(page.locator("#message")).toContainText("スマホでこのページを開いてください");
  expect(saved).toBe(0);
});

test("iPhoneでは、床を除いた家具だけを渡し、戻ったらまた動かせる", async ({ page }) => {
  // 本物のQuick Lookは開けない。渡すファイルの中身までを確かめる
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "userAgent", {
      value:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1",
    });
    const supports = DOMTokenList.prototype.supports;
    DOMTokenList.prototype.supports = function (token) {
      return token === "ar" || supports.call(this, token);
    };
    HTMLAnchorElement.prototype.click = function () {
      if (this.rel !== "ar") return;
      void fetch(this.href)
        .then((r) => r.arrayBuffer())
        .then((data) => {
          const text = new TextDecoder("latin1").decode(data);
          const names = [...text.matchAll(/item_\d+|floor/g)].map(([name]) => name);
          document.body.dataset.sent = [...new Set(names)].sort().join();
        });
    };
  });
  await ready(page);
  await page.getByRole("button", { name: "カメラで部屋に置く" }).click();
  await expect(page.locator("body")).toHaveAttribute(
    "data-sent",
    "item_0,item_1,item_2,item_3,item_4",
  );
  await loaded(page);
  const before = await item(page, 1);
  await drag(page, 1, 0.3, [90, 40]);
  expect((await item(page, 1)).x).toBeGreaterThan(before.x + 20);
});
