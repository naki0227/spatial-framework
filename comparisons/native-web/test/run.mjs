// 元の実装と変更後の3つを、ヘッドレスのChromiumとIWER(WebXRの模擬)で動かす。
// 先に npm run variants を実行する。実機の追跡・表示・操作感は確かめられない。
import assert from "node:assert/strict";
import puppeteer from "puppeteer-core";
import { PerspectiveCamera, Vector3 } from "three";
import { createServer } from "vite";

const VIEW = { width: 1000, height: 700 };
const browser = await puppeteer.launch({
  executablePath: process.env.CHROMIUM_PATH ?? "/opt/pw-browsers/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
  defaultViewport: VIEW,
});

function onScreen(x, y, z) {
  const camera = new PerspectiveCamera(50, VIEW.width / VIEW.height, 0.01, 100);
  camera.position.set(0, 1.5, 0.5);
  camera.lookAt(0, 0.85, -0.6);
  camera.updateMatrixWorld();
  const p = new Vector3(x, y, z).project(camera);
  return [((p.x + 1) / 2) * VIEW.width, ((1 - p.y) / 2) * VIEW.height];
}

let page;
let errors;
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const state = () => page.$eval("#status", (e) => e.textContent);
const expectState = async (expected) => {
  await page.waitForFunction((s) => document.querySelector("#status").textContent === s, { timeout: 5000 }, expected)
    .catch(async () => assert.fail(`expected ${expected}, got ${await state()}`));
};
// sceneは公開していないので、three.jsの開発者向けの通知(observe)から受け取る
const box = () =>
  page.evaluate(() => {
    const box = window.scene.getObjectByProperty("uuid", window.boxId) ?? null;
    const mesh = box ?? findBox(window.scene);
    window.boxId = mesh.uuid;
    mesh.updateWorldMatrix(true, false);
    const p = mesh.position.clone().setFromMatrixPosition(mesh.matrixWorld);
    const q = mesh.getWorldQuaternion(mesh.quaternion.clone());
    return { p: p.toArray(), q: q.toArray(), scale: mesh.scale.x };
    function findBox(scene) {
      let found;
      scene.traverse((o) => {
        if (o.geometry?.parameters?.width === 0.2) found = o;
      });
      return found;
    }
  });

async function open(url, xr) {
  page = await browser.newPage();
  errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.evaluateOnNewDocument(() => {
    window.__THREE_DEVTOOLS__ = new EventTarget();
    window.__THREE_DEVTOOLS__.addEventListener("observe", (e) => {
      if (e.detail.isScene) window.scene = e.detail;
    });
  });
  if (xr) {
    await page.evaluateOnNewDocument(() => {
      // XRButtonのofferSessionが自動で始めないように、ボタンからの開始だけを試す
      window.startIWER = () => {
        window.device = new IWER.XRDevice(IWER.metaQuest3);
        window.device.installRuntime({ forceInstall: true });
        delete Object.getPrototypeOf(navigator.xr).offerSession;
      };
    });
    const { readFile } = await import("node:fs/promises");
    const iwer = await readFile("node_modules/iwer/build/iwer.min.js", "utf8");
    await page.evaluateOnNewDocument(`${iwer};window.startIWER();`);
  }
  await page.goto(url);
  await expectState("idle");
  await sleep(150);
  if (!xr) return;
  await page.waitForFunction(() => document.querySelector("#XRButton")?.textContent === "START XR");
  await page.click("#XRButton");
  await page.waitForFunction(() => document.querySelector("#XRButton").textContent === "STOP XR");
  await sleep(200);
}

const close = async () => {
  assert.deepEqual(errors, []);
  await page.close();
};
const hand = async (name, x, y, z, turn = 0) => {
  await page.evaluate(
    (name, x, y, z, qz, qw) => {
      window.device.controllers[name].position.set(x, y, z);
      window.device.controllers[name].quaternion.set(0, 0, qz, qw);
    },
    name, x, y, z, Math.sin(turn / 2), Math.cos(turn / 2),
  );
  await sleep(100);
};
const trigger = async (name, value) => {
  await page.evaluate((name, v) => window.device.controllers[name].updateButtonValue("trigger", v), name, value);
  await sleep(100);
};
const near = (a, b, tolerance = 0.02) => assert.ok(Math.abs(a - b) < tolerance, `${a} != ${b}`);
const tilt = (q) => 2 * Math.acos(Math.min(1, Math.abs(q[3])));

async function run(name, url, { rotates, onTable, scales }) {
  // ページ: 運んで置く
  await open(url);
  await page.mouse.move(...onScreen(-0.25, 1, -0.6));
  await page.mouse.down();
  await expectState("held");
  await page.mouse.move(...onScreen(0.25, 1, -0.6), { steps: 8 });
  await page.mouse.up();
  await expectState("placed");
  // 外で離す。状態表示の上を通っても離れない
  await page.mouse.move(...onScreen(0.25, 1, -0.6));
  await page.mouse.down();
  await page.mouse.move(60, 28, { steps: 4 });
  await sleep(50);
  assert.equal(await state(), "held");
  await page.mouse.up();
  await expectState("dropped");
  if (onTable) near((await box()).p[1], 0.9);
  await close();

  // ページ: 右ドラッグの回転、ホイール、中断
  await open(url);
  await page.mouse.move(...onScreen(-0.25, 1, -0.6));
  await page.mouse.down({ button: "right" });
  await page.mouse.move(...onScreen(0, 1, -0.6), { steps: 4 });
  await page.mouse.up({ button: "right" });
  assert.equal(tilt((await box()).q) > 0.05, rotates);
  await page.mouse.move(...onScreen(-0.25, 1, -0.6));
  await page.mouse.down();
  await expectState("held");
  await page.mouse.wheel({ deltaY: -200 });
  await page.mouse.move(...onScreen(0, 1, -0.6), { steps: 4 });
  await sleep(100);
  near((await box()).scale, scales ? Math.exp(0.4) : 1);
  await page.evaluate(() => {
    const view = document.querySelector("#view");
    for (const type of ["pointercancel", "pointerleave"]) view.dispatchEvent(new PointerEvent(type, { pointerId: 1 }));
  });
  await expectState("idle");
  near((await box()).p[0], -0.25);
  near((await box()).scale, 1);
  await close();

  // XR: 箱の中に手を入れて運ぶ。手首をひねっても、課題1・2では傾かない
  await open(url, true);
  await hand("right", -0.25, 0.9, -0.6);
  await trigger("right", 1);
  await expectState("held");
  await hand("right", 0.25, 0.94, -0.6, 0.5);
  near(tilt((await box()).q), rotates ? 0.5 : 0);
  await trigger("right", 0);
  await expectState("placed");
  near((await box()).p[1], onTable ? 0.9 : 0.94);
  // 離れた所から光線で掴み、高く上げる
  await hand("right", 0.25, 0.92, 0);
  await trigger("right", 1);
  await expectState("held");
  await hand("right", 0.25, 1.6, 0);
  await trigger("right", 0);
  await expectState(onTable ? "placed" : "dropped");
  await close();

  // XR: 追跡が切れたら元へ戻り、もう一度掴める。掴んだままXRが終わっても残らない
  await open(url, true);
  const view = await page.evaluate(() => window.scene && document.querySelector("#view").width);
  await hand("right", -0.25, 0.9, -0.6);
  await trigger("right", 1);
  await expectState("held");
  await hand("right", 0.1, 1.2, -0.6);
  await page.evaluate(() => { window.device.controllers.right.connected = false; });
  await expectState("idle");
  near((await box()).p[0], -0.25);
  await trigger("right", 0);
  await page.evaluate(() => { window.device.controllers.right.connected = true; });
  await sleep(150);
  await hand("right", -0.25, 0.9, -0.6);
  await trigger("right", 1);
  await expectState("held");
  await page.evaluate(() => window.device.activeSession.end());
  await expectState("idle");
  // カメラが元の位置へ戻り、ページの操作が続けられる
  await sleep(200);
  assert.ok(view > 0);
  await page.mouse.move(...onScreen(-0.25, 1, -0.6));
  await page.mouse.down();
  await expectState("held");
  await page.mouse.up();
  await close();

  // XR: 両手
  await open(url, true);
  await hand("right", -0.2, 0.9, -0.6);
  await hand("left", -0.3, 0.9, -0.6);
  await trigger("right", 1);
  await trigger("left", 1);
  await hand("left", -0.4, 0.9, -0.6);
  near((await box()).scale, scales ? 2 : 1);
  await trigger("left", 0);
  assert.equal(await state(), "held");
  await trigger("right", 0);
  near((await box()).scale, scales ? 2 : 1);
  await close();
  console.log(`ok ${name}`);
}

const cases = {
  base: { rotates: true, onTable: false, scales: false },
  C1: { rotates: false, onTable: false, scales: false },
  C2: { rotates: false, onTable: true, scales: false },
  C3: { rotates: true, onTable: false, scales: true },
};
try {
  for (const [name, expected] of Object.entries(cases)) {
    const server = await createServer({ root: `variants/${name}`, logLevel: "error", server: { port: 0 } });
    await server.listen();
    try {
      await run(name, server.resolvedUrls.local[0], expected);
    } finally {
      await server.close();
    }
  }
} finally {
  await browser.close();
}
