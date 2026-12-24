// ヘッドレス Chrome と IWER で、掴み・運び・離し・中断を流して最終状態を出す。
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';
import puppeteer from 'puppeteer-core';

const root = new URL('..', import.meta.url);
const page = await build({
  stdin: { contents: 'import { mount } from "./src/web.ts"; import * as iwer from "iwer"; globalThis.app = { mount, iwer };', resolveDir: root.pathname },
  bundle: true, write: false, format: 'esm', target: 'chrome130',
});
const html = '<!doctype html><style>body,three-live{display:block;width:640px;height:480px}</style><body><script type="module" src="/app.js"></script>';
const engine = await readFile(new URL('node_modules/three-live/dist/three-live-sandbox-engine.min.js', root));
const files = { '/app.js': page.outputFiles[0].text, '/three-live-sandbox-engine.min.js': engine };
const server = createServer((req, res) => {
  const js = files[req.url];
  res.setHeader('content-type', js ? 'text/javascript' : 'text/html; charset=utf-8');
  res.end(js ?? html);
}).listen(0);
await new Promise((r) => server.once('listening', r));
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});

async function run(name, variant, handleInterruptions, scenario) {
  const tab = await browser.newPage();
  const problems = [];
  tab.on('pageerror', (e) => problems.push(e.message));
  if (process.env.VERBOSE) tab.on('console', (m) => console.log('   ', m.text()));
  await tab.goto(`http://localhost:${server.address().port}/`);
  const script = await readFile(new URL(`src/${variant}.scene.js`, root), 'utf8');
  const result = await tab.evaluate(drive, script, handleInterruptions, scenario).catch((e) => ({ error: e.message }));
  console.log(name.padEnd(34), JSON.stringify(result), problems.length ? problems.slice(0, 2) : '');
  await tab.close();
}

async function drive(script, handleInterruptions, scenario) {
  const { XRDevice, metaQuest3 } = app.iwer;
  const device = new XRDevice(metaQuest3);
  device.installRuntime({ forceInstall: true });
  device.position.set(0, 1.6, 0);
  const el = await app.mount(document.body, script, { handleInterruptions });
  const log = [];
  for (const type of ['xr-select-start', 'xr-select-end']) el.addEventListener(type, () => log.push(type.slice(10)));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  await el.activateAR();
  await wait(500);
  const right = device.controllers.right;
  const left = device.controllers.left;
  const press = (c, on) => c.updateButtonValue('trigger', on ? 1 : 0);
  left.position.set(-2, 1, 0);
  // 最初の選択は three-live が場面を置くために使う。何もない方向を指して消費する。
  right.position.set(0, 3, 3);
  press(right, true); await wait(150); press(right, false); await wait(300);
  const m = el.viewer.modelRootMatrix;
  // three-live は 'local' 空間（開始時の頭の位置が原点）を使うので、IWER の世界座標へ 1.6 m 足す。
  const toWorld = (p) => [0, 1, 2].map((i) => m[i] * p[0] + m[4 + i] * p[1] + m[8 + i] * p[2] + m[12 + i] + (i === 1 ? 1.6 : 0));
  const box = () => el.viewer.meshes.find((x) => x.name === 'box');
  const put = (c, p) => { const w = toWorld(p); c.position.set(...w); };
  const at = (c, p) => put(c, [p[0], p[1], p[2] + 0.3]); // 箱の手前 0.3 m から指す
  const color = () => el.viewer.gltf.materials[2].pbrMetallicRoughness.baseColorFactor;
  const state = () => {
    const c = Array.from(color()).map((v) => v.toFixed(2)).join();
    const names = { '0.23,0.51,0.96,1.00': 'idle', '0.96,0.62,0.04,1.00': 'held', '0.13,0.77,0.37,1.00': 'placed', '0.94,0.27,0.27,1.00': 'dropped' };
    return names[c] ?? c;
  };
  const report = () => {
    const t = box().transform;
    const scale = Math.hypot(t[0], t[1], t[2]);
    return {
      state: state(), pos: [t[12], t[13], t[14]].map((v) => +v.toFixed(3)), scale: +scale.toFixed(2),
      upY: +(t[5] / Math.hypot(t[4], t[5], t[6])).toFixed(3), fwdZ: +(t[10] / Math.hypot(t[8], t[9], t[10])).toFixed(3),
      grabbed: el.traitSystem.getGrabbedMeshes().length, events: log.join(' '),
    };
  };
  const steps = [];
  const start = Array.from(box().transform.slice(12, 15));
  at(right, start); await wait(200);
  press(right, true); await wait(200);
  steps.push(state());
  for (const s of scenario) {
    if (s.to) { at(right, s.to); await wait(s.ms ?? 700); }
    if (s.yaw !== undefined) { right.quaternion.set(0, Math.sin(s.yaw / 2), 0, Math.cos(s.yaw / 2)); await wait(700); }
    if (s.left) { put(left, s.left); await wait(200); }
    if (s.pressLeft !== undefined) { press(left, s.pressLeft); await wait(200); }
    if (s.release) { press(right, false); await wait(300); }
    if (s.lose) { right.connected = false; await wait(500); }
    if (s.back) { press(right, false); right.connected = true; await wait(500); }
    if (s.visibility) { device.updateVisibilityState(s.visibility); await wait(500); }
    if (s.note) steps.push({ [s.note]: report() });
  }
  return { steps, end: report() };
}

const inside = [0.25, -0.15, 0];
const carry = [{ to: [0, 0.1, 0] }, { to: inside }];
await run('base: 置く', 'base', false, [...carry, { release: true }]);
await run('base: 領域の外で離す', 'base', false, [{ to: [0, 0.1, 0] }, { release: true }]);
await run('base: 素早く運んで離す', 'base', false, [{ to: inside, ms: 30 }, { release: true }]);
await run('base: 運搬中に30度回す', 'base', false, [...carry, { yaw: 0.52 }, { release: true }]);
await run('base: 入力源が消える(素のまま)', 'base', false, [...carry, { lose: true, note: '消失中' }, { back: true }]);
await run('base: 入力源が消える(自作の補い)', 'base', true, [...carry, { lose: true, note: '消失中' }, { back: true }]);
await run('base: 非表示になる(素のまま)', 'base', false, [...carry, { visibility: 'hidden', note: '非表示' }, { visibility: 'visible' }]);
await run('base: 非表示になる(自作の補い)', 'base', true, [...carry, { visibility: 'hidden', note: '非表示' }, { visibility: 'visible' }]);
await run('c1: 30度回す', 'c1', false, [...carry, { yaw: 0.52 }, { release: true }]);
await run('c1: 100度回す', 'c1', false, [...carry, { yaw: 1.75 }, { release: true }]);
await run('c2: 高い所へ運んで離す', 'c2', false, [{ to: [0.2, 0.2, 0], note: '運搬中' }, { release: true }]);
await run('c3: 両手で広げる', 'c3', false, [
  { left: [-0.33, -0.15, 0.3] }, { pressLeft: true }, { left: [-0.37, -0.15, 0.3] }, { note: '両手' }, { pressLeft: false }, { release: true },
]);
await browser.close();
server.close();
