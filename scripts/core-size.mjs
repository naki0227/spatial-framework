// Coreの大きさと、依存が入り込んでいないことを確かめる。
import { gzipSync } from "node:zlib";
import { build } from "esbuild";

const LIMIT = 3 * 1024;
const { outputFiles, metafile } = await build({
  entryPoints: ["packages/core/src/index.ts"],
  bundle: true,
  minify: true,
  format: "esm",
  platform: "neutral",
  target: "es2022",
  write: false,
  metafile: true,
});
const foreign = Object.keys(metafile.inputs).filter((path) => !path.startsWith("packages/core/"));
const size = gzipSync(outputFiles[0].contents).length;
console.log(`core: ${outputFiles[0].contents.length} B, gzip ${size} B (limit ${LIMIT} B)`);
if (foreign.length > 0 || size > LIMIT) {
  console.error(foreign.length > 0 ? `core must not depend on: ${foreign}` : "core is too large");
  process.exit(1);
}
