// GitHub Pagesで公開するデモのページを、dist-site/ に作る。
import { cpSync, rmSync } from "node:fs";
import { build } from "vite";

const root = new URL("..", import.meta.url).pathname;
const out = `${root}dist-site`;

rmSync(out, { recursive: true, force: true });
cpSync(`${root}site`, out, { recursive: true });
cpSync(`${root}LICENSE`, `${out}/LICENSE.txt`);
// まとめて縮めるとライセンスの表示が消えるので、three.jsの分も一緒に置く
cpSync(`${root}node_modules/three/LICENSE`, `${out}/three-LICENSE.txt`);
cpSync(`${root}node_modules/three-live/LICENSE`, `${out}/three-live-LICENSE.txt`);
for (const name of ["box-carry", "box-guide", "room-layout", "room-makeover", "dust-game"]) {
  await build({
    root: `${root}examples/${name}`,
    // どの階層に置いても動くように、相対の場所で読む
    base: "./",
    logLevel: "warn",
    build: { outDir: `${out}/${name}`, emptyOutDir: true },
  });
}
console.log("ok: dist-site");
