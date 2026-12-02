// Paper Ski: snowfall made of cut paper. Every flake is a six-pointed star snipped from white or pale lilac card (two
// triangles), tumbling as it comes down. They live in a box of air that travels with the camera and wrap round its
// sides, so there is always snow ahead. ONE mesh, rewritten every frame (a draw call, no instances), crisp edges only.
import * as THREE from 'three';

export function buildSnowfall({ scene, count = 260, rnd = Math.random }) {
  const BOX = { x: 44, y: 20, z: 64 };            // the box of air (metres): mostly ahead of the lens
  const pos = new Float32Array(count * 18), col = new Float32Array(count * 18);
  const inks = ['#ffffff', '#ffffff', '#f4f6ff', '#d3daf8', '#bcc6f2'].map((c) => new THREE.Color(c));
  const flakes = [];
  for (let i = 0; i < count; i++) {
    const ink = inks[Math.floor(rnd() * inks.length)];
    flakes.push({ x: rnd() * BOX.x, y: rnd() * BOX.y, z: rnd() * BOX.z, r: 0.08 + rnd() * rnd() * 0.24, fall: 1.6 + rnd() * 1.6, sway: 0.4 + rnd() * 0.9, ph: rnd() * 6.3,
      ax: new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(), spin: (rnd() < 0.5 ? -1 : 1) * (1.2 + rnd() * 3.2) });
    for (let k = 0; k < 6; k++) col.set([ink.r, ink.g, ink.b], i * 18 + k * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  mesh.frustumCulled = false; mesh.name = 'snowfall'; mesh.userData.noOcclude = true; scene.add(mesh);
  // the star: two triangles, one pointing up, one down
  const STAR = [0, 1, 2, 3, 4, 5].map((k) => { const a = (k < 3 ? k * 2 : (k - 3) * 2 + 1) * Math.PI / 3 + Math.PI / 2; return [Math.cos(a), Math.sin(a)]; });
  const q = new THREE.Quaternion(), v = new THREE.Vector3();
  const wrap = (a, n) => ((a % n) + n) % n;
  /** cam: the camera's world position. Flakes fall and drift in the world; the box follows the lens. */
  function update(dt, time, cam) {
    const x0 = cam.x - BOX.x / 2, y0 = cam.y - BOX.y * 0.42, z0 = cam.z - BOX.z + 3;
    for (let i = 0; i < count; i++) {
      const f = flakes[i];
      f.y -= f.fall * dt; f.x += Math.sin(time * f.sway + f.ph) * 0.5 * dt;
      const wx = x0 + wrap(f.x - x0, BOX.x), wy = y0 + wrap(f.y - y0, BOX.y), wz = z0 + wrap(f.z - z0, BOX.z);
      q.setFromAxisAngle(f.ax, f.ph + time * f.spin);
      for (let k = 0; k < 6; k++) { v.set(STAR[k][0] * f.r, STAR[k][1] * f.r, 0).applyQuaternion(q); pos[i * 18 + k * 3] = wx + v.x; pos[i * 18 + k * 3 + 1] = wy + v.y; pos[i * 18 + k * 3 + 2] = wz + v.z; }
    }
    geo.attributes.position.needsUpdate = true;
  }
  return { mesh, update, count };
}
