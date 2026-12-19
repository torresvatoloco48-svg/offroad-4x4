/* Niveles de calidad. Se guarda la elección y el botón GFX recarga el juego con el nivel nuevo. */
const PRESETS = {
  BAJO:  { pr: 1.0,  aa: false, shadow: 1024, treeShadow: false, r0: 0,  r1: 190, cap1: 1800, near: 200, hole: 90 },
  MEDIO: { pr: 1.25, aa: false, shadow: 1024, treeShadow: true,  r0: 26, r1: 230, cap1: 2600, near: 240, hole: 110 },
  ALTO:  { pr: 1.75, aa: true,  shadow: 2048, treeShadow: true,  r0: 46, r1: 280, cap1: 4200, near: 336, hole: 158 },
};
const ORDER = ['BAJO', 'MEDIO', 'ALTO'];
let name = 'MEDIO';
try { const s = localStorage.getItem('gfx'); if (PRESETS[s]) name = s; } catch (e) {}
export const Q = { name, ...PRESETS[name] };
export function nextQuality() {
  const n = ORDER[(ORDER.indexOf(Q.name) + 1) % ORDER.length];
  try { localStorage.setItem('gfx', n); } catch (e) {}
  location.reload();
}
