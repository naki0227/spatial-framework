import { expect, type Page, test } from "@playwright/test";
import { PerspectiveCamera, Vector3 } from "three";

// アプリと同じ視点から、空間上の点が画面のどこに見えるかを求める
function onScreen(x: number, y: number, z: number): [number, number] {
  const camera = new PerspectiveCamera(50, 1000 / 700, 0.01, 100);
  camera.position.set(0, 1.5, 0.5);
  camera.lookAt(0, 0.85, -0.6);
  camera.updateMatrixWorld();
  const p = new Vector3(x, y, z).project(camera);
  return [((p.x + 1) / 2) * 1000, ((1 - p.y) / 2) * 700];
}

const status = (page: Page) => page.locator("#status");

async function ready(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(status(page)).toHaveText("idle");
  // カメラの縦横比は最初の描画で決まる
  await page.evaluate(
    () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
  );
  return errors;
}

test("マウスで箱を目標へ運べる", async ({ page }) => {
  const errors = await ready(page);
  await page.selectOption("#rule", "table");
  await expect(status(page)).toHaveText("idle");
  await page.mouse.move(...onScreen(-0.25, 1, -0.6));
  await page.mouse.down();
  await expect(status(page)).toHaveText("held");
  await page.mouse.move(...onScreen(0.25, 1, -0.6), { steps: 8 });
  await page.mouse.up();
  await expect(status(page)).toHaveText("placed");
  expect(errors).toEqual([]);
});

test("目標の外で離すとdropped、中断ならidleへ戻る", async ({ page }) => {
  await ready(page);
  await page.mouse.move(...onScreen(-0.25, 1, -0.6));
  await page.mouse.down();
  await page.mouse.move(...onScreen(0, 1.2, -0.6), { steps: 4 });
  await page.mouse.up();
  await expect(status(page)).toHaveText("dropped");

  await page.reload();
  await ready(page);
  await page.mouse.move(...onScreen(-0.25, 1, -0.6));
  await page.mouse.down();
  await expect(status(page)).toHaveText("held");
  await page.locator("#view").dispatchEvent("pointercancel", { pointerId: 1 });
  await expect(status(page)).toHaveText("idle");
});

test("台や何もない所は掴めない", async ({ page }) => {
  await ready(page);
  for (const point of [onScreen(0, 0.8, -0.5), [900, 40] as [number, number]]) {
    await page.mouse.move(...point);
    await page.mouse.down();
    await page.mouse.up();
  }
  await expect(status(page)).toHaveText("idle");
});

test("WebXRのない環境では、XRのボタンを押せない", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "xr", { value: undefined, configurable: true });
  });
  await ready(page);
  await expect(page.locator("#enter")).toBeDisabled();
});
