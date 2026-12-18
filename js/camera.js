import * as THREE from 'three';
import { terrainHeight } from './terrain.js';

/* Cámara orbital: desliza el dedo (o mouse) para mirar alrededor del camión. */
export class CameraRig {
  constructor(camera, canvas) {
    this.camera = camera;
    this.yaw = Math.PI;      // detrás del camión (el frente del camión es +Z)
    this.pitch = 0.22;
    this.dist = 11;
    this.target = new THREE.Vector3();
    this.drag = null;

    canvas.addEventListener('pointerdown', (e) => { this.drag = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', (e) => {
      if (!this.drag) return;
      this.yaw   -= (e.clientX - this.drag.x) * 0.006;
      this.pitch += (e.clientY - this.drag.y) * 0.004;
      this.pitch = Math.max(0.02, Math.min(1.3, this.pitch));
      this.drag = { x: e.clientX, y: e.clientY };
    });
    const end = () => (this.drag = null);
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
  }

  update(dt, truckPos) {
    this.target.set(truckPos.x, truckPos.y + 1.8, truckPos.z);
    const cp = Math.cos(this.pitch);
    this.camera.position.set(
      this.target.x + Math.sin(this.yaw) * cp * this.dist,
      this.target.y + Math.sin(this.pitch) * this.dist,
      this.target.z + Math.cos(this.yaw) * cp * this.dist
    );
    // la cámara nunca se mete debajo del suelo
    const minY = terrainHeight(this.camera.position.x, this.camera.position.z) + 0.7;
    if (this.camera.position.y < minY) this.camera.position.y = minY;
    this.camera.lookAt(this.target);
  }
}
