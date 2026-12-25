// GLBを、visionOS（RealityKit）が読めるUSDZに変換する。同じ名前で、出力先のフォルダに置く。
// 使い方: node scripts/glb-to-usdz.mjs <出力先> <file.glb>...
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { pathToFileURL } from "node:url";
import { USDZExporter } from "three/addons/exporters/USDZExporter.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

/** @param {Buffer} glb */
export async function usdzOf(glb) {
  const { images } = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString());
  // 画像の変換にはブラウザの描画が要る。黙って模様を落とさず、止める
  if (images?.length) throw new Error("GLB with images is not supported yet");
  const data = glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength);
  const { scene } = await new GLTFLoader().parseAsync(data, "");
  return Buffer.from(
    await new USDZExporter().parseAsync(scene, { includeAnchoringProperties: false }),
  );
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [out, ...files] = process.argv.slice(2);
  mkdirSync(out, { recursive: true });
  for (const file of files) {
    const to = join(out, basename(file).replace(/\.glb$/, ".usdz"));
    writeFileSync(to, await usdzOf(readFileSync(file)));
    console.log(to);
  }
}
