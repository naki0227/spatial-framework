// 1) 普通の Chrome で対応判定と代替表示を確かめる。
// 2) visionOS シェルの代わりに JSB を受ける模擬を差し込み、イベントがアプリへ届いた後の処理だけを確かめる。
import { createServer } from 'node:http';
import { build } from 'esbuild';
import puppeteer from 'puppeteer-core';

const root = new URL('..', import.meta.url);
const bundle = await build({
  stdin: {
    resolveDir: root.pathname, loader: 'tsx',
    contents: `
      import { createRoot } from 'react-dom/client';
      import { App, missing } from './src/app';
      import * as base from './src/base'; import * as c1 from './src/c1';
      import * as c2 from './src/c2'; import * as c3 from './src/c3';
      const { BoxCarry } = { base, c1, c2, c3 }[location.hash.slice(1)];
      window.seen = []; window.missing = missing;
      const scene = () => <BoxCarry onStateChange={(s, p) => window.seen.push([s, ...[p.x, p.y, p.z].map((v) => +v.toFixed(3))])} />;
      createRoot(document.getElementById('root')).render(<App scene={scene} />);`,
  },
  bundle: true, write: false, format: 'esm', target: 'chrome130', jsx: 'automatic', splitting: false,
  define: { 'process.env.NODE_ENV': '"production"' },
});
const server = createServer((req, res) => {
  const js = req.url === '/app.js';
  res.setHeader('content-type', js ? 'text/javascript' : 'text/html; charset=utf-8');
  res.end(js ? bundle.outputFiles[0].text : '<!doctype html><body><div id="root"></div><script type="module" src="/app.js"></script>');
}).listen(0);
await new Promise((r) => server.once('listening', r));
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function open(variant, shell) {
  const tab = await browser.newPage();
  tab.on('pageerror', (e) => console.log('  pageerror', e.message));
  if (process.env.VERBOSE) tab.on('console', (m) => console.log('   ', m.text().slice(0, 300)));
  if (shell) {
    await tab.setUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 WSAppShell/2.0.0 WebSpatial/2.0.0');
    await tab.evaluateOnNewDocument(() => {
      let next = 0;
      window.calls = [];
      window.webkit = { messageHandlers: { bridge: { postMessage: async (text) => {
        const [name, body] = [text.slice(0, text.indexOf('::')), text.slice(text.indexOf('::') + 2)];
        const message = body ? JSON.parse(body) : {};
        const id = `fake-${++next}`;
        window.calls.push({ name, message, id });
        return { id };
      } } } };
    });
  }
  await tab.goto(`http://localhost:${server.address().port}/#${variant}`);
  await wait(1500);
  return tab;
}

const plain = await open('base', false);
console.log('普通の Chrome:', JSON.stringify(await plain.evaluate(() => ({ missing: window.missing(), text: document.body.innerText }))));

async function run(name, variant, steps) {
  const tab = await open(variant, true);
  const result = await tab.evaluate(async (steps) => {
    const id = window.calls.filter((c) => c.name === 'CreateSpatialEntity').at(-1).id; // 最後に作るのが箱
    const points = 1360; // SDK の既定の換算（1 m あたりのポイント数）
    for (const [type, x] of steps) {
      const detail =
        type === 'spatialdragstart' ? { startLocation3D: { x: 0, y: 0, z: 0 }, globalLocation3D: { x: 0, y: 0, z: 0 } }
        : type === 'spatialdrag' ? { translation3D: { x: x[0] * points, y: -x[1] * points, z: x[2] * points } }
        : type === 'spatialmagnify' ? { magnification: x } : {};
      window.__SpatialWebEvent({ id, data: { type, detail } });
      await new Promise((r) => setTimeout(r, 50));
    }
    const sent = window.calls.filter((c) => c.name === 'UpdateEntityProperties' && c.message.entityId === id).at(-1).message.transform;
    return { seen: window.seen, sent: { pos: [12, 13, 14].map((i) => +sent[i].toFixed(3)), scale: +sent[0].toFixed(2) } };
  }, steps);
  console.log(name.padEnd(30), JSON.stringify(result));
  await tab.close();
}
const start = ['spatialdragstart'];
const end = ['spatialdragend'];
await run('base: 置く', 'base', [start, ['spatialdrag', [0.2, 0.2, 0]], ['spatialdrag', [0.5, 0, 0]], end]);
await run('base: 領域の外で離す', 'base', [start, ['spatialdrag', [0.2, 0.2, 0]], end]);
await run('base: 終了が届かない場合', 'base', [start, ['spatialdrag', [0.5, 0, 0]]]);
await run('c1: 運搬中に回転も届く場合', 'c1', [start, ['spatialdrag', [0.5, 0, 0]], ['spatialrotate'], end]);
await run('c2: 高い所へ運んで離す', 'c2', [start, ['spatialdrag', [0.45, 0.3, 0]], end]);
await run('c3: 両手で広げる', 'c3', [['spatialmagnify', 1.2], ['spatialmagnify', 1.5], ['spatialmagnifyend']]);
await browser.close();
server.close();
