// 台・目標・箱のglTF(.glb)を作る。アプリの行数には数えない、画像などと同じ素材の扱い。
// 使い方: node tools/make-assets.mjs
import { writeFileSync } from "node:fs";

const linear = (hex) =>
  [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });

function box([w, h, d], color) {
  const positions = [];
  const normals = [];
  const indices = [];
  for (const axis of [0, 1, 2]) {
    for (const sign of [1, -1]) {
      const [u, v] = [(axis + 1) % 3, (axis + 2) % 3];
      const first = positions.length / 3;
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const p = [0, 0, 0];
        p[axis] = sign;
        p[u] = a * sign;
        p[v] = b;
        positions.push((p[0] * w) / 2, (p[1] * h) / 2, (p[2] * d) / 2);
        normals.push(...[0, 1, 2].map((i) => (i === axis ? sign : 0)));
      }
      indices.push(...[0, 1, 2, 0, 2, 3].map((i) => first + i));
    }
  }
  const bin = Buffer.concat([
    Buffer.from(new Float32Array(positions).buffer),
    Buffer.from(new Float32Array(normals).buffer),
    Buffer.from(new Uint16Array(indices).buffer),
  ]);
  const json = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { baseColorFactor: [...linear(color), 1], metallicFactor: 0 } }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 24, type: "VEC3", min: [-w / 2, -h / 2, -d / 2], max: [w / 2, h / 2, d / 2] },
      { bufferView: 1, componentType: 5126, count: 24, type: "VEC3" },
      { bufferView: 2, componentType: 5123, count: 36, type: "SCALAR" },
    ],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: 288, target: 34962 },
      { buffer: 0, byteOffset: 288, byteLength: 288, target: 34962 },
      { buffer: 0, byteOffset: 576, byteLength: 72, target: 34963 },
    ],
    buffers: [{ byteLength: bin.length }],
  };
  const text = Buffer.from(JSON.stringify(json));
  const padded = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
  const chunk = (type, data) => {
    const head = Buffer.alloc(8);
    head.writeUInt32LE(data.length, 0);
    head.writeUInt32LE(type, 4);
    return Buffer.concat([head, data]);
  };
  const body = Buffer.concat([chunk(0x4e4f534a, padded), chunk(0x004e4942, bin)]);
  const head = Buffer.from("glTF\0\0\0\0\0\0\0\0", "latin1");
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(body.length + 12, 8);
  return Buffer.concat([head, body]);
}

const assets = new URL("../src/main/assets/", import.meta.url);
writeFileSync(new URL("table.glb", assets), box([0.9, 0.04, 0.5], "#8d99ae"));
writeFileSync(new URL("goal.glb", assets), box([0.26, 0.006, 0.26], "#2b6777"));
writeFileSync(new URL("box.glb", assets), box([0.2, 0.2, 0.2], "#e08a3c"));
if (process.argv.includes("--colors")) {
  for (const c of ["#e08a3c", "#f2c14e", "#3fa66b"]) console.log(c, linear(c).map((v) => v.toFixed(3)));
}
