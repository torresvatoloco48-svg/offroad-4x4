import * as THREE from 'three';
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js';
import { getHeightData, HM_N } from './terrain.js';
import * as SH from './terrain_shader.js';
import { Q } from './quality.js';

const NEAR_SIZE = Q.near, NEAR_SEGS = Math.round(Q.near / 0.8);   // 0.8 m entre vértices cerca del camión
const FAR_SIZE = 3200, FAR_SEGS = 266;                              // 12 m entre vértices para las montañas lejanas
const FOG = 0.0028;                          // niebla: sube el número para ver menos lejos

export async function createWorld(canvas, onProgress = () => {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: Q.aa, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, Q.pr));
  renderer.setSize(innerWidth, innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.85;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.debug.onShaderError = (gl, prog, vs, fs) => {      // si un shader falla, se muestra en pantalla
    const msg = (gl.getShaderInfoLog(vs) || '') + (gl.getShaderInfoLog(fs) || '') + (gl.getProgramInfoLog(prog) || '');
    if (window.show) window.show('SHADER: ' + msg.slice(0, 700));
  };

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(65, innerWidth / innerHeight, 0.3, 5000);

  /* ---- Cielo ---- */
  const sky = await new EXRLoader().loadAsync('assets/sky/sky.exr', (e) => e.total && onProgress(0.5 * e.loaded / e.total));
  sky.mapping = THREE.EquirectangularReflectionMapping;
  scene.background = sky; scene.environment = sky;
  scene.fog = new THREE.FogExp2(0x9db0c3, FOG);

  /* ---- Sol (el del cielo está bajo, a la derecha) ---- */
  const SUN = new THREE.Vector3(112, 34, 14);
  const sun = new THREE.DirectionalLight(0xffd8a8, 3.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(Q.shadow, Q.shadow);
  Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 320 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.06;
  scene.add(sun, sun.target);

  /* ---- Texturas del terreno ---- */
  const tl = new THREE.TextureLoader(); const aniso = renderer.capabilities.getMaxAnisotropy();
  const tex = (f, srgb) => { const t = tl.load('assets/terrain/' + f); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  const T = {
    tG: tex('grass_c.jpg', true), tF: tex('forest_c.jpg', true), tR: tex('road_c.jpg', true), tK: tex('rock_c.jpg', true), tS: tex('snow_c.jpg', true),
    nG: tex('grass_n.jpg'), nF: tex('forest_n.jpg'), nR: tex('road_n.jpg'),
  };

  const hm = new THREE.DataTexture(getHeightData(), HM_N, HM_N, THREE.RGBAFormat, THREE.FloatType);
  hm.minFilter = hm.magFilter = THREE.NearestFilter; hm.generateMipmaps = false; hm.needsUpdate = true;

  function makeMat(far) {
    const m = new THREE.MeshStandardMaterial({ normalMap: T.nG, color: 0xffffff, roughness: 0.9, metalness: 0, envMapIntensity: 0.7 });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uHM: { value: hm }, uDrop: { value: far ? 0.45 : 0 }, uFar: { value: far ? 1 : 0 }, uHole: { value: Q.hole }, uC: { value: far ? m.userData.c : new THREE.Vector2() } });
      for (const k in T) sh.uniforms[k] = { value: T[k] };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\n' + SH.VERT_HEAD)
        .replace('#include <beginnormal_vertex>', SH.VERT_NORMAL)
        .replace('#include <begin_vertex>', SH.VERT_BEGIN);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\n' + SH.FRAG_HEAD)
        .replace('#include <map_fragment>', SH.FRAG_MAP)
        .replace('#include <roughnessmap_fragment>', SH.FRAG_ROUGH)
        .replace('#include <normal_fragment_maps>', SH.FRAG_NORMAL);
    };
    m.userData.c = new THREE.Vector2();
    return m;
  }
  const mkGeo = (size, segs) => { const g = new THREE.PlaneGeometry(size, size, segs, segs); g.rotateX(-Math.PI / 2); return g; };
  const near = new THREE.Mesh(mkGeo(NEAR_SIZE, NEAR_SEGS), makeMat(false));
  near.receiveShadow = true; near.frustumCulled = false;
  const farMat = makeMat(true);
  const far = new THREE.Mesh(mkGeo(FAR_SIZE, FAR_SEGS), farMat);
  far.frustumCulled = false;
  scene.add(near, far);

  addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
  onProgress(1);

  return {
    scene, camera, renderer, canvas,
    update(c) {
      near.position.set(Math.round(c.x / 4) * 4, 0, Math.round(c.z / 4) * 4);
      far.position.set(Math.round(c.x / 12) * 12, 0, Math.round(c.z / 12) * 12);
      farMat.userData.c.set(near.position.x, near.position.z);
      sun.position.copy(c).add(SUN); sun.target.position.copy(c);
    },
    render() { renderer.render(scene, camera); },
  };
}
