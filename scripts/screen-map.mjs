// 画面を、文字の粗い地図にして出す。画面の画像は公開しない決まりなので、CIで何がどこに映ったかは、これで見る。
// 使い方: node scripts/screen-map.mjs <画面.bmp> <文字=r,g,b>...
import { readFileSync } from "node:fs";

const COLUMNS = 60;

/** @param {Buffer} bmp @param {[string, number[]][]} colors 一番近い色の文字にする */
export function screenMap(bmp, colors, columns = COLUMNS) {
  const [start, width, height] = [10, 18, 22].map((at) => bmp.readInt32LE(at));
  const bytes = bmp.readUInt16LE(28) / 8;
  const stride = Math.ceil((width * bytes) / 4) * 4;
  const rows = Math.abs(height);
  // 文字は縦長なので、縦は横の倍の幅で拾う
  const step = width / columns;
  const lines = [];
  for (let y = step; y < rows; y += step * 2) {
    let line = "";
    for (let x = step / 2; x < width; x += step) {
      const row = height > 0 ? rows - 1 - Math.floor(y) : Math.floor(y);
      const at = start + row * stride + Math.floor(x) * bytes;
      const far = ([, color]) =>
        color.reduce((sum, value, i) => sum + ((bmp[at + 2 - i] ?? 0) - value) ** 2, 0);
      line += colors.reduce((a, b) => (far(b) < far(a) ? b : a))[0];
    }
    lines.push(line);
  }
  return lines.join("\n");
}

const [file, ...names] = process.argv.slice(2);
if (import.meta.main && file)
  console.log(
    screenMap(
      readFileSync(file),
      names.map((name) => [name.slice(0, 1), name.slice(2).split(",").map(Number)]),
    ),
  );
