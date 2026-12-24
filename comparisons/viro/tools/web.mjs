// ヘッドレス Chrome で Viro の Web 版（平面 canvas）を動かし、ポインターで運ぶ・離す・取り消すを流す。
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { build } from 'esbuild';
import puppeteer from 'puppeteer-core';

const root = new URL('..', import.meta.url);
const wasm = new URL('node_modules/@reactvision/viro-web-renderer/wasm/', root);
const bundle = await build({
  stdin: {
    resolveDir: root.pathname, loader: 'tsx',
    contents: `
      import { createRoot } from 'react-dom/client';
      import { WebApp } from './src/app.web';
      import * as base from './src/base'; import * as c1 from './src/c1';
      import * as c2 from './src/c2'; import * as c3 from './src/c3';
      const { BoxCarry } = { base, c1, c2, c3 }[location.hash.slice(1)];
      window.seen = [];
      const scene = () => <BoxCarry onStateChange={(state, position) => window.seen.push([state, ...position.map((v) => +v.toFixed(3))])} />;
      createRoot(document.getElementById('root')).render(<WebApp scene={scene} rendererOptions={{ assetBaseUrl: location.origin + '/wasm/' }} />);`,
  },
  bundle: true, write: false, format: 'esm', target: 'chrome130', jsx: 'automatic',
  resolveExtensions: ['.web.tsx', '.web.ts', '.web.js', '.tsx', '.ts', '.js', '.json'],
  alias: { 'react-native': 'react-native-web' },
  loader: { '.js': 'jsx', '.png': 'dataurl', '.jpg': 'dataurl' },
  define: { 'process.env.NODE_ENV': '"production"', __DEV__: 'false', global: 'globalThis' },
});
const types = { '.js': 'text/javascript', '.wasm': 'application/wasm' };
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://x').pathname;
  if (path === '/app.js') return res.setHeader('content-type', 'text/javascript').end(bundle.outputFiles[0].text);
  if (path.startsWith('/wasm/')) {
    const data = await readFile(new URL(path.slice(6), wasm)).catch(() => null);
    return res.writeHead(data ? 200 : 404, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(data);
  }
  res.setHeader('content-type', 'text/html; charset=utf-8');
  res.end('<!doctype html><body style="margin:0"><div id="root" style="display:flex;width:800px;height:600px"></div><script type="module" src="/app.js"></script>');
}).listen(0);
await new Promise((r) => server.once('listening', r));
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function run(name, variant, scenario) {
  const tab = await browser.newPage();
  await tab.setViewport({ width: 800, height: 600 });
  const problems = [];
  tab.on('pageerror', (e) => problems.push(e.message));
  if (process.env.VERBOSE) tab.on('console', (m) => console.log('   ', m.text()));
  await tab.goto(`http://localhost:${server.address().port}/#${variant}`);
  await wait(4000);
  if (process.env.SHOT) await tab.screenshot({ path: `${process.env.SHOT}/${variant}.png` });
  await scenario(tab.mouse, tab);
  await wait(300);
  console.log(name.padEnd(28), JSON.stringify(await tab.evaluate(() => window.seen)), problems.slice(0, 2).join(' | '));
  await tab.close();
}
const from = [313, 353]; // 箱の画面上の位置
const over = [487, 353]; // 目標領域の上に置いたときの位置
const move = async (mouse, to) => { await mouse.move(...to, { steps: 15 }); await wait(400); };
const grab = async (mouse) => { await mouse.move(...from); await wait(200); await mouse.down(); await wait(300); };
const touch = async (tab) => {
  const cdp = await tab.createCDPSession();
  return (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
};

for (const variant of ['base', 'c1', 'c2']) {
  await run(`${variant}: 置く`, variant, async (m) => { await grab(m); await move(m, over); await m.up(); });
  await run(`${variant}: 高い所で離す`, variant, async (m) => { await grab(m); await move(m, [487, 250]); await m.up(); });
}
await run('base: 非表示になる', 'base', async (m, tab) => {
  await grab(m); await move(m, over);
  await tab.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await wait(300); await m.up();
});
await run('base: 入力の取り消し', 'base', async (_m, tab) => {
  const send = await touch(tab);
  await send('touchStart', [from]); await wait(300);
  for (let i = 1; i <= 10; i++) { await send('touchMove', [[from[0] + i * 17.4, from[1]]]); await wait(30); }
  await wait(300); await send('touchCancel', []);
});
await run('c3: 2本指で広げる', 'c3', async (_m, tab) => {
  const send = await touch(tab);
  const pair = (d) => [[from[0] - d, from[1]], [from[0] + d, from[1]]];
  await send('touchStart', pair(15)); await wait(300);
  for (let d = 16; d <= 30; d++) { await send('touchMove', pair(d)); await wait(30); }
  await wait(300);
  if (process.env.SHOT) await tab.screenshot({ path: `${process.env.SHOT}/c3-pinched.png` });
  await send('touchEnd', []);
});
await browser.close();
server.close();
