import type { Item, KindName, Layout } from "./layout.ts";

const PREFIX = "item-";
export const MARK = "mark";
export const nameOf = (id: number): string => `${PREFIX}${id}`;

/** three-liveの家具の部品と、渡す値。w・d・hはメートル */
const PARTS: Record<KindName, string> = {
  sofa: "new F.SofaGeometry({ width: w, depth: d, height: h, throwPillows: 0 })",
  table: "new F.TableGeometry({ width: w, depth: d, height: h })",
  chair: "new F.ChairGeometry({ width: w, depth: d, height: h })",
  bed: "new F.BedGeometry({ width: w, length: d, headboardHeight: h })",
  desk: "new F.DeskGeometry({ width: w, depth: d, height: h })",
  cabinet: "new F.CredenzaGeometry({ width: w, depth: d, height: h })",
  lamp: "new F.LampGeometry({ mount: 'floor', height: h })",
  rug: "new F.RugGeometry({ width: w, depth: d })",
};
/** 布の色と、木の色の組 */
const FABRIC = ["#b9ad9b", "#5f7d6e", "#3f5573", "#b4634a"];
const WOOD = ["#a9794f", "#6b4630", "#e6e1d8", "#33363a"];

/**
 * three-liveに渡す場面のコード。
 *
 * 家具の部品は素材ごとに色が分かれていて、そのまま渡すと、three-liveの中で素材の数だけの物に
 * 分かれる。1つを動かしても、残りが付いてこない。色を頂点に移して、1つの素材にまとめる。
 */
export function sceneCode({ room, items }: Layout, forAR: boolean): string {
  const list = items.map((i: Item) => ({
    name: nameOf(i.id),
    kind: i.kind,
    size: [i.size.w / 100, i.size.d / 100, i.size.h / 100],
    at: [i.x / 100, i.z / 100],
    turn: (i.turn * Math.PI) / 180,
    color: i.color,
  }));
  const cases = Object.entries(PARTS).map(([kind, code]) => `${kind}: (w, d, h) => ${code}`);
  return `
const F = THREE.Furniture;
const FABRIC = ${JSON.stringify(FABRIC)};
const WOOD = ${JSON.stringify(WOOD)};
const make = { ${cases.join(", ")} };
const oneMaterial = (g, color) => {
  const slots = g.userData.materialSlots || [];
  const presets = F.materials(g, {});
  const colors = (Array.isArray(presets) ? presets : [presets]).map((m, i) => {
    const slot = slots[i] || "";
    if (/upholstery|bedding|^rug$/.test(slot)) return new THREE.Color(FABRIC[color]);
    if (/wood|^top$/.test(slot)) return new THREE.Color(WOOD[color]);
    return m.color || new THREE.Color("#cccccc");
  });
  const count = g.attributes.position.count;
  const rgb = new Float32Array(count * 3);
  const groups = g.groups.length ? g.groups : [{ start: 0, count: g.index ? g.index.count : count, materialIndex: 0 }];
  for (const group of groups) {
    const c = colors[group.materialIndex] || colors[0];
    for (let i = group.start; i < group.start + group.count; i++) {
      const v = g.index ? g.index.array[i] : i;
      rgb[v * 3] = c.r; rgb[v * 3 + 1] = c.g; rgb[v * 3 + 2] = c.b;
    }
  }
  g.setAttribute("color", new THREE.BufferAttribute(rgb, 3));
  g.clearGroups();
  return new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
};
for (const item of ${JSON.stringify(list)}) {
  const g = make[item.kind](...item.size);
  const mesh = new THREE.Mesh(g, oneMaterial(g, item.color));
  mesh.name = item.name;
  mesh.castShadow = true;
  mesh.position.set(item.at[0], 0, item.at[1]);
  mesh.rotation.y = item.turn;
  scene.add(mesh);
}
${forAR ? "" : floor(room)}`;
}

/** 床と、1 mごとの線。ARでは本物の床を使うので出さない。 */
function floor({ w, d }: Layout["room"]): string {
  return `
const [W, D] = [${w / 100}, ${d / 100}];
const slab = (name, sx, sy, sz, x, y, z, color) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), new THREE.MeshStandardMaterial({ color, roughness: 1 }));
  m.name = name; m.position.set(x, y, z); m.receiveShadow = true; scene.add(m);
};
slab("floor", W, 0.04, D, 0, -0.022, 0, "#dccdb4");
for (let x = Math.ceil(-W / 2 + 0.01); x < W / 2; x++) slab("line", 0.012, 0.002, D, x, -0.001, 0, "#b9a888");
for (let z = Math.ceil(-D / 2 + 0.01); z < D / 2; z++) slab("line", W, 0.002, 0.012, 0, -0.001, z, "#b9a888");
// 選んだ家具の印。選ぶまでは、床の板の中に隠しておく
slab("${MARK}", 1, 0.004, 1, 0, -0.02, 0, "#2f6f5e");
slab("back", W, 0.08, 0.02, 0, 0.018, -D / 2 - 0.01, "#f4f1ea");
slab("left", 0.02, 0.08, D, -W / 2 - 0.01, 0.018, 0, "#f4f1ea");`;
}
