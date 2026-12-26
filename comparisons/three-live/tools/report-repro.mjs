// three-liveへ報告する2件の、最小の再現。掴みはuserData.xr.grabだけで、こちらの補いは使わない。
// 使い方: CHROME=<Chromeの場所> node tools/report-repro.mjs
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { build } from 'esbuild';
import puppeteer from 'puppeteer-core';

const root = new URL('..', import.meta.url);
const SCENE = `
scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 2));
const box = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), new THREE.MeshStandardMaterial({ color: 0x3b82f6 }));
box.name = 'box';
box.position.set(-0.25, -0.15, 0);
box.userData.xr = { grab: '1-hand' };
scene.add(box);
`;
const page = await build({
  stdin: {
    contents: `import { ThreeLiveElement } from 'three-live'; import 'three-live/xr-engine'; import 'three-live/spatial';
      import * as iwer from 'iwer'; ThreeLiveElement.sandboxEngineSrc = '/engine.js'; globalThis.iwer = iwer;`,
    resolveDir: root.pathname,
  },
  bundle: true, write: false, format: 'esm', target: 'chrome130',
});
const files = {
  '/app.js': page.outputFiles[0].text,
  '/engine.js': await readFile(new URL('node_modules/three-live/dist/three-live-sandbox-engine.min.js', root)),
};
const html = '<!doctype html><style>body,three-live{display:block;width:640px;height:480px}</style><body><script type="module" src="/app.js"></script>';
const server = createServer((req, res) => {
  res.setHeader('content-type', files[req.url] ? 'text/javascript' : 'text/html; charset=utf-8');
  res.end(files[req.url] ?? html);
}).listen(0);
await new Promise((r) => server.once('listening', r));
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});

async function drive(sceneScript, { face = 0, yaw = 0, move, lose, hide }) {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const mul = (a, b) => Array.from({ length: 16 }, (_, i) => [0, 1, 2, 3].reduce((s, k) => s + a[(i % 4) + k * 4] * b[k + 4 * Math.floor(i / 4)], 0));
  // 回転と平行移動だけの行列の逆
  const inv = (m) => {
    const t = [0, 1, 2].map((r) => -(m[r * 4] * m[12] + m[r * 4 + 1] * m[13] + m[r * 4 + 2] * m[14]));
    return [m[0], m[4], m[8], 0, m[1], m[5], m[9], 0, m[2], m[6], m[10], 0, ...t, 1];
  };
  const spin = (o, a) => o.quaternion.set(0, Math.sin(a / 2), 0, Math.cos(a / 2));
  const device = new iwer.XRDevice(iwer.metaQuest3);
  device.installRuntime({ forceInstall: true });
  device.position.set(0, 1.6, 0);
  spin(device, face);
  const el = document.createElement('three-live');
  for (const [k, v] of Object.entries({ ar: '', 'ar-modes': 'webxr', 'ar-scale': 'fixed', 'xr-hands': 'gestures', capabilities: 'scripts camera sensors' })) el.setAttribute(k, v);
  const events = [];
  for (const type of ['xr-select-start', 'xr-select-end']) el.addEventListener(type, () => events.push(type));
  const loaded = new Promise((r) => el.addEventListener('load', r, { once: true }));
  document.body.append(el);
  await el.executeScript(sceneScript);
  await loaded;
  await el.activateAR();
  await wait(500);
  const { left, right } = device.controllers;
  const trigger = (on) => right.updateButtonValue('trigger', on ? 1 : 0);
  left.position.set(-2, 1, 3);
  // 最初の選択は、場面を置くために使われる
  right.position.set(0, 3, 3); trigger(true); await wait(150); trigger(false); await wait(300);
  const model = Array.from(el.viewer.modelRootMatrix);
  const box = () => Array.from(el.viewer.meshes.find((m) => m.name === 'box').transform);
  const hand = () => Array.from(el.inputManager.handPoses.right.matrix);
  // 場面の座標の点を、模擬装置の座標へ（'local' は開始時の頭が原点）
  const place = (p) => {
    const w = [0, 1, 2].map((i) => model[i] * p[0] + model[4 + i] * p[1] + model[8 + i] * p[2] + model[12 + i]);
    right.position.set(w[0], w[1] + 1.6, w[2]);
  };
  const heading = Math.atan2(model[8], model[10]);
  const start = box();
  const from = [start[12], start[13], start[14] + 0.3];
  place(from); spin(right, heading); await wait(300);
  trigger(true); await wait(300);
  const held = () => el.traitSystem.getGrabbedMeshes().length;
  const grabbed = held();
  const h0 = hand();
  if (move) { place(from.map((v, i) => v + move[i])); await wait(1200); }
  if (yaw) { spin(right, heading + yaw); await wait(1200); }
  const h1 = hand();
  const xyz = (m) => m.slice(12, 15).map((v) => +v.toFixed(3));
  const out = { grabbed, modelYawDeg: Math.round((Math.atan2(model[8], model[10]) * 180) / Math.PI), modelPosition: xyz(model) };
  if (move || yaw) {
    out.from = xyz(start);
    out.actual = xyz(box());
    out.expected = xyz(mul(mul(inv(model), mul(h1, inv(h0))), mul(model, start)));
    out.ignoringModelRoot = xyz(mul(mul(h1, inv(h0)), start));
  }
  if (lose) { right.connected = false; await wait(1000); }
  if (hide) { device.updateVisibilityState('hidden'); await wait(1000); }
  if (lose || hide) {
    out.whileInterrupted = { held: held(), events: events.slice(2) };
    trigger(false);
    if (lose) right.connected = true; else device.updateVisibilityState('visible');
    await wait(600);
    out.afterReturn = { held: held(), events: events.slice(2) };
  }
  return out;
}

async function run(name, options) {
  const context = await browser.createBrowserContext();
  const tab = await context.newPage();
  await tab.goto(`http://localhost:${server.address().port}/`);
  await tab.waitForFunction('globalThis.iwer');
  const result = await tab.evaluate(drive, SCENE, options).catch((e) => ({ error: e.message }));
  console.log(name, JSON.stringify(result));
  await context.close();
}
await run('A1 rotate the hand 30 deg in place:', { yaw: Math.PI / 6 });
await run('A2 move the hand 0.2 m, model not rotated:', { move: [0.2, 0, 0] });
await run('A3 move the hand 0.2 m, user started facing 90 deg away:', { move: [0.2, 0, 0], face: Math.PI / 2 });
await run('B1 input source disappears while holding:', { lose: true });
await run('B2 session becomes hidden while holding:', { hide: true });
await browser.close();
server.close();
