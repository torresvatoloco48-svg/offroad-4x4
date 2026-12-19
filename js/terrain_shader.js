/* Trozos de shader del terreno (se inyectan en MeshStandardMaterial).
   Capas: pasto, suelo de bosque, camino, roca (triplanar, sin estirarse), nieve, lodo. */
export const VERT_HEAD = `
uniform sampler2D uHM;
uniform float uDrop;
varying vec4 vTerr;
varying vec2 vWp;
varying vec3 vWn;
vec4 hmF(vec2 ij){ ij = clamp(ij, vec2(0.0), vec2(1023.0)); return texture2D(uHM, (ij + 0.5) / 1024.0); }
vec4 hmAt(vec2 p){
  vec2 t = p / 4.0 - 0.5; vec2 i = floor(t); vec2 f = t - i;
  return mix(mix(hmF(i), hmF(i + vec2(1.0, 0.0)), f.x), mix(hmF(i + vec2(0.0, 1.0)), hmF(i + vec2(1.0, 1.0)), f.x), f.y);
}`;
export const VERT_NORMAL = `
vec2 wp = (modelMatrix * vec4(position, 1.0)).xz;
float e = 2.0;
float gx = hmAt(wp + vec2(e, 0.0)).r - hmAt(wp - vec2(e, 0.0)).r;
float gz = hmAt(wp + vec2(0.0, e)).r - hmAt(wp - vec2(0.0, e)).r;
vec3 objectNormal = normalize(vec3(-gx / (2.0 * e), 1.0, -gz / (2.0 * e)));`;
export const VERT_BEGIN = `
vec3 transformed = vec3( position );
vec4 hmv = hmAt(wp);
transformed.y += hmv.r - uDrop;
vTerr = hmv; vWp = wp; vWn = objectNormal;`;

export const FRAG_HEAD = `
uniform sampler2D tG; uniform sampler2D tF; uniform sampler2D tR; uniform sampler2D tK; uniform sampler2D tS;
uniform sampler2D nG; uniform sampler2D nF; uniform sampler2D nR;
uniform float uFar; uniform float uHole; uniform vec2 uC;
varying vec4 vTerr;
varying vec2 vWp;
varying vec3 vWn;`;
export const FRAG_MAP = `
if (uFar > 0.5 && max(abs(vWp.x - uC.x), abs(vWp.y - uC.y)) < uHole) discard;
vec2 w = vWp;
vec3 gr = mix(texture2D(tG, w / 3.0).rgb, texture2D(tG, w * 0.071 + vec2(0.37, 0.11)).rgb, 0.4);
vec3 fo = mix(texture2D(tF, w / 3.0).rgb, texture2D(tF, w * 0.067 + vec2(0.2, 0.6)).rgb, 0.4);
vec3 rd = texture2D(tR, w / 2.5).rgb;
float nz = texture2D(tF, w * 0.013).g;
float wRoad = smoothstep(0.35, 0.65, vTerr.z + (nz - 0.5) * 0.35);
float wFor = smoothstep(0.2, 0.55, vTerr.w + (nz - 0.5) * 0.3);
vec3 col = mix(gr, fo, wFor);
col = mix(col, rd, wRoad);
float mud = 1.0 - smoothstep(0.35, 0.50, vTerr.y);
col *= mix(vec3(1.0), vec3(0.34, 0.27, 0.22), mud * (1.0 - wRoad * 0.7));
float slope = 1.0 - vWn.y;
float wRock = smoothstep(0.30, 0.50, slope + (nz - 0.5) * 0.15);
vec3 bw = pow(abs(vWn), vec3(4.0));
vec3 rk = (texture2D(tK, vec2(w.x, vTerr.x) / 7.0).rgb * bw.z + texture2D(tK, vec2(w.y, vTerr.x) / 7.0).rgb * bw.x) / (bw.x + bw.z + 0.001);
col = mix(col, rk, wRock);
float wSnow = smoothstep(330.0, 400.0, vTerr.x + (nz - 0.5) * 60.0) * (1.0 - smoothstep(0.35, 0.6, slope));
col = mix(col, texture2D(tS, w / 4.0).rgb, wSnow);
col *= mix(0.85, 1.1, smoothstep(0.5, 0.95, vTerr.y));
diffuseColor.rgb *= col;`;
export const FRAG_ROUGH = `
float roughnessFactor = mix(mix(0.93, 0.85, wRock), 0.14, mud);
roughnessFactor = mix(roughnessFactor, 0.65, wSnow);`;
export const FRAG_NORMAL = `
vec2 wn = vec2(vWp.x, -vWp.y);
vec3 nG_ = texture2D(nG, wn / 3.0).xyz * 2.0 - 1.0;
vec3 nF_ = texture2D(nF, wn / 3.0).xyz * 2.0 - 1.0;
vec3 nR_ = texture2D(nR, wn / 2.5).xyz * 2.0 - 1.0;
vec3 mapN = mix(mix(nG_, nF_, wFor), nR_, wRoad);
mapN.xy *= 1.5 * (1.0 - wRock) * (1.0 - mud * 0.6);
normal = normalize(tbn * mapN);`;
