// Box Carry: 場面と判定。CLI とブラウザの両方で動く共通部分（THREE と scene は実行側が渡す）。
const TABLE_TOP = -0.25; // three-live の AR では、置いた実面がシーンの y = -0.25 になる
const BOX = 0.2;
const REST_Y = TABLE_TOP + BOX / 2;
const TARGET = [0.25, REST_Y, 0];
const TARGET_RADIUS = 0.15;
const COLOR = {
  idle: [0.23, 0.51, 0.96, 1],
  held: [0.96, 0.62, 0.04, 1],
  placed: [0.13, 0.77, 0.37, 1],
  dropped: [0.94, 0.27, 0.27, 1],
};

scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 2));

const table = new THREE.Mesh(
  new THREE.BoxGeometry(1, 0.04, 0.6),
  new THREE.MeshStandardMaterial({ color: 0x8b7355 }),
);
table.name = 'table';
table.position.y = TABLE_TOP - 0.02;
scene.add(table);

const target = new THREE.Mesh(
  new THREE.CylinderGeometry(TARGET_RADIUS, TARGET_RADIUS, 0.002, 32),
  new THREE.MeshStandardMaterial({ color: 0xffffff }),
);
target.name = 'target';
target.position.set(TARGET[0], TABLE_TOP + 0.005, TARGET[2]);
scene.add(target);

const box = new THREE.Mesh(
  new THREE.BoxGeometry(BOX, BOX, BOX),
  new THREE.MeshStandardMaterial({ color: new THREE.Color(...COLOR.idle.slice(0, 3)) }),
);
box.name = 'box';
box.position.set(-0.25, REST_Y, 0);
box.userData.xr = { grab: '1-hand', snapTo: { surface: 'floor' } };
scene.add(box);

// 掴み・離しの標準イベントが無いため、ホストが grabbed / released / interrupted を送る約束にする。
const paint = (color) => ({
  op: 'pointer/set',
  configuration: { pointer: '/materials/2/pbrMetallicRoughness/baseColorFactor' },
  values: { value: { value: color } },
});
scene.userData.interactivity = {
  events: [{ id: 'grabbed' }, { id: 'released' }, { id: 'interrupted' }],
  nodes: [
    { op: 'event/receive', configuration: { event: 'grabbed' }, flows: { out: { node: 1 } } },
    paint(COLOR.held),
    { op: 'event/receive', configuration: { event: 'released' }, flows: { out: { node: 5 } } },
    {
      op: 'math/distance',
      values: { a: { node: 2, socket: 'position' }, b: { value: TARGET } },
    },
    { op: 'math/le', values: { a: { node: 3, socket: 'value' }, b: { value: TARGET_RADIUS } } },
    {
      op: 'flow/branch',
      values: { condition: { node: 4, socket: 'value' } },
      flows: { true: { node: 6 }, false: { node: 7 } },
    },
    paint(COLOR.placed),
    paint(COLOR.dropped),
    { op: 'event/receive', configuration: { event: 'interrupted' }, flows: { out: { node: 7 } } },
  ],
};

