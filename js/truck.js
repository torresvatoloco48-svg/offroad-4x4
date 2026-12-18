import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);
const IDS = { LF: 128, LR: 136, RF: 144, RR: 152 };

/* Cada llanta es un nodo HUB_xx. Aquí se mueve hacia arriba/abajo (suspensión),
   gira (rodar) y las delanteras se orientan (dirección). */
export async function loadTruck(scene, onProgress = () => {}) {
  const gltf = await new GLTFLoader().loadAsync('assets/truck.glb', (e) => e.total && onProgress(e.loaded / e.total));
  const root = new THREE.Group();
  const model = gltf.scene;
  root.add(model);
  model.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  root.updateMatrixWorld(true);

  const wheels = {};
  for (const id of Object.keys(IDS)) {
    const hub = model.getObjectByName('HUB_' + id + '_' + IDS[id]);
    const wheel = hub.children.find((c) => c.name.startsWith('WHEEL'));
    const parent = hub.parent;
    const pm = parent.matrixWorld;
    const hubInv3 = new THREE.Matrix3().setFromMatrix4(hub.matrixWorld).invert();
    const parInv3 = new THREE.Matrix3().setFromMatrix4(pm).invert();
    wheels[id] = {
      hub, wheel,
      x0: new THREE.Vector3().setFromMatrixPosition(hub.matrixWorld),
      invParent: pm.clone().invert(),
      axle: X.clone().applyMatrix3(hubInv3).normalize(),       // eje de giro (en espacio de la llanta)
      steerAxis: Y.clone().applyMatrix3(parInv3).normalize(),  // eje vertical (en espacio del padre)
      sSpin: hub.matrixWorld.determinant() < 0 ? -1 : 1,
      sSteer: pm.determinant() < 0 ? -1 : 1,
      qHub: hub.quaternion.clone(), qWheel: wheel.quaternion.clone(),
    };
  }

  scene.add(root);
  const tmp = new THREE.Vector3(), qa = new THREE.Quaternion();

  return {
    root, model, wheels,
    /* Pone el camión y cada llanta en la pose que calculó la física */
    sync(vehicle) {
      vehicle.rootPosition(root.position);
      root.quaternion.copy(vehicle.q);
      for (const vw of vehicle.wheels) {
        const w = wheels[vw.d.id];
        tmp.set(w.x0.x, 1.02 - vw.t, w.x0.z).applyMatrix4(w.invParent);   // suspensión
        w.hub.position.copy(tmp);
        const steer = vw.d.front ? vehicle.steerV : 0;
        qa.setFromAxisAngle(w.steerAxis, steer * w.sSteer);
        w.hub.quaternion.copy(qa).multiply(w.qHub);
        qa.setFromAxisAngle(w.axle, vw.spin * w.sSpin);
        w.wheel.quaternion.copy(qa).multiply(w.qWheel);
      }
    },
  };
}
