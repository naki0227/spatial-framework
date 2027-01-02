// ネイティブのアプリがJSエンジンで動かす1ファイルを、サンプルごとに作る。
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
