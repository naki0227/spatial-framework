// Three-Liveで作ったGLBを、このフレームワークで掴めるか確かめる。
// 先に ../three-live で npm ci --ignore-scripts。リポジトリのルートから実行する。
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import { build } from "esbuild";
import { PerspectiveCamera, Vector3 } from "three";

const here = import.meta.dirname;
const out = mkdtempSync(join(tmpdir(), "layer-"));
let glb;
try {
  const cli = join(here, "../three-live/node_modules/.bin/three-live");
  execFileSync(cli, ["convert", join(here, "mug.scene.js"), "-o", join(out, "mug.glb")], { stdio: "inherit" });
  glb = readFileSync(join(out, "mug.glb"));
} finally {
  rmSync(out, { recursive: true });
}
const gltf = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)));
console.log(`glb ${glb.length} B, required extensions: ${gltf.extensionsRequired ?? "none"}`);

const { outputFiles } = await build({ entryPoints: [join(here, "app.ts")], bundle: true, write: false, format: "esm" });
const html = '<!doctype html><style>body{margin:0}canvas{display:block;width:1000px;height:700px}</style><canvas></canvas><script type="module" src="/app.js"></script>';
const files = { "/": ["text/html", html], "/app.js": ["text/javascript", outputFiles[0].text], "/mug.glb": ["model/gltf-binary", glb] };
const server = createServer((req, res) => {
  const [type, body] = files[req.url] ?? ["text/plain", ""];
  res.writeHead(files[req.url] ? 200 : 404, { "content-type": type }).end(body);
}).listen(0);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  const loaded = page.waitForResponse("**/mug.glb");
  await page.goto(`http://localhost:${server.address().port}/`);
  await loaded;
  await page.waitForTimeout(500);

  const at = (x, y, z) => {
    const camera = new PerspectiveCamera(50, 1000 / 700, 0.01, 100);
    camera.position.set(0, 1.5, 0.5);
    camera.lookAt(0, 0.85, -0.6);
    camera.updateMatrixWorld();
    const p = new Vector3(x, y, z).project(camera);
    return [((p.x + 1) / 2) * 1000, ((1 - p.y) / 2) * 700];
  };
  const state = () => page.evaluate(() => ({ log: [...log], p: mug.pose.p }));

  await page.mouse.move(...at(-0.25, 0.9, -0.53));
  await page.mouse.down();
  await page.mouse.move(...at(0.25, 0.9, -0.53), { steps: 8 });
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await page.mouse.up();
  const moved = await state();
  assert.deepEqual(moved.log, ["start", "end:released"]);
  assert.ok(Math.abs(moved.p[0] - 0.25) < 0.05 && Math.abs(moved.p[1] - 0.89) < 1e-6, `${moved.p}`);

  await page.mouse.down();
  await page.locator("canvas").dispatchEvent("pointercancel", { pointerId: 1 });
  assert.deepEqual((await state()).log.slice(2), ["start", "end:cancelled"]);
  console.log("ok: grab, plane constraint, released / cancelled", moved.p);
} finally {
  await browser.close();
  server.close();
}
