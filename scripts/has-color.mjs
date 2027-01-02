// 画面の下半分に、指定した色の物が映っているかを確かめる。アプリが「開いた」と言っても、
// 何も映っていないことがあるため（docs/experiments/09-floor-height.md）。
// 使い方: node scripts/has-color.mjs <画面.bmp> <r,g,b> [最低の割合。小さい物を探す時に下げる]
import { readFileSync } from "node:fs";

const NEAR = 30;
const ENOUGH = 0.02;

/** @param {Buffer} bmp @param {number[]} color */
export function share(bmp, color) {
  const [start, width, height] = [10, 18, 22].map((at) => bmp.readInt32LE(at));
  const bytes = bmp.readUInt16LE(28) / 8;
  const stride = Math.ceil((width * bytes) / 4) * 4;
  const rows = Math.abs(height);
  let found = 0;
  let all = 0;
  for (let row = 0; row < rows; row++) {
    // 高さが正なら、下の行から並ぶ
    if ((height > 0 ? rows - 1 - row : row) < rows / 2) continue;
    for (let x = 0; x < width; x++) {
      const at = start + row * stride + x * bytes;
      const near = color.every((value, i) => Math.abs((bmp[at + 2 - i] ?? 0) - value) < NEAR);
      if (near) found++;
      all++;
    }
  }
  return found / all;
}

const [file, color, least = ENOUGH] = process.argv.slice(2);
if (import.meta.main && file && color) {
  const seen = share(readFileSync(file), color.split(",").map(Number));
  console.log(`${color}: ${(seen * 100).toFixed(2)}% of the lower half`);
  if (seen < Number(least)) process.exit(1);
}
