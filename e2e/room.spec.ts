import { expect, type Page, test } from "@playwright/test";
import type * as Iwer from "iwer";
import { PerspectiveCamera, Vector3 } from "three";

declare const IWER: typeof Iwer;

test.use({ baseURL: "http://localhost:4175" });

function onScreen(x: number, y: number, z: number): [number, number] {
  const camera = new PerspectiveCamera(50, 1000 / 700, 0.01, 100);
  camera.position.set(0, 1.5, 0.4);
  camera.lookAt(0, 0.8, -0.6);
  camera.updateMatrixWorld();
  const p = new Vector3(x, y, z).project(camera);
  return [((p.x + 1) / 2) * 1000, ((1 - p.y) / 2) * 700];
}

interface Item {
  id: number;
  col: number;
  row: number;
  turned: boolean;
}
const items = (page: Page): Promise<Item[]> =>
  page.evaluate(() => JSON.parse(document.body.dataset.layout ?? "[]"));
const lamp = async (page: Page) => {
  const found = (await items(page)).find(({ id }) => id === 3);
  return [found?.col, found?.row];
};
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

async function ready(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(page.locator("body")).toHaveAttribute("data-space", "bounded");
  await page.evaluate(
    () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
  );
  return errors;
}

async function drag(page: Page, from: [number, number], to: [number, number]): Promise<void> {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(...to, { steps: 6 });
  await page.mouse.up();
}

test("家具を並べ替え、足して回し、元に戻せる。開き直しても残る", async ({ page }) => {
  const errors = await ready(page);
  await drag(page, onScreen(0.4, 1, -0.85), onScreen(0, 1, -0.35));
  expect(await lamp(page)).toEqual([9, 10]);
  await drag(page, onScreen(0, 1, -0.35), onScreen(0.05, 1, -0.6));
  expect(await lamp(page)).toEqual([9, 10]);
  await expect(page.locator("#message")).toHaveText("そこには置けません");

  await button(page, "棚を足す").click();
  await button(page, "回す").click();
  expect((await items(page))[4]).toMatchObject({ turned: true });
  await button(page, "片づける").click();
  expect(await items(page)).toHaveLength(4);
  await button(page, "元に戻す").click();
  expect(await items(page)).toHaveLength(5);

  const before = await items(page);
  await page.reload();
  await expect(page.locator("body")).toHaveAttribute("data-space", "bounded");
  expect(await items(page)).toEqual(before);
  expect(errors).toEqual([]);
});

test("ページの配置のままXRで開き、XRで動かした配置でページへ戻る", async ({ page }) => {
  await page.addInitScript({ path: "node_modules/iwer/build/iwer.min.js" });
  await page.addInitScript(() => {
    window.device = new IWER.XRDevice(IWER.metaQuest3);
    window.device.installRuntime({ forceInstall: true });
  });
  const errors = await ready(page);
  await drag(page, onScreen(0.4, 1, -0.85), onScreen(0, 1, -0.35));
  await button(page, "XRで開く").click();
  await expect(page.locator("body")).toHaveAttribute("data-space", "immersive");
  expect(await lamp(page)).toEqual([9, 10]);

  const hand = async (x: number, y: number, z: number, trigger: number) => {
    await page.evaluate(
      ([x, y, z, trigger]) => {
        window.device.controllers.right?.position.set(x, y, z);
        window.device.controllers.right?.updateButtonValue("trigger", trigger);
      },
      [x, y, z, trigger] as const,
    );
    await page.waitForTimeout(80);
  };
  await hand(0, 0.9, -0.35, 0);
  await hand(0, 0.9, -0.35, 1);
  await hand(0.4, 1.3, -0.35, 1);
  await hand(0.4, 1.3, -0.35, 0);
  expect(await lamp(page)).toEqual([17, 10]);
  await page.evaluate(() => window.device.activeSession?.end());
  await expect(page.locator("body")).toHaveAttribute("data-space", "bounded");
  expect(await lamp(page)).toEqual([17, 10]);
  expect(errors).toEqual([]);
});
