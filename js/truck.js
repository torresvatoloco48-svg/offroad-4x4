import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/* Medidas reales del modelo (metros): distancia entre ejes 4.29, ancho de vía 2.16,
   centro de llanta a 0.65 m del suelo, frente del camión = +Z. */
export async function loadTruck(scene, onProgress = () => {}) {
  const gltf = await new GLTFLoader().loadAsync('assets/truck.glb', (e) => e.total && onProgress(e.loaded / e.total));
  const root = new THREE.Group();
  const model = gltf.scene;
  root.add(model);

  model.traverse((o) => {
    if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; }
  });

  // Cada llanta es un nodo HUB_xx (LF = delantera izq., RF = delantera der., LR/RR = traseras).
  // En el Paso 2 cada una tendrá su propia suspensión y física.
  const wheels = {};
  for (const id of ['LF', 'RF', 'LR', 'RR']) wheels[id] = model.getObjectByName('HUB_' + id + '_' + { LF: 128, LR: 136, RF: 144, RR: 152 }[id]);

  scene.add(root);
  return { root, model, wheels };
}
