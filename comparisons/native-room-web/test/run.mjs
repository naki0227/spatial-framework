// ヘッドレスのChromiumとIWER（WebXRの模擬）で、段階ごとの機能を動かす。実機の操作感は確かめられない。
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import puppeteer from "puppeteer-core";
import { PerspectiveCamera, Vector3 } from "three";
import { createServer } from "vite";

const VIEW = { width: 1000, height: 700 };
const server = await (await createServer({ logLevel: "error", server: { port: 5199 } })).listen();
const browser = await puppeteer.launch({
  executablePath: process.env.CHROMIUM_PATH ?? "/opt/pw-browsers/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
  defaultViewport: VIEW,
});
const camera = new PerspectiveCamera(50, VIEW.width / VIEW.height, 0.01, 100);
camera.position.set(0, 1.5, 0.4);
camera.lookAt(0, 0.8, -0.6);
camera.updateMatrixWorld();
const at = (x, y, z) => {
  const p = new Vector3(x, y, z).project(camera);
  return [((p.x + 1) / 2) * VIEW.width, ((1 - p.y) / 2) * VIEW.height];
};
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const errors = [];
const page = await browser.newPage();
page.on("pageerror", (e) => errors.push(e.message));
const iwer = await readFile("node_modules/iwer/build/iwer.min.js", "utf8");
await page.evaluateOnNewDocument(`${iwer};
  window.device = new IWER.XRDevice(IWER.metaQuest3);
  window.device.installRuntime({ forceInstall: true });
  delete Object.getPrototypeOf(navigator.xr).offerSession;`);
await page.goto("http://localhost:5199");
await sleep(500);

const items = () => page.evaluate(() => JSON.parse(document.body.dataset.layout));
const cell = async (id) => {
  const item = (await items()).find((i) => i.id === id);
  return item && [item.col, item.row];
};
const text = () => page.$eval("#message", (e) => e.textContent);

// ページ: ランプの上面を掴んで動かす
await page.mouse.move(...at(0.4, 1, -0.85));
await page.mouse.down();
await page.mouse.move(...at(0, 1, -0.35), { steps: 6 });
await page.mouse.up();
assert.deepEqual(await cell(3), [9, 10]);
// 重なる所へは置けない
await page.mouse.move(...at(0, 1, -0.35));
await page.mouse.down();
await page.mouse.move(...at(0.05, 1, -0.6), { steps: 6 });
await page.mouse.up();
assert.deepEqual(await cell(3), [9, 10]);
assert.equal(await text(), "そこには置けません");
// 中断で戻る
await page.mouse.move(...at(0, 1, -0.35));
await page.mouse.down();
await page.mouse.move(...at(0.4, 1, -0.35), { steps: 6 });
await page.evaluate(() =>
  document.querySelector("#view").dispatchEvent(new PointerEvent("pointercancel", { pointerId: 1 })),
);
await page.mouse.up();
assert.deepEqual(await cell(3), [9, 10]);

// 元に戻す・やり直す
await page.click("#undo");
assert.deepEqual(await cell(3), [17, 0]);
await page.click("#redo");
assert.deepEqual(await cell(3), [9, 10]);

// 足す・回す・片づける
await page.click("#catalog button:nth-child(4)");
assert.deepEqual(await cell(4), [6, 0]);
await page.click("#turn");
assert.equal((await items())[4].turned, true);
await page.click("#remove");
assert.equal((await items()).length, 4);
await page.click("#undo");
assert.equal((await items()).length, 5);
await page.click("#undo");
await page.click("#undo");
assert.equal((await items()).length, 4);

// WebXR: コントローラーで動かす
await page.waitForFunction(() => document.querySelector("#XRButton")?.textContent === "START XR");
await page.click("#XRButton");
await page.waitForFunction(() => document.querySelector("#XRButton").textContent === "STOP XR");
const hand = async (x, y, z, trigger) => {
  await page.evaluate((x, y, z, t) => {
    window.device.controllers.right.position.set(x, y, z);
    window.device.controllers.right.updateButtonValue("trigger", t);
  }, x, y, z, trigger);
  await sleep(120);
};
await hand(0, 0.9, -0.35, 0);
await hand(0, 0.9, -0.35, 1);
await hand(0.4, 1.3, -0.35, 1);
await hand(0.4, 1.3, -0.35, 0);
assert.deepEqual(await cell(3), [17, 10]);
// 開き直しても残り、壊れていれば使わない
await page.reload();
await sleep(500);
assert.deepEqual(await cell(3), [17, 10]);
await page.evaluate(() => localStorage.setItem("room", "{"));
await page.reload();
await sleep(500);
assert.deepEqual(await cell(3), [17, 0]);
assert.deepEqual(errors, []);
console.log("ok");
await browser.close();
await server.close();
