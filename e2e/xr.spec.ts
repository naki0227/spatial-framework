import { expect, type Page, test } from "@playwright/test";
import type * as Iwer from "iwer";

// IWERはWebXR APIの模擬。実機の追跡・表示・操作感を確かめるものではない。
type Hand = "left" | "right";
declare const IWER: typeof Iwer;
declare global {
  interface Window {
    device: Iwer.XRDevice;
  }
}

async function enterXR(page: Page, rule = "free") {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript({ path: "node_modules/iwer/build/iwer.min.js" });
  await page.addInitScript(() => {
    window.device = new IWER.XRDevice(IWER.metaQuest3);
    window.device.installRuntime({ forceInstall: true });
  });
  await page.goto("/");
  await page.selectOption("#rule", rule);
  await page.click("#enter");
  await expect(page.locator("body")).toHaveAttribute("data-space", "immersive");
  await expect(page.locator("#status")).toHaveText("idle");
  return errors;
}

const frames = (page: Page) => page.waitForTimeout(80);

async function move(page: Page, hand: Hand, x: number, y: number, z: number) {
  await page.evaluate(([hand, x, y, z]) => window.device.controllers[hand]?.position.set(x, y, z), [
    hand,
    x,
    y,
    z,
  ] as const);
  await frames(page);
}

async function trigger(page: Page, hand: Hand, value: number) {
  await page.evaluate(
    ([hand, value]) => window.device.controllers[hand]?.updateButtonValue("trigger", value),
    [hand, value] as const,
  );
  await frames(page);
}

const status = (page: Page) => page.locator("#status");

test("コントローラーで箱を目標へ運び、終わるとページへ戻る", async ({ page }) => {
  const errors = await enterXR(page);
  await move(page, "right", -0.25, 0.95, -0.55);
  await trigger(page, "right", 1);
  await expect(status(page)).toHaveText("held");
  await move(page, "right", 0.25, 0.95, -0.55);
  await trigger(page, "right", 0);
  await expect(status(page)).toHaveText("placed");

  await page.evaluate(() => window.device.activeSession?.end());
  await expect(page.locator("body")).toHaveAttribute("data-space", "bounded");
  await expect(status(page)).toHaveText("idle");
  expect(errors).toEqual([]);
});

test("机の面だけの規則では、持ち上げても置ける", async ({ page }) => {
  await enterXR(page, "table");
  await move(page, "right", -0.25, 0.95, -0.55);
  await trigger(page, "right", 1);
  await move(page, "right", 0.25, 1.6, -0.55);
  await trigger(page, "right", 0);
  await expect(status(page)).toHaveText("placed");
});

test("自由な規則で高い所に離すとdropped", async ({ page }) => {
  await enterXR(page);
  await move(page, "right", -0.25, 0.95, -0.55);
  await trigger(page, "right", 1);
  await move(page, "right", 0.25, 1.6, -0.55);
  await trigger(page, "right", 0);
  await expect(status(page)).toHaveText("dropped");
});

test("掴んだままXRが終わっても、状態が残らない", async ({ page }) => {
  const errors = await enterXR(page);
  await move(page, "right", -0.25, 0.95, -0.55);
  await trigger(page, "right", 1);
  await expect(status(page)).toHaveText("held");
  await page.evaluate(() => window.device.activeSession?.end());
  await expect(page.locator("body")).toHaveAttribute("data-space", "bounded");
  await expect(status(page)).toHaveText("idle");
  expect(errors).toEqual([]);
});

test("掴んだままコントローラーが消えたら、箱は元へ戻る", async ({ page }) => {
  await enterXR(page);
  await move(page, "right", -0.25, 0.95, -0.55);
  await trigger(page, "right", 1);
  await expect(status(page)).toHaveText("held");
  await page.evaluate(() => {
    const right = window.device.controllers.right;
    if (right) right.connected = false;
  });
  await expect(status(page)).toHaveText("idle");
});

test("XRの開始に失敗したら、セッションを残さずページ内の表示へ戻る", async ({ page }) => {
  await page.addInitScript({ path: "node_modules/iwer/build/iwer.min.js" });
  await page.addInitScript(() => {
    window.device = new IWER.XRDevice(IWER.metaQuest3);
    window.device.installRuntime({ forceInstall: true });
    WebGL2RenderingContext.prototype.makeXRCompatible = () => Promise.reject(new Error("no gpu"));
  });
  await page.goto("/");
  await page.click("#enter");
  await expect(page.locator("#notes")).toContainText("no gpu");
  await expect(page.locator("body")).toHaveAttribute("data-space", "bounded");
  expect(await page.evaluate(() => window.device.activeSession === undefined)).toBe(true);
});

test("許可を待つ間は、二重に開いたり規則を変えたりできない", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript({ path: "node_modules/iwer/build/iwer.min.js" });
  await page.addInitScript(() => {
    window.device = new IWER.XRDevice(IWER.metaQuest3);
    window.device.installRuntime({ forceInstall: true });
    const xr = navigator.xr as XRSystem;
    const request = xr.requestSession.bind(xr);
    xr.requestSession = async (...args) => {
      await new Promise((r) => setTimeout(r, 400));
      return request(...args);
    };
  });
  await page.goto("/");
  await page.click("#enter");
  await expect(page.locator("#enter")).toBeDisabled();
  await expect(page.locator("#rule")).toBeDisabled();
  await expect(page.locator("body")).toHaveAttribute("data-space", "immersive");
  await page.evaluate(() => window.device.activeSession?.end());
  await expect(page.locator("body")).toHaveAttribute("data-space", "bounded");
  expect(errors).toEqual([]);
});
