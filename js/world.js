import * as THREE from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { heightData, HM_N, HM_TS } from './terrain.js';

const TILE = 4;            // metros por repetición de textura (múltiplo de 0.8 = separación de vértices)
const VIEW = 150;          // distancia de visión en metros
const SIZE = 336;          // 420 segmentos * 0.8 m
const SEGS = 420;

export async function createWorld(canvas, onProgress = () => {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(65, innerWidth / innerHeight, 0.1, VIEW + 20);

  /* ---- Cielo ---- */
  const hdr = await new RGBELoader().loadAsync('assets/sky.hdr', (e) => e.total && onProgress(0.3 * e.loaded / e.total));
  hdr.mapping = THREE.EquirectangularReflectionMapping;
  scene.background = hdr;
  scene.environment = hdr;
  scene.fog = new THREE.Fog(0xc4b8a8, VIEW * 0.4, VIEW);

  /* ---- Sol bajo: sombras largas = el relieve se nota ---- */
  const SUN_OFFSET = new THREE.Vector3(-70, 42, 55);
  const sun = new THREE.DirectionalLight(0xffe2bd, 3.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -28, right: 28, top: 28, bottom: -28, near: 1, far: 200 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.06;
  scene.add(sun, sun.target);

  /* ---- Terreno ---- */
  const tl = new THREE.TextureLoader();
  const aniso = renderer.capabilities.getMaxAnisotropy();
  const tex = (name, srgb = false) => {
    const t = tl.load('assets/ground/' + name);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = aniso;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };

  const hm = new THREE.DataTexture(heightData, HM_N, HM_N, THREE.RGBAFormat, THREE.FloatType);
  hm.minFilter = hm.magFilter = THREE.NearestFilter;
  hm.generateMipmaps = false;
  hm.needsUpdate = true;

  const mat = new THREE.MeshStandardMaterial({
    map: tex('color.jpg', true),
    normalMap: tex('normal.jpg'),
    normalScale: new THREE.Vector2(1.8, 1.8),
    roughnessMap: tex('rough.jpg'),
    aoMap: tex('ao.jpg'),
    envMapIntensity: 0.7,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uHM = { value: hm };

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D uHM;
        varying vec2 vTerr;
        varying vec2 vWp;
        vec4 hmF(vec2 ij){ ij = mod(ij, ${HM_N}.0); return texture2D(uHM, (ij + 0.5) / ${HM_N}.0); }
        vec4 hmAt(vec2 p){
          vec2 t = p / ${HM_TS}.0 - 0.5; vec2 i = floor(t); vec2 f = t - i;
          return mix(mix(hmF(i), hmF(i + vec2(1.,0.)), f.x), mix(hmF(i + vec2(0.,1.)), hmF(i + vec2(1.,1.)), f.x), f.y);
        }`)
      .replace('#include <beginnormal_vertex>', `
        vec2 wp = (modelMatrix * vec4(position, 1.0)).xz;
        float e = 0.8;
        float gx = hmAt(wp + vec2(e, 0.)).r - hmAt(wp - vec2(e, 0.)).r;
        float gz = hmAt(wp + vec2(0., e)).r - hmAt(wp - vec2(0., e)).r;
        vec3 objectNormal = normalize(vec3(-gx / (2.*e), 1.0, -gz / (2.*e)));`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 hmv = hmAt(wp);
        transformed.y += hmv.r;
        vTerr = hmv.rg;
        vWp = wp;`);

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec2 vTerr;
        varying vec2 vWp;`)
      .replace('#include <map_fragment>', `
        // dos muestras a distinta escala (ambas ancladas al MUNDO) → no se nota la repetición
        vec4 sampledDiffuseColor = mix(texture2D(map, vMapUv), texture2D(map, vWp / ${TILE}.0 * 0.23 + vec2(0.37, 0.11)), 0.45);
        diffuseColor *= sampledDiffuseColor;
        // lodo: zonas húmedas (G bajo) → café oscuro y brillante
        float mud = 1.0 - smoothstep(0.35, 0.50, vTerr.y);
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.34, 0.27, 0.22), mud);
        diffuseColor.rgb *= mix(0.88, 1.12, smoothstep(0.5, 0.95, vTerr.y));
        diffuseColor.rgb *= mix(0.85, 1.1, smoothstep(-2.0, 2.5, vTerr.x));`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.14, mud);`);
  };

  const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEGS, SEGS);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / TILE, -pos.getZ(i) / TILE);
  const ground = new THREE.Mesh(geo, mat);
  ground.receiveShadow = true;
  ground.frustumCulled = false;   // los vértices se desplazan en la GPU
  scene.add(ground);

  addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
  });
  onProgress(1);

  return {
    scene, camera, renderer, canvas,
    update(center) {
      ground.position.x = Math.round(center.x / TILE) * TILE;
      ground.position.z = Math.round(center.z / TILE) * TILE;
      sun.position.copy(center).add(SUN_OFFSET);
      sun.target.position.copy(center);
    },
    render() { renderer.render(scene, camera); },
  };
}
