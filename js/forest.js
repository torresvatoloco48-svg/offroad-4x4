/* Bosque: miles de pinos con instancias. Cerca = modelo real; lejos = versión simple. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CELL, treeInCell } from './trees.js';
import { Q } from './quality.js';

const R0 = Q.r0, R1 = Q.r1;         // radio del modelo real / radio total (m)
const CAP0 = 200, CAP1 = Q.cap1;    // máximo de árboles de cada tipo

function lowPine() {                // pino simple: tronco + 6 conos (unos 300 triángulos)
  const P = [], N = [], C = [], I = [];
  const ring = (y, r, seg) => { const s = P.length / 3; for (let i = 0; i <= seg; i++) { const a = i / seg * Math.PI * 2; P.push(Math.cos(a) * r, y, Math.sin(a) * r); } return s; };
  const addVert = (nx, ny, nz, c) => { const l = Math.hypot(nx, ny, nz); N.push(nx / l, ny / l, nz / l); C.push(...c); };
  // tronco
  const seg = 7, brown = [0.22, 0.16, 0.11];
  for (const [y, r] of [[0, 0.65], [9, 0.38]]) { const s0 = P.length / 3; ring(y, r, seg); for (let i = 0; i <= seg; i++) { const a = i / seg * Math.PI * 2; addVert(Math.cos(a), 0, Math.sin(a), brown); } }
  for (let i = 0; i < seg; i++) { const a = i, b = i + 1, c = seg + 1 + i, d = seg + 2 + i; I.push(a, c, b, b, c, d); }
  // conos
  for (let k = 0; k < 6; k++) {
    const y0 = 4 + k * 4.3, h = 8.2, r0 = 5.6 - k * 0.8, s = P.length / 3, sg = 7;
    const g = 0.20 + k * 0.012, col = [0.10, g, 0.08];
    for (let i = 0; i <= sg; i++) { const a = i / sg * Math.PI * 2; P.push(Math.cos(a) * r0, y0, Math.sin(a) * r0); addVert(Math.cos(a) * h, r0 * 0.9, Math.sin(a) * h, col); }
    const apex = P.length / 3; P.push(0, y0 + h, 0); addVert(0, 1, 0, [0.12, g + 0.05, 0.09]);
    for (let i = 0; i < sg; i++) I.push(s + i, apex, s + i + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  geo.setIndex(I);
  return geo;
}

export async function createForest(scene) {
  const shadowOn = Q.treeShadow;
  const tl = new THREE.TextureLoader();
  const bark = tl.load('assets/trees/bark.jpg'); bark.wrapS = bark.wrapT = THREE.RepeatWrapping; bark.colorSpace = THREE.SRGBColorSpace; bark.anisotropy = 4;
  const needles = tl.load('assets/trees/needles.png'); needles.colorSpace = THREE.SRGBColorSpace; needles.anisotropy = 4;
  const gltf = await new GLTFLoader().loadAsync('assets/trees/pine.glb');
  const geos = {}; gltf.scene.traverse((o) => { if (o.isMesh) geos[o.name] = o.geometry; });

  const barkMat = new THREE.MeshStandardMaterial({ map: bark, roughness: 0.95 });
  const leafMat = new THREE.MeshStandardMaterial({ map: needles, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.9, emissive: 0x0a1608 });
  const lowMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });

  const mk = (geo, mat, cap, cast) => { const m = new THREE.InstancedMesh(geo, mat, cap); m.count = 0; m.frustumCulled = false; m.castShadow = cast; m.receiveShadow = cast; scene.add(m); return m; };
  const trunk0 = mk(geos.bark, barkMat, CAP0, shadowOn), cap0 = mk(geos.cap, barkMat, CAP0, shadowOn), leaf0 = mk(geos.leaf, leafMat, CAP0, shadowOn);
  leaf0.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: needles, alphaTest: 0.5 });
  const low = mk(lowPine(), lowMat, CAP1, false);

  const m4 = new THREE.Matrix4(), pos = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), o = {};
  let lx = -1e9, lz = -1e9;

  return {
    update(c) {
      if (Math.hypot(c.x - lx, c.z - lz) < 14) return;
      lx = c.x; lz = c.z;
      let n0 = 0, n1 = 0;
      const c0 = Math.floor((c.x - R1) / CELL), c1 = Math.floor((c.x + R1) / CELL);
      const d0 = Math.floor((c.z - R1) / CELL), d1 = Math.floor((c.z + R1) / CELL);
      for (let i = c0; i <= c1; i++) for (let j = d0; j <= d1; j++) {
        if (!treeInCell(i, j, o)) continue;
        const dist = Math.hypot(o.x - c.x, o.z - c.z);
        if (dist > R1) continue;
        pos.set(o.x, o.y - 0.3, o.z); q.setFromAxisAngle(up, o.rot); sc.set(o.s, o.s, o.s);
        m4.compose(pos, q, sc);
        if (R0 > 0 && dist < R0) { if (n0 < CAP0) { trunk0.setMatrixAt(n0, m4); cap0.setMatrixAt(n0, m4); leaf0.setMatrixAt(n0, m4); n0++; } }
        else if (n1 < CAP1) { low.setMatrixAt(n1++, m4); }
      }
      for (const m of [trunk0, cap0, leaf0]) { m.count = n0; m.instanceMatrix.needsUpdate = true; }
      low.count = n1; low.instanceMatrix.needsUpdate = true;
    },
  };
}
