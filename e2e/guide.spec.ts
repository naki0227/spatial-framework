import { spawn } from "node:child_process";
import type { Page } from "@playwright/test";
import { expect, test } from "./test.ts";

const GUIDE = "http://localhost:4174";
test.use({ viewport: { width: 600, height: 600 } });

/** その文が一度でも出るのを待つ。箱が隠れるのは0.5秒だけで、`toHaveText` の見る間隔では見落とす。 */
const appears = (page: Page, selector: string, text: string) =>
  page.waitForFunction(([at, want]) => document.querySelector(at)?.textContent === want, [
    selector,
    text,
  ] as const);

test("決定キーだけで目標を決め、箱を戻すまで案内される", async ({ page }) => {
  await page.goto(`${GUIDE}/?speed=2`);
  const title = page.locator("h1");
  await expect(title).toHaveText("目標を決めてください");
  await expect(page.locator("button")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(title).toHaveText("ここです");
  await expect(title).toHaveText("右へ 50 cm");
  await appears(page, "h1", "箱が見えません");
  await expect(title).toHaveText("右へ 50 cm");
  await expect(title).toHaveText("ここです");
  await expect(page.locator("button")).toBeFocused();
  // 600×600に収まる
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(600);
});

test("計測した箱が3Dの表示でも動き、見失うと分かる", async ({ page }) => {
  await page.goto(`${GUIDE}/room.html?speed=2`);
  const status = page.locator("#status");
  await expect(status).toHaveText("計測中");
  await appears(page, "#status", "見失っています");
  await expect(status).toHaveText("計測中");
  await expect(page.locator("#notes")).toHaveText("");
});

test("橋渡しから届いた位置を使い、止まると見失う", async ({ page }) => {
  const bridge = spawn("python3", [
    "adapters/vicon/bridge.py",
    "--replay",
    "spec/cases/vicon-still.jsonl",
  ]);
  try {
    await expect(async () => {
      expect((await fetch("http://127.0.0.1:8777/none")).status).toBe(404);
    }).toPass();
    await page.goto(`${GUIDE}/?live`);
    await expect(page.locator("h1")).toHaveText("目標を決めてください");
  } finally {
    bridge.kill();
  }
  await expect(page.locator("h1")).toHaveText("箱が見えません");
});
