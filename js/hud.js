export class FpsCounter {
  constructor(el) { this.el = el; this.frames = 0; this.t0 = performance.now(); }
  tick(now) {
    this.frames++;
    if (now - this.t0 >= 500) {
      const fps = Math.round(this.frames * 1000 / (now - this.t0));
      this.el.textContent = fps + ' FPS';
      this.frames = 0; this.t0 = now;
    }
  }
}
