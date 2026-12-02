// Paper Ski: the hero. A folded cardstock skier (faceted body, helmet, scarf strip, paper skis and poles), a cut-paper
// snow-spray fan that hinges up from the outside ski while carving, carved lines on the snow, and paper bits
// (spray flecks, landing confetti).
import * as THREE from 'three';
import { paperMaterial } from './papercraft/lib/paperkit-3d.js';
import { SLOPE } from './game/course.js';

const SLOPE_A = Math.atan(SLOPE);
const C = { jacket: '#3f6fc4', pants: '#2e3f73', helmet: '#efe6d2', goggles: '#3a3340', scarf: '#d6453a', mitt: '#4a4650', boot: '#3a3340', ski: '#d6453a', pole: '#b98d54' };
const UP = new THREE.Vector3(0, 1, 0);
export const SCALE = 1.3;   // a chunky toy hero: reads at chase distance
const lerp = (a, b, t) => a + (b - a) * t;

export function buildSkier({ scene, paper }) {
  const mat = (color, flat = true) => { const m = paperMaterial({ color, map: paper.map, normalMap: paper.normalMap, normalScale: 0.6 }); m.flatShading = flat; return m; };
  const root = new THREE.Group(), tumble = new THREE.Group(), lean = new THREE.Group();
  root.add(tumble); tumble.add(lean); scene.add(root); root.scale.setScalar(SCALE);
  const add = (geo, m, parent = lean) => { const mesh = new THREE.Mesh(geo, m); mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh; };
  const unitBox = (w, d) => { const g = new THREE.BoxGeometry(w, 1, d); g.translate(0, 0.5, 0); return g; };
  const _d = new THREE.Vector3();
  /** Stretch a unit segment (y from 0 to 1) from a to b. */
  const seg = (mesh, a, b) => { _d.subVectors(b, a); const L = _d.length(); mesh.position.copy(a); mesh.quaternion.setFromUnitVectors(UP, _d.divideScalar(L || 1)); mesh.scale.y = L; };

  // skis: thin red card with a folded-up tip
  const skis = [-1, 1].map((s) => {
    const g = new THREE.Group(); lean.add(g);
    const blade = add(new THREE.BoxGeometry(0.115, 0.03, 1.55), mat(C.ski), g); blade.position.set(0, 0.015, -0.08);
    const tip = add(new THREE.BoxGeometry(0.115, 0.03, 0.26), blade.material, g); tip.position.set(0, 0.06, -0.96); tip.rotation.x = 0.42;
    const boot = add(new THREE.BoxGeometry(0.13, 0.14, 0.3), mat(C.boot), g); boot.position.set(0, 0.1, 0.02);
    g.position.x = s * 0.17;
    return g;
  });
  const pants = mat(C.pants), jacket = mat(C.jacket);
  const shins = [0, 1].map(() => add(unitBox(0.19, 0.2), pants)), thighs = [0, 1].map(() => add(unitBox(0.22, 0.24), pants));
  const torsoGeo = new THREE.CylinderGeometry(0.27, 0.2, 1, 4, 1); torsoGeo.rotateY(Math.PI / 4); torsoGeo.scale(1.38, 1, 0.9); torsoGeo.translate(0, 0.5, 0);
  const torso = add(torsoGeo, jacket);
  const head = add(new THREE.IcosahedronGeometry(0.235, 0), mat(C.helmet));
  const goggles = add(new THREE.BoxGeometry(0.26, 0.09, 0.1), mat(C.goggles), head); goggles.position.set(0, 0.02, -0.16);
  const collar = add(new THREE.CylinderGeometry(0.15, 0.17, 0.11, 6), mat(C.scarf));
  const arms = [0, 1].map(() => add(unitBox(0.155, 0.155), jacket));
  const mitts = [0, 1].map(() => add(new THREE.BoxGeometry(0.17, 0.17, 0.17), mat(C.mitt)));
  const poleMat = mat(C.pole, false);
  const poles = [0, 1].map(() => add(unitBox(0.035, 0.035), poleMat));
  const baskets = [0, 1].map(() => add(new THREE.CylinderGeometry(0.075, 0.075, 0.02, 6), poleMat));
  // scarf tails: two strips hinged at the neck, a second fold halfway
  const scarfMat = mat(C.scarf, false); scarfMat.side = THREE.DoubleSide;
  const tailGeo = new THREE.PlaneGeometry(0.2, 0.42); tailGeo.rotateX(-Math.PI / 2); tailGeo.translate(0, 0, 0.21);
  const scarf = [0, 1].map((i) => {
    const a = new THREE.Group(), b = new THREE.Group();
    add(tailGeo, scarfMat, a); const m2 = add(tailGeo, scarfMat, b); m2.scale.set(0.85, 1, 0.9);
    b.position.z = 0.42; a.add(b); lean.add(a);
    return { a, b, ph: i * 1.7 };
  });

  // the spray fan: cut paper shards on hinges at the outside ski
  const fan = new THREE.Group(); root.add(fan);
  const shardMat = new THREE.MeshBasicMaterial({ color: '#f6f7fc', side: THREE.DoubleSide });
  const shards = [];
  for (let i = 0; i < 7; i++) {
    const L = 0.95 + (i % 3) * 0.32 + (i === 3 ? 0.4 : 0), w = 0.22 + (i % 2) * 0.09;
    const sh = new THREE.Shape([new THREE.Vector2(-w, 0), new THREE.Vector2(w, 0), new THREE.Vector2(w * 0.3, L * 0.7), new THREE.Vector2(0, L), new THREE.Vector2(-w * 0.45, L * 0.55)]);
    const yawG = new THREE.Group(), pivot = new THREE.Group(), m = new THREE.Mesh(new THREE.ShapeGeometry(sh), shardMat);
    m.castShadow = true; pivot.add(m); yawG.add(pivot); fan.add(yawG);
    shards.push({ yawG, pivot, i, p: 0 });
  }
  fan.visible = false;

  // paper bits: spray flecks and confetti
  const N = 150;
  const bitGeo = new THREE.BufferGeometry();
  bitGeo.setAttribute('position', new THREE.Float32BufferAttribute([-0.09, 0, 0.05, 0.1, 0, 0.04, 0, 0, -0.11], 3)); bitGeo.computeVertexNormals();
  const bitMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const bits = new THREE.InstancedMesh(bitGeo, bitMat, N); bits.frustumCulled = false; bits.count = N;
  bits.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(N * 3).fill(1), 3);
  scene.add(bits);
  const bit = Array.from({ length: N }, () => ({ life: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), ax: new THREE.Vector3(1, 0, 0), spin: 0, a: 0, s: 1 }));
  let bitI = 0;
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _c = new THREE.Color(), ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < N; i++) bits.setMatrixAt(i, ZERO);
  function emit(pos, { count = 8, colors = ['#ffffff'], speed = [1, 3], up = [1.5, 4], spread = 1, vel = null, size = [0.8, 1.6], rnd = Math.random } = {}) {
    for (let k = 0; k < count; k++) {
      const b = bit[bitI], i = bitI; bitI = (bitI + 1) % N;
      const a = rnd() * Math.PI * 2, sp = lerp(speed[0], speed[1], rnd());
      b.p.copy(pos); b.v.set(Math.cos(a) * sp * spread, lerp(up[0], up[1], rnd()), Math.sin(a) * sp);
      if (vel) b.v.add(vel);
      b.ax.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(); b.spin = 4 + rnd() * 9; b.a = rnd() * 6; b.life = 0.9 + rnd() * 0.7; b.s = lerp(size[0], size[1], rnd());
      bits.setColorAt(i, _c.set(colors[Math.floor(rnd() * colors.length)]));
    }
    bits.instanceColor.needsUpdate = true;
  }
  function updateBits(dt, groundAt) {
    for (let i = 0; i < N; i++) {
      const b = bit[i];
      if (b.life <= 0) continue;
      b.life -= dt;
      b.v.y -= 9 * dt; b.v.multiplyScalar(1 - 1.2 * dt); b.p.addScaledVector(b.v, dt); b.a += b.spin * dt;
      const gy = groundAt(b.p.x, -b.p.z) + 0.03;
      if (b.p.y < gy) { b.p.y = gy; b.v.set(0, 0, 0); b.spin = 0; }
      if (b.life <= 0) { bits.setMatrixAt(i, ZERO); continue; }
      _q.setFromAxisAngle(b.ax, b.a); _s.setScalar(b.s);
      bits.setMatrixAt(i, _m.compose(b.p, _q, _s));
    }
    bits.instanceMatrix.needsUpdate = true;
  }

  // carved lines on the snow: short lilac strokes left behind each ski
  const TR = 420;
  const trGeo = new THREE.PlaneGeometry(0.1, 0.78); trGeo.rotateX(-Math.PI / 2);
  const trails = new THREE.InstancedMesh(trGeo, new THREE.MeshBasicMaterial({ color: '#c3c9ea' }), TR);
  trails.frustumCulled = false; trails.count = 0; scene.add(trails);
  trails.material.polygonOffset = true; trails.material.polygonOffsetFactor = -2; trails.material.polygonOffsetUnits = -2;
  let trI = 0, lastTrD = -1e9;
  const _o = new THREE.Object3D(); _o.rotation.order = 'XYZ';
  function trail(x, y, d, heading, wide) {
    for (const s of [-1, 1]) {
      _o.position.set(x + s * 0.17 * SCALE * Math.cos(heading), y + 0.05, -d + s * 0.17 * SCALE * Math.sin(heading));
      _o.rotation.set(-SLOPE_A, -heading, 0); _o.scale.set(wide, 1, 1); _o.updateMatrix();
      trails.setMatrixAt(trI % TR, _o.matrix); trI++;
    }
    trails.count = Math.min(TR, trI); trails.instanceMatrix.needsUpdate = true;
  }

  const pose = { tuck: 0, brake: 0, air: 0, crash: 0, carve: 0, bob: 0 };
  const P = { hip: new THREE.Vector3(), neck: new THREE.Vector3(), a: new THREE.Vector3(), b: new THREE.Vector3(), k: new THREE.Vector3(), hand: new THREE.Vector3(), tip: new THREE.Vector3() };
  const worldPos = new THREE.Vector3();
  let sprayT = 0;

  /** s: the physics skier; y: world height of the snow under the skis (ramps and moguls included). */
  function update(dt, time, s, y, phase, groundAt, rnd = Math.random) {
    const k = (rate) => 1 - Math.exp(-dt * rate);
    const crashed = s.crashT > 0, idle = phase === 'title' || phase === 'countdown';
    pose.tuck += ((s.tuck && !s.airborne ? 1 : 0) - pose.tuck) * k(9);
    pose.brake += ((s.brake && !s.airborne ? 1 : 0) - pose.brake) * k(9);
    pose.air += ((s.airborne || crashed ? 1 : 0) - pose.air) * k(10);
    pose.crash += ((crashed ? 1 : 0) - pose.crash) * k(12);
    const carve = Math.min(1, Math.abs(s.heading) / 0.5) * Math.min(1, s.speed / 9) * (s.airborne ? 0 : 1);
    pose.carve += (carve - pose.carve) * k(8);
    worldPos.set(s.x, y + s.air, -s.d);
    root.position.copy(worldPos);
    root.rotation.set(-SLOPE_A * (s.airborne ? 0.4 : 1), -s.heading, 0, 'YXZ');
    tumble.rotation.x = crashed ? -s.spin * 9.5 : 0;
    // a popped ramp jump throws a full 360 (eased, done before the landing)
    const tr = s.airborne && s.offRamp && s.popped && !crashed ? Math.min(1, s.airTime / 1.1) : 0;
    tumble.rotation.y = tr * tr * (3 - 2 * tr) * Math.PI * 2;
    tumble.position.y = crashed ? 0.55 + Math.abs(Math.sin(s.spin * 9.5)) * 0.25 : 0;
    lean.rotation.z = -s.heading * 0.78 * (s.airborne ? 0.4 : 1) + (idle ? Math.sin(time * 1.4) * 0.015 : 0);
    const { tuck, brake, air } = pose;
    const breathe = idle ? Math.sin(time * 2.1) * 0.012 : 0;
    const H = 0.7 - 0.2 * tuck - 0.08 * brake - 0.2 * air + breathe + Math.sin(time * 9) * 0.006 * Math.min(1, s.speed / 12);
    const pitch = 0.42 + 0.78 * tuck + 0.1 * brake - 0.12 * air;
    P.hip.set(0, H, 0.06 + 0.1 * tuck);
    P.neck.set(0, H + 0.58 * Math.cos(pitch), P.hip.z - 0.58 * Math.sin(pitch));
    seg(torso, P.hip, P.neck); torso.scale.x = 1; torso.scale.z = 1;
    collar.position.copy(P.neck); collar.rotation.x = -pitch * 0.5;
    head.position.set(0, P.neck.y + 0.2 * Math.cos(pitch * 0.35), P.neck.z - 0.2 * Math.sin(pitch * 0.35) - 0.03);
    head.rotation.set(0.25 * tuck - 0.1, -s.steer * 0.25, 0);
    [-1, 1].forEach((sd, i) => {
      // legs: ankle -> knee -> hip with the knee pushed forward
      const plow = 0.3 * brake * sd + 0.42 * air * sd;
      skis[i].rotation.set(0.12 * air, plow, 0); skis[i].position.set(sd * (0.17 + 0.1 * brake), i ? air * 0.07 : 0, 0);
      P.a.set(sd * (0.17 + 0.1 * brake), 0.17, 0.02); P.b.set(sd * 0.12, H, P.hip.z);
      const half = P.a.distanceTo(P.b) / 2, bone = 0.44, fwd = Math.sqrt(Math.max(0.0004, bone * bone - half * half));
      P.k.addVectors(P.a, P.b).multiplyScalar(0.5); P.k.z -= fwd; P.k.x += sd * 0.03 - sd * 0.08 * brake;
      seg(shins[i], P.a, P.k); seg(thighs[i], P.k, P.b);
      // arms and poles
      const sh = P.a.set(sd * 0.3, P.neck.y - 0.1 * Math.cos(pitch), P.neck.z + 0.1 * Math.sin(pitch));
      const sway = idle ? 0 : s.steer * 0.1;
      P.hand.set(sd * lerp(lerp(lerp(0.5, 0.2, tuck), 0.68, brake), 0.72, air), lerp(lerp(lerp(H + 0.12, H + 0.2, tuck), H + 0.16, brake), H + 0.52, air) + sd * sway,
        lerp(lerp(lerp(-0.3, -0.5, tuck), -0.16, brake), -0.08, air));
      P.tip.set(sd * lerp(lerp(lerp(0.66, 0.3, tuck), 0.9, brake), 1.15, air), lerp(lerp(lerp(0.06, H + 0.26, tuck), 0.06, brake), H - 0.3, air), lerp(lerp(lerp(0.55, 0.85, tuck), 0.3, brake), 0.5, air));
      seg(arms[i], sh, P.hand); mitts[i].position.copy(P.hand);
      seg(poles[i], P.hand, P.tip); baskets[i].position.copy(P.tip).lerp(P.hand, 0.08); baskets[i].quaternion.copy(poles[i].quaternion);
      // scarf tails stream behind, flapping faster with speed
      const sc = scarf[i], f = 5 + Math.min(1, s.speed / 20) * 9, amp = 0.12 + Math.min(1, s.speed / 20) * 0.16;
      sc.a.position.set(-0.13, P.neck.y + 0.03 - i * 0.03, P.neck.z + 0.06);
      const droop = lerp(1.15, 0.12 + i * 0.22, Math.min(1, s.speed / 9));
      sc.a.rotation.set(droop + Math.sin(time * f + sc.ph) * amp, -(0.95 + i * 0.3) + s.heading * 0.6 + Math.sin(time * f * 0.7 + sc.ph) * amp * 0.6, 0, 'YXZ');
      sc.b.rotation.x = Math.sin(time * f + sc.ph + 1.2) * amp * 1.6 - 0.1;
    });

    // spray fan: the outside of the turn (both sides, low, when snowploughing)
    const grounded = !s.airborne && !crashed;
    const side = s.heading >= 0 ? -1 : 1;
    const want = grounded ? Math.max(pose.carve > 0.35 ? (pose.carve - 0.35) / 0.65 : 0, pose.brake * Math.min(1, s.speed / 6) * 0.7) : 0;
    let any = false;
    for (const sh of shards) {
      const target = want * (0.7 + 0.3 * Math.sin(time * 17 + sh.i * 2.1));
      sh.p += (target - sh.p) * k(want > sh.p ? 14 : 7);
      if (sh.p > 0.02) any = true;
      const fanSide = pose.brake > 0.5 ? (sh.i % 2 ? 1 : -1) : side;
      sh.yawG.rotation.y = -fanSide * (Math.PI / 2 + 0.45 + (sh.i - 3) * 0.24);
      sh.yawG.position.set(fanSide * 0.28, 0.02, 0.25 + (sh.i - 3) * 0.05);
      sh.pivot.rotation.x = -Math.PI / 2 + sh.p * (0.8 + (sh.i % 3) * 0.2);
    }
    fan.visible = any;
    if (grounded && want > 0.25) {
      sprayT -= dt;
      if (sprayT <= 0) {
        sprayT = 0.045;
        P.a.set(s.x + side * 0.35 * Math.cos(s.heading), y + 0.1, -s.d + 0.3);
        P.b.set(side * (2 + want * 3.5) * Math.cos(s.heading), 0, -s.speed * 0.55);
        emit(P.a, { count: 2, colors: ['#ffffff', '#f3f1ea', '#dfe4f6'], speed: [0.3, 1.4], up: [1.2, 3.2 + want * 1.5], vel: P.b, rnd });
      }
    }
    if (grounded && s.speed > 2 && Math.abs(s.d - lastTrD) > 0.62) { lastTrD = s.d; trail(s.x, groundAt(s.x, s.d) + s.ground, s.d, s.heading, 1 + pose.carve * 1.4 + pose.brake * 0.8); }
    updateBits(dt, groundAt);
  }
  function reset() { trI = 0; trails.count = 0; lastTrD = -1e9; for (const b of bit) b.life = 0; for (let i = 0; i < N; i++) bits.setMatrixAt(i, ZERO); bits.instanceMatrix.needsUpdate = true; Object.assign(pose, { tuck: 0, brake: 0, air: 0, crash: 0, carve: 0 }); }

  return { root, update, emit, reset, worldPos, pose };
}
