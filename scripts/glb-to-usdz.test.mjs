import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { usdzOf } from "./glb-to-usdz.mjs";

const glb = readFileSync("spec/cases/box.glb");

test("メートルの大きさと、上が+Yであることを保つ", async () => {
  const text = (await usdzOf(glb)).toString("latin1"); // USDZは無圧縮のzip
  expect(text).toContain("metersPerUnit = 1");
  expect(text).toContain('upAxis = "Y"');
  expect(text).toMatch(/point3f\[\] points = \[.*-?0\.1/);
});

test("画像を持つGLBは、黙って模様を落とさずに止める", async () => {
  const json = Buffer.from(
    JSON.stringify({ asset: { version: "2.0" }, images: [{ uri: "a.png" }] }),
  );
  const head = Buffer.alloc(20);
  head.writeUInt32LE(json.length, 12);
  await expect(usdzOf(Buffer.concat([head, json]))).rejects.toThrow("images");
});
