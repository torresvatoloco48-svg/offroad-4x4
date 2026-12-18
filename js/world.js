import * as THREE from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';

const TILE = 4;            // metros que cubre una repetición de la textura
const VIEW = 150;          // distancia de visión en metros
const SIZE = 340;          // la planicie sigue al camión, así es "infinita"

export async function createWorld(canvas, onProgress = () => {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(65, innerWidth / innerHeight, 0.1, VIEW + 20);

  /* ---- Cielo (HDR) ---- */
  const hdr = await new RGBELoader().loadAsync('assets/sky.hdr', (e) => e.total && onProgress(0.3 * e.loaded / e.total));
  hdr.mapping = THREE.EquirectangularReflectionMapping;
  scene.background = hdr;
  scene.environment = hdr;
  scene.fog = new THREE.Fog(0xb9b2a6, VIEW * 0.45, VIEW);   // se pierde en 150 m

  /* ---- Luz solar con sombras que siguen al camión ---- */
  const sun = new THREE.DirectionalLight(0xfff0dd, 2.2);
  sun.position.set(40, 60, 25);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -25, right: 25, top: 25, bottom: -25, near: 1, far: 160 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.05;
  scene.add(sun, sun.target);

  /* ---- Terreno: texturas 1K + displacement (relieve real) ---- */
  const tl = new THREE.TextureLoader();
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const tex = (name, srgb = false) => {
    const t = tl.load('assets/ground/' + name);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = maxAniso;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const mat = new THREE.MeshStandardMaterial({
    map: tex('color.jpg', true),
    normalMap: tex('normal.jpg'),
    normalScale: new THREE.Vector2(1.3, 1.3),
    roughnessMap: tex('rough.jpg'),
    aoMap: tex('ao.jpg'),
    displacementMap: tex('disp.jpg'),
    displacementScale: 0.18,
    displacementBias: -0.09,
  });

  const geo = new THREE.PlaneGeometry(SIZE, SIZE, 420, 420);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / TILE, -pos.getZ(i) / TILE);
  const ground = new THREE.Mesh(geo, mat);
  ground.receiveShadow = true;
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
      // El suelo salta de a TILE metros → la textura nunca "se desliza"
      ground.position.x = Math.round(center.x / TILE) * TILE;
      ground.position.z = Math.round(center.z / TILE) * TILE;
      sun.position.set(center.x + 40, 60, center.z + 25);
      sun.target.position.copy(center);
    },
    render() { renderer.render(scene, camera); },
  };
}
