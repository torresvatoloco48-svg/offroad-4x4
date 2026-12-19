/* Mapa de alturas del mundo (4096 x 4096 m, un dato cada 4 m).
   Canales: R = altura (m), G = humedad (bajo = lodo), B = camino, A = densidad de bosque.
   El MISMO dato lo usa la GPU para dibujar y la física para saber dónde está el suelo. */
export const WORLD = 4096, HM_N = 1024, HM_TS = 4;
let data = null;
export const getHeightData = () => data;
export function initTerrain(buffer) { data = new Float32Array(buffer); }

export async function loadWorldData(url, onProgress = () => {}) {
  const res = await fetch(url);
  const total = +res.headers.get('content-length') || 16777216;
  const reader = res.body.getReader(); const chunks = []; let got = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); got += value.length; onProgress(Math.min(1, got / total)); }
  const buf = new Uint8Array(got); let o = 0; for (const c of chunks) { buf.set(c, o); o += c.length; }
  initTerrain(buf.buffer);
}

const clampI = (i) => (i < 0 ? 0 : i > HM_N - 1 ? HM_N - 1 : i);
const texel = (i, j, c) => data[(clampI(j) * HM_N + clampI(i)) * 4 + c];
function sample(x, z, c) {
  const tx = x / HM_TS - 0.5, tz = z / HM_TS - 0.5;
  const i = Math.floor(tx), j = Math.floor(tz), fx = tx - i, fz = tz - j;
  const a = texel(i, j, c), b = texel(i + 1, j, c), cc = texel(i, j + 1, c), d = texel(i + 1, j + 1, c);
  return (a + (b - a) * fx) * (1 - fz) + (cc + (d - cc) * fx) * fz;
}
export const terrainHeight = (x, z) => sample(x, z, 0);
export const terrainPath = (x, z) => sample(x, z, 2);
export const terrainForest = (x, z) => sample(x, z, 3);
export function terrainSoft(x, z) {          // 0 = firme, 1 = lodo
  const g = sample(x, z, 1);
  const t = Math.min(1, Math.max(0, (g - 0.35) / 0.15));
  return 1 - t * t * (3 - 2 * t);
}
export function terrainNormal(x, z, out = { x: 0, y: 1, z: 0 }) {
  const e = 2.0;
  const hx = (terrainHeight(x + e, z) - terrainHeight(x - e, z)) / (2 * e);
  const hz = (terrainHeight(x, z + e) - terrainHeight(x, z - e)) / (2 * e);
  const l = Math.hypot(hx, 1, hz);
  out.x = -hx / l; out.y = 1 / l; out.z = -hz / l;
  return out;
}
