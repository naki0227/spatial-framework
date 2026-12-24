// Three-Liveに渡す物体。形だけを書き、掴み方は書かない。
const clay = new THREE.MeshStandardMaterial({ color: 0xc8553d, roughness: 0.8 });
const mug = new THREE.Group();
mug.name = "mug";
const body = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.07, 0.18, 32), clay);
const handle = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.012, 12, 24), clay);
handle.position.x = 0.09;
mug.add(body, handle);
scene.add(mug);
