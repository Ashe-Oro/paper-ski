// Folded park furniture. Each 320 m stretch shares one mesh, including the printed stripes,
// the exposed edges of the card and the tabs supporting the grinding surfaces.
import * as THREE from 'three';
import { paperMaterial } from './papercraft/lib/paperkit-3d.js';
import { railX, rampHeight } from './game/course.js';

const C = {
  edge: '#3c3850', cream: '#fff1cd', blue: '#316eb6', navy: '#26466e', golden: '#ffbe3d',
  bark: '#a3643e', barkLight: '#d4a069', barkDark: '#78503e', timber: '#b97f51',
  green: '#398367', ice: '#b6c9e9', stone: '#837f99', stoneLight: '#aaa1ae', red: '#d75640',
};

function buildRail(rail, groundY, { quad, tri }) {
  const { len, h, kind } = rail;
  const wood = kind === 'log' || kind === 'fence', bridge = kind === 'bridge';
  // Coordinates are metres across, above the snow and along the rail, respectively.
  const at = (u, v, t) => {
    const d = rail.d + t, x = railX(rail, d) + u;
    return [x, groundY(x, d) + v, -d];
  };
  const face = (color, ...points) => quad(color, ...points.map(([u, v, t]) => at(u, v, t)));
  function beam(profile, panels, a, b, cap) {
    const cuts = Math.max(1, Math.ceil((b - a) / 4));
    for (let i = 0; i < profile.length; i++) {
      const l = profile[i], r = profile[(i + 1) % profile.length];
      for (let n = 0; n < cuts; n++) {
        const s = a + (b - a) * n / cuts, e = a + (b - a) * (n + 1) / cuts;
        face(panels[i], [...l, s], [...r, s], [...r, e], [...l, e]);
      }
    }
    for (const t of [a, b]) for (let i = 1; i + 1 < profile.length; i++) {
      tri(cap, at(...profile[0], t), at(...profile[i], t), at(...profile[i + 1], t));
    }
  }
  function slab(left, right, low, high, start, end, colors) {
    beam([[left, low], [left, high], [right, high], [right, low]], colors, start, end, colors[1]);
  }
  if (kind === 'log') {
    // A six-fold bark sleeve with a lighter scored end grain and torn paper bark marks.
    const outline = [[-0.46, 0.22], [-0.39, h - 0.1], [-0.2, h], [0.25, h], [0.46, h - 0.2], [0.39, 0.16], [0, 0.08]];
    beam(outline, [C.barkDark, C.barkLight, C.timber, C.bark, C.barkDark, C.edge, C.barkDark], 0, len, C.barkLight);
    for (const t of [0, len]) {
      const capD = t ? len + 0.012 : -0.012;
      for (const k of [0.7, 0.5, 0.3]) {
        const pts = outline.map(([u,v]) => at(u * k, 0.38 + (v - 0.38) * k, capD + (t ? 1 : -1) * (1 - k) * 0.02));
        for (let i = 1; i + 1 < pts.length; i++) tri(k === 0.5 ? C.barkLight : C.bark, pts[0], pts[i], pts[i + 1]);
      }
    }
    for (let t = 1; t < len - 1; t += 1.9) {
      face(C.barkDark, [-0.22, h + 0.012, t], [0.14, h + 0.012, t + 0.18], [0.18, h + 0.012, t + 0.27], [-0.2, h + 0.012, t + 0.11]);
    }
    return;
  }
  if (wood || bridge) {
    // The walkway is made of individual cut planks with narrow dark joints. Its raised
    // outer railing is the grind surface, with the open side flush to the piste.
    if (bridge) {
      const side = rail.endX >= rail.x ? 1 : -1;
      for (let t = 0; t < len; t += 1.2) {
        const end = Math.min(t + 1.13, len), u = side * 3.1;
        face(C.timber, [0, 0.13, t], [u, 0.13, t], [u, 0.13, end], [0, 0.13, end]);
        face(C.barkDark, [u, 0, t], [u, 0.13, t], [u, 0.13, end], [u, 0, end]);
      }
    }
    slab(-0.13, 0.13, h * 0.38, h * 0.53, 0.12, len - 0.12, [C.bark, C.barkLight, C.timber, C.edge]);
    slab(-0.25, 0.25, h - 0.25, h, 0, len, [bridge ? C.red : C.bark, C.barkLight, C.timber, C.edge]);
  } else {
    // A hollow folded box rail, navy in shadow with a narrow white edge and golden sliding face.
    beam([[-0.54, h - 0.38], [-0.46, h - 0.09], [-0.38, h], [0.38, h], [0.49, h - 0.09], [0.54, h - 0.38]],
      [C.blue, C.cream, C.golden, C.cream, C.navy, C.edge], 0, len, C.navy);
    for (let t = 1; t < len - 0.9; t += 3.6) {
      face(C.navy, [-0.37, h + 0.012, t], [-0.07, h + 0.012, t + 0.14], [-0.07, h + 0.012, t + 0.43], [-0.37, h + 0.012, t + 0.29]);
    }
  }
  const supports = Math.ceil(len / (bridge ? 3.8 : 5.4));
  for (let i = 0; i <= supports; i++) {
    const t = 0.45 + (len - 0.9) * i / supports;
    const width = wood || bridge ? 0.16 : 0.34;
    slab(-width, width, -0.06, h - 0.12, t - 0.14, t + 0.14, [C.barkDark, C.barkLight, C.timber, C.bark]);
    if (!wood && !bridge) slab(-0.68, 0.68, 0, 0.095, t - 0.29, t + 0.29, [C.navy, C.blue, C.navy, C.edge]);
  }
}

function buildBank(p, groundY, { tri, quad }) {
  const hip = p.kind === 'hip', folds = hip ? [0, 0.4, 0.7, 1] : [0, 0.72, 1], half = p.w / 2;
  const at = (u, t, lift = 0, foot = false) => {
    const x = p.x + u, d = p.d + t * p.len;
    return [x, groundY(x, d) + (foot ? 0 : rampHeight(p, d, x)) + lift, -d];
  };
  const panel = (a, b, l, r, color, lift = 0.035) => quad(color, at(l, a, lift), at(r, a, lift), at(r, b, lift), at(l, b, lift));
  for (let i = 0; i < folds.length - 1; i++) {
    const a = folds[i], b = folds[i + 1];
    panel(a, b, -half, 0, hip ? C.cream : '#f4efe6');
    panel(a, b, 0, half, hip ? '#f3e4c0' : '#dfe6ed');
    for (const u of [-half, half]) {
      const topA = at(u, a, 0.035), topB = at(u, b, 0.035), footA = at(u, a, -0.15, true), footB = at(u, b, -0.15, true);
      tri(hip ? C.green : C.stoneLight, topA, topB, footB);
      tri(hip ? '#357263' : C.stone, topA, footA, footB);
    }
    panel(a, b, -half, -half + 0.16, hip ? C.green : C.ice, 0.055);
    panel(a, b, half - 0.16, half, hip ? C.green : C.ice, 0.055);
    if (a > 0) panel(a, a + 0.014, -half, half, hip ? '#c2bba4' : C.ice, 0.055);
  }
  // The quarter hip carries a large offset arrow pointing up the high side. The cliff has
  // a broken blue cornice, creases down its grey cut face, and slivers of ice on the lip.
  if (hip) {
    const u = p.side * 0.9;
    for (const t of [0.19, 0.49, 0.79]) {
      for (const dir of [-1, 1]) quad(C.green, at(u - 0.55 * p.side, t, 0.09), at(u + dir * 1.7 - 0.55 * p.side, t - 0.08, 0.09),
        at(u + dir * 1.7, t - 0.03, 0.09), at(u, t + 0.055, 0.09));
    }
  } else {
    for (let i = 0; i < 5; i++) {
      const l = -half + p.w * i / 5, r = l + p.w / 5;
      quad(i % 2 ? C.stone : C.stoneLight, at(l, 1, 0.03), at(r, 1, 0.03), at(r, 1, -0.1, true), at(l, 1, -0.1, true));
      tri(C.ice, at(l, 0.995, 0.065), at(r, 0.995, 0.065), at((l + r) / 2, 0.86 - 0.045 * (i % 2), 0.065));
    }
  }
}

export function buildParkFeatures(scene, course, groundY, paper, stretches) {
  const chunks = new Map(), palette = new Map();
  for (const feature of [...course.rails, ...course.ramps.filter((p) => p.kind !== 'kicker')]) {
    const i = Math.floor(feature.d / 320);
    if (!chunks.has(i)) chunks.set(i, { position: [], color: [], uv: [] });
    const { position, color, uv } = chunks.get(i);
    function tri(ink, ...points) {
      if (!palette.has(ink)) palette.set(ink, new THREE.Color(ink));
      const c = palette.get(ink);
      for (const [x, y, z] of points) { position.push(x, y, z); color.push(c.r, c.g, c.b); uv.push(x + y * 0.45, -z); }
    }
    function quad(ink, a, b, c, d) { tri(ink, a, b, c); tri(ink, a, c, d); }
    if (feature.endX !== undefined) buildRail(feature, groundY, { quad, tri });
    else buildBank(feature, groundY, { quad, tri });
  }
  const mat = paperMaterial({ map: paper.map, vertexColors: true, side: THREE.DoubleSide });
  for (const [i, a] of chunks) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(a.position, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(a.color, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(a.uv, 2));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'park-features'; mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh); stretches.push({ im: mesh, d0: i * 320, d1: (i + 1) * 320 + 55 });
  }
}
