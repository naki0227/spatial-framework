import type { Pose } from "./view.ts";

const COLORS = { puff: "#d6cbe0", hop: "#f0dcb4", big: "#b4c5d6", fluff: "#e6dfee" };

/**
 * 見た目を作る、three-liveのコード。どの端末でも、このまま使う。
 *
 * ほこりは、半径1・底が原点の大きさで作り、`Pose` の大きさを掛けて使う。
 * three-live 2.3.1は、素材が複数ある物を別々の物に分けるので、素材は1つにし、色は小さな画像（横が色、縦が明るさ）から取る。
 * 頂点に色を付けると、iPhoneのアプリでは色が出ない（実験12）。
 * 形を使い回しても、頂点は物の数だけ数えられる。全部で10万までなので、細かくしすぎない。
 */
export function sceneCode(poses: readonly Pose[], room: boolean): string {
  return `
// 横に色、縦に明るさを並べた8×8の画像。点ごとに、画像のどこを見るかを決める
const SIZE = 8, palette = [], pixels = new Uint8Array(SIZE * SIZE * 4).fill(255);
const column = (color) => {
  if (!palette.includes(color)) {
    const x = palette.push(color) - 1;
    for (let y = 0; y < SIZE; y++) {
      const c = new THREE.Color(color).multiplyScalar(0.72 + (0.28 * y) / (SIZE - 1));
      const hex = c.getHex();
      pixels.set([hex >> 16, (hex >> 8) & 255, hex & 255], (y * SIZE + x) * 4);
    }
  }
  return palette.indexOf(color);
};
const join = (parts) => {
  const all = { position: [], normal: [], uv: [] }, index = [];
  for (const [g, color, shade] of parts) {
    const u = (column(color) + 0.5) / SIZE;
    const p = g.attributes.position.array, first = all.position.length / 3;
    all.position.push(...p);
    all.normal.push(...g.attributes.normal.array);
    for (const i of g.index.array) index.push(first + i);
    for (let i = 0; i < p.length; i += 3) {
      const t = shade ? Math.min(1, Math.max(0, p[i + 1] / 1.5)) : 1;
      all.uv.push(u, (t * (SIZE - 1) + 0.5) / SIZE);
    }
  }
  const out = new THREE.BufferGeometry();
  for (const [name, list] of Object.entries(all))
    out.setAttribute(name, new THREE.BufferAttribute(new Float32Array(list), name === "uv" ? 2 : 3));
  return out.setIndex(index);
};
const ball = (r, x, y, z, fine = 9) => new THREE.SphereGeometry(r, fine, Math.ceil(fine * 0.7)).translate(x, y, z);
// 球の表面に、むらなく点を置く
const around = (n, i) => {
  const y = 1 - (2 * i + 1) / n, r = Math.sqrt(1 - y * y), a = i * 2.39996;
  return new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
};
const up = new THREE.Vector3(0, 1, 0);
const dust = (color, hairs) => {
  const parts = [[ball(0.78, 0, 0.92, 0, 16), color, true]];
  for (let i = 0; i < 16; i++) {
    const d = around(16, i);
    parts.push([ball(0.3 + 0.05 * (i % 3), d.x * 0.62, 0.95 + d.y * 0.55, d.z * 0.6), color, true]);
  }
  for (let i = 0; i < hairs; i++) {
    const d = around(hairs, i);
    // 顔の前には、毛を出さない
    if (d.z > 0.55) continue;
    const g = new THREE.ConeGeometry(0.035, 0.42, 3, 1, true);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, d));
    parts.push([g.translate(d.x * 0.98, 0.95 + d.y * 0.88, d.z * 0.98), color, true]);
  }
  for (const side of [-1, 1]) {
    parts.push([ball(0.13, side * 0.3, 1.05, 0.9).scale(1, 1.2, 1).translate(0, -0.21, 0), "#4a4458", false]);
    parts.push([ball(0.045, side * 0.3 + 0.045, 1.12, 1.02, 6), "#ffffff", false]);
    parts.push([ball(0.1, side * 0.52, 0.82, 0.8, 8), "#eeb9b4", false]);
  }
  return join(parts);
};
const shapes = {
  puff: dust("${COLORS.puff}", 46),
  hop: dust("${COLORS.hop}", 22),
  big: dust("${COLORS.big}", 70),
  fluff: join([[ball(1, 0, 0, 0, 7), "${COLORS.fluff}", false]]),
};
const colors = new THREE.DataTexture(pixels, SIZE, SIZE);
colors.colorSpace = THREE.SRGBColorSpace;
colors.magFilter = colors.minFilter = THREE.LinearFilter;
colors.needsUpdate = true;
const soft = new THREE.MeshStandardMaterial({ map: colors, roughness: 1 });
for (const [name, kind, x, y, z, turn, size] of ${JSON.stringify(
    poses.map((p) => [p.name, p.kind, p.x, p.y, p.z, p.turn, p.width]),
  )}) {
  const mesh = new THREE.Mesh(shapes[kind], soft);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.position.set(x, y, z);
  mesh.rotation.y = turn;
  mesh.scale.setScalar(size);
  scene.add(mesh);
}
${room ? ROOM : ""}`;
}

/** カメラを使わない時の部屋。棚の下から、ほこりが出てくる。 */
const ROOM = `
const box = (name, w, h, d, x, y, z, color) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, roughness: 1 }));
  m.name = name; m.position.set(x, y, z); m.receiveShadow = true; m.castShadow = name === "shelf"; scene.add(m);
};
for (let i = 0; i < 16; i++)
  box("floor", 0.496, 0.04, 7, (i - 7.5) * 0.5, -0.021, 0, ["#e6d8c3", "#e9dcc9", "#e3d4bd"][i % 3]);
box("wall", 8, 3, 0.05, 0, 1.5, -2.6, "#e9e3ea");
box("skirting", 8, 0.1, 0.03, 0, 0.05, -2.56, "#f6f2ee");
box("shelf", 2.2, 0.62, 0.4, 0, 0.73, -2.35, "#cbb59b");
for (const x of [-0.72, 0, 0.72]) box("shelf", 0.68, 0.52, 0.02, x, 0.73, -2.14, "#d9c6ae");
for (const x of [-0.95, 0.95]) box("shelf", 0.06, 0.42, 0.06, x, 0.21, -2.25, "#b39c81");
const rug = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 0.012, 48), new THREE.MeshStandardMaterial({ color: "#c9d6dc", roughness: 1 }));
rug.name = "rug"; rug.position.set(0, 0.004, -0.3); rug.receiveShadow = true; scene.add(rug);`;
