/* Dónde hay árboles: función determinista (siempre los mismos árboles en los mismos lugares).
   La usan el dibujo del bosque y las colisiones del camión. */
import { terrainHeight, terrainForest } from './terrain.js';
export const CELL = 7;           // 1 candidato de árbol por celda de 7 m

function hash(i, j, s) {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(s, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}
export function treeInCell(ci, cj, o) {
  const r1 = hash(ci, cj, 1), r2 = hash(ci, cj, 2), r3 = hash(ci, cj, 3);
  const x = (ci + 0.15 + 0.7 * r1) * CELL, z = (cj + 0.15 + 0.7 * r2) * CELL;
  if (x < 50 || z < 50 || x > 4046 || z > 4046) return false;
  if (r3 > terrainForest(x, z) * 0.85) return false;
  const s = 0.75 + 0.5 * hash(ci, cj, 4);
  o.x = x; o.z = z; o.y = terrainHeight(x, z); o.s = s; o.rot = hash(ci, cj, 5) * Math.PI * 2; o.r = 0.5 * s;
  return true;
}
/* troncos cerca de un punto (para choques) */
export function treesNear(x, z, rad) {
  const out = [], o = {};
  const c0 = Math.floor((x - rad) / CELL), c1 = Math.floor((x + rad) / CELL);
  const d0 = Math.floor((z - rad) / CELL), d1 = Math.floor((z + rad) / CELL);
  for (let i = c0; i <= c1; i++) for (let j = d0; j <= d1; j++) if (treeInCell(i, j, o)) out.push({ x: o.x, z: o.z, r: o.r });
  return out;
}
