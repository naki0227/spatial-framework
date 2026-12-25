import { expect, test } from "vitest";
import { share } from "./has-color.mjs";

/** 上半分と下半分の色が違う、2×2の画面。 */
function screen(top, bottom, { flipped = false, bytes = 3 } = {}) {
  const stride = Math.ceil((2 * bytes) / 4) * 4;
  const bmp = Buffer.alloc(54 + stride * 2);
  bmp.writeInt32LE(54, 10);
  bmp.writeInt32LE(2, 18);
  bmp.writeInt32LE(flipped ? -2 : 2, 22);
  bmp.writeUInt16LE(bytes * 8, 28);
  const rows = flipped ? [top, bottom] : [bottom, top];
  rows.forEach(([r, g, b], row) => {
    for (const x of [0, 1]) bmp.set([b, g, r], 54 + row * stride + x * bytes);
  });
  return bmp;
}

const box = [150, 88, 37];
const wall = [220, 220, 220];

test.each([{}, { flipped: true }, { bytes: 4 }])("下半分だけを見て、色の割合を返す %o", (form) => {
  expect(share(screen(wall, box, form), box)).toBe(1);
  expect(share(screen(box, wall, form), box)).toBe(0);
});
