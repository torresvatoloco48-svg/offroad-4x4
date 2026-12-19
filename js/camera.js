import * as THREE from 'three';
import { terrainHeight } from './terrain.js';

/* Cámara que sigue al camión. Desliza el dedo para mirar alrededor;
   si lo sueltas unos segundos vuelve solita a ponerse detrás. */
export class CameraRig {
  constructor(camera, canvas) {
    this.camera = camera;
    this.offYaw = 0; this.pitch = 0.2; this.dist = 12.5;
    this.head = 0; this.idle = 9;
    this.target = new THREE.Vector3();
    this.first = true;
    this.drag = null;

    canvas.addEventListener('pointerdown', (e) => { this.drag = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', (e) => {
      if (!this.drag) return;
      this.offYaw -= (e.clientX - this.drag.x) * 0.006;
      this.pitch = Math.max(0.02, Math.min(1.3, this.pitch + (e.clientY - this.drag.y) * 0.004));
      this.drag = { x: e.clientX, y: e.clientY }; this.idle = 0;
    });
    const end = () => (this.drag = null);
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
  }

  update(dt, pos, heading) {
    if (this.first) { this.head = heading; this.target.copy(pos); this.first = false; }
    this.idle += dt;
    if (!this.drag && this.idle > 2.5) this.offYaw *= Math.exp(-dt * 1.5);
    let d = heading - this.head; d = Math.atan2(Math.sin(d), Math.cos(d));
    this.head += d * (1 - Math.exp(-dt * 1.4));   // gira despacio: no se mece con cada bache
    const k = 1 - Math.exp(-dt * 10), ky = 1 - Math.exp(-dt * 2.5);
    this.target.x += (pos.x - this.target.x) * k; this.target.z += (pos.z - this.target.z) * k;
    this.target.y += (pos.y - this.target.y) * ky;   // la altura sube/baja suave

    const yaw = this.head + Math.PI + this.offYaw, cp = Math.cos(this.pitch);
    const tx = this.target.x, ty = this.target.y + 1.6, tz = this.target.z;
    this.camera.position.set(tx + Math.sin(yaw) * cp * this.dist, ty + Math.sin(this.pitch) * this.dist, tz + Math.cos(yaw) * cp * this.dist);
    const minY = terrainHeight(this.camera.position.x, this.camera.position.z) + 0.7;
    if (this.camera.position.y < minY) this.camera.position.y = minY;
    this.camera.lookAt(tx, ty, tz);
  }
}
