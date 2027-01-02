// ネイティブのアプリがJSエンジンで動かす1ファイルを、サンプルごとに作る。
import { readFileSync, writeFileSync } from "node:fs";
import { build } from "esbuild";

for (const name of ["box-carry", "room-layout", "dust-game"]) {
  await build({
    entryPoints: [`examples/${name}/src/native.ts`],
    bundle: true,
    format: "iife",
    target: "es2022",
    outfile: `examples/${name}/dist-native/app.js`,
    logLevel: "info",
  });
}

// アプリの中で見せる、ライセンスの全文
const licenses = {
  "ほこりとり60（spatial-framework）": "LICENSE",
  "three-live": "node_modules/three-live/LICENSE",
  "three.js": "node_modules/three/LICENSE",
};
writeFileSync(
  "examples/dust-game/dist-native/licenses.txt",
  Object.entries(licenses)
    .map(([name, file]) => `${name}\n\n${readFileSync(file, "utf8").trim()}\n`)
    .join("\n\n"),
);
