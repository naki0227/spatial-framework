import { expect, test } from "vitest";
import { screenMap } from "./screen-map.mjs";

test.each([1, -1])("上の行から順に、一番近い色の文字にする（高さの符号 %i）", (sign) => {
  const colors = [
    ["r", [200, 0, 0]],
    ["b", [0, 0, 200]],
  ];
  const bmp = Buffer.alloc(54 + 4 * 2 * 4);
  bmp.writeInt32LE(54, 10);
  bmp.writeInt32LE(2, 18);
  bmp.writeInt32LE(4 * sign, 22);
  bmp.writeUInt16LE(32, 28);
  // 上2行は赤と青、下2行は青と赤
  for (let y = 0; y < 4; y++)
    for (let x = 0; x < 2; x++) {
      const red = (x === 0) === y < 2;
      const row = sign > 0 ? 3 - y : y;
      bmp.set(red ? [9, 9, 190] : [190, 9, 9], 54 + (row * 2 + x) * 4);
    }
  expect(screenMap(bmp, colors, 2)).toBe("rb\nbr");
});
