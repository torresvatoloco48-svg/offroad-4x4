/* Mapa de alturas compartido: el MISMO dato lo usa la GPU (para dibujar las dunas)
   y la física (Paso 2) para saber a qué altura está el suelo en cualquier punto. */
export const HM_N = 512;            // texeles por lado
export const HM_TS = 2;             // metros por texel
export const HM_SIZE = HM_N * HM_TS; // 1024 m (se repite)

function hash(ix, iy, seed) {
  let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}
function vnoise(u, v, cells, seed) {
  const fx = u * cells, fy = v * cells;
  const ix = Math.floor(fx), iy = Math.floor(fy);
  let tx = fx - ix, ty = fy - iy;
  tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
  const x0 = ix % cells, x1 = (ix + 1) % cells, y0 = iy % cells, y1 = (iy + 1) % cells;
  const a = hash(x0, y0, seed), b = hash(x1, y0, seed), c = hash(x0, y1, seed), d = hash(x1, y1, seed);
  return (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
}
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// [celdas por lado, amplitud en metros, semilla] → ondas de 128, 64, 32 y 16 m
const OCTAVES = [[8, 1.9, 1], [16, 1.0, 2], [32, 0.45, 3], [64, 0.2, 4]];

export const heightData = new Float32Array(HM_N * HM_N * 4);
for (let j = 0; j < HM_N; j++) {
  for (let i = 0; i < HM_N; i++) {
    const wx = (i + 0.5) * HM_TS, wz = (j + 0.5) * HM_TS;
    const u = wx / HM_SIZE, v = wz / HM_SIZE;
    let h = 0;
    for (const [cells, amp, seed] of OCTAVES) h += (vnoise(u, v, cells, seed) - 0.5) * 2 * amp;
    // zona de salida plana alrededor de (0,0)
    const dx = (((wx + HM_SIZE / 2) % HM_SIZE) + HM_SIZE) % HM_SIZE - HM_SIZE / 2;
    const dz = (((wz + HM_SIZE / 2) % HM_SIZE) + HM_SIZE) % HM_SIZE - HM_SIZE / 2;
    const f = sstep(12, 50, Math.hypot(dx, dz));
    const g = Math.min(1, vnoise(u, v, 16, 9) + (1 - f));      // G = "humedad" (bajo = lodo); sin lodo al inicio
    const mud = 1 - sstep(0.35, 0.50, g);
    h = h * f - 0.28 * mud;                                    // el lodo está en cuencas más bajas
    const k = (j * HM_N + i) * 4;
    heightData[k] = h;                              // R = altura
    heightData[k + 1] = g;
  }
}

const texel = (i, j, c) => heightData[((((j % HM_N) + HM_N) % HM_N) * HM_N + (((i % HM_N) + HM_N) % HM_N)) * 4 + c];
function sample(x, z, c) {
  const tx = x / HM_TS - 0.5, tz = z / HM_TS - 0.5;
  const i = Math.floor(tx), j = Math.floor(tz), fx = tx - i, fz = tz - j;
  const a = texel(i, j, c), b = texel(i + 1, j, c), cc = texel(i, j + 1, c), d = texel(i + 1, j + 1, c);
  return (a + (b - a) * fx) * (1 - fz) + (cc + (d - cc) * fx) * fz;
}

/* Altura del suelo en metros en (x, z) */
export function terrainHeight(x, z) { return sample(x, z, 0); }

/* Normal del suelo en (x, z) */
export function terrainNormal(x, z, out = { x: 0, y: 1, z: 0 }) {
  const e = 0.8;
  const hx = (terrainHeight(x + e, z) - terrainHeight(x - e, z)) / (2 * e);
  const hz = (terrainHeight(x, z + e) - terrainHeight(x, z - e)) / (2 * e);
  const l = Math.hypot(hx, 1, hz);
  out.x = -hx / l; out.y = 1 / l; out.z = -hz / l;
  return out;
}

/* 0 = tierra firme, 1 = tierra blanda/lodosa (las manchas oscuras del suelo) */
export function terrainSoft(x, z) {
  const g = sample(x, z, 1);
  const t = Math.min(1, Math.max(0, (g - 0.35) / 0.15));
  return 1 - t * t * (3 - 2 * t);
}
