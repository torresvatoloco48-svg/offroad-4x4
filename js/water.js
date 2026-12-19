/* Río: cinta de agua que sigue el cauce excavado en el mapa. */
import * as THREE from 'three';

function waterNormalMap() {
  const S = 256, d = new Uint8Array(S * S * 4);
  const h = (x, y) => Math.sin(x * 0.11) * Math.cos(y * 0.09) + 0.6 * Math.sin((x + y) * 0.23) + 0.35 * Math.sin(x * 0.51 - y * 0.37);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const k = 2 * Math.PI / S * 8;
    const f = (a, b) => Math.sin(a * k) * Math.cos(b * k * 1.3) + 0.6 * Math.sin((a + b) * k * 2) + 0.3 * Math.sin(a * k * 3 - b * k * 2);
    const dx = f(x + 1, y) - f(x - 1, y), dy = f(x, y + 1) - f(x, y - 1);
    const nx = -dx * 0.35, ny = -dy * 0.35, nz = 1, l = Math.hypot(nx, ny, nz), i = (y * S + x) * 4;
    d[i] = (nx / l * 0.5 + 0.5) * 255; d[i + 1] = (ny / l * 0.5 + 0.5) * 255; d[i + 2] = (nz / l * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

export async function createWater(scene) {
  const pts = await (await fetch('assets/world/river.json')).json();      // [x, z, nivel, semiancho]
  const P = [], UV = [], I = [];
  let along = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], p = pts[i];
    let tx = b[0] - a[0], tz = b[1] - a[1]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    const hw = p[3] * 1.05;
    P.push(p[0] - tz * hw, p[2], p[1] + tx * hw, p[0] + tz * hw, p[2], p[1] - tx * hw);
    if (i) along += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]);
    UV.push(0, along / 10, 1, along / 10);
    if (i) { const k = i * 2; I.push(k - 2, k, k - 1, k - 1, k, k + 1); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
  geo.setIndex(I); geo.computeVertexNormals();
  const nm = waterNormalMap();
  const mat = new THREE.MeshStandardMaterial({ color: 0x2f4d56, roughness: 0.04, metalness: 0.1, normalMap: nm, normalScale: new THREE.Vector2(0.6, 0.6), transparent: true, opacity: 0.82, envMapIntensity: 1.6 });
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.receiveShadow = true; scene.add(mesh);
  return { update(dt) { nm.offset.y -= dt * 0.35; nm.offset.x += dt * 0.03; } };
}
