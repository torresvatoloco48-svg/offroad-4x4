/* Controles en pantalla: dirección, pedales, clutch, palanca de cambios, modos y HUD. */
const CSS = `
#ui{position:fixed;inset:0;pointer-events:none;z-index:6;font-family:system-ui,sans-serif;color:#fff}
#ui button,#lever{pointer-events:auto;touch-action:none}
#ui button{font:700 14px system-ui;color:#fff;background:#0009;border:2px solid #fff5;border-radius:14px;padding:0}
#ui button.on{background:#ff9d2eee;border-color:#fff;color:#000}
#tl{position:absolute;left:max(10px,env(safe-area-inset-left));top:calc(max(8px,env(safe-area-inset-top)) + 34px);display:flex;gap:8px}
#tl button{height:38px;padding:0 12px}
#toast{position:absolute;top:120px;left:50%;transform:translateX(-50%);background:#c00d;padding:8px 16px;border-radius:10px;font-weight:700;opacity:0;transition:opacity .25s;white-space:nowrap}
#toast.show{opacity:1}
#lever{position:absolute;right:max(12px,env(safe-area-inset-right));top:max(10px,env(safe-area-inset-top));width:70px;height:min(54vh,230px);background:#000a;border:2px solid #fff5;border-radius:16px}
#lever .n{position:absolute;left:0;width:100%;text-align:center;font:700 15px system-ui;transform:translateY(-50%);opacity:.75}
#lever .n.cur{color:#ff9d2e;opacity:1}
#lever:before{content:"";position:absolute;left:50%;top:14px;bottom:14px;width:6px;margin-left:-3px;background:#fff3;border-radius:3px}
#knob{position:absolute;left:50%;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#ffb84d,#c4660a);border:2px solid #fff;box-shadow:0 3px 8px #000a;transition:top .12s}
#knob.drag{transition:none}
#steer{position:absolute;left:max(14px,env(safe-area-inset-left));bottom:max(14px,env(safe-area-inset-bottom));display:flex;gap:14px}
#steer button{width:92px;height:92px;font-size:34px}
#pedals{position:absolute;right:max(14px,env(safe-area-inset-right));bottom:max(14px,env(safe-area-inset-bottom));display:flex;gap:10px;align-items:flex-end}
#pedals button{width:84px;font-size:13px}
#pClutch{height:96px}#pBrake{height:112px}#pGas{height:140px;width:96px!important;background:#1a6b2ecc!important}
#pBrake{background:#8a1c1ccc!important}
#pClutch.on,#pBrake.on,#pGas.on{filter:brightness(1.6)}
#hud{position:absolute;left:50%;top:max(8px,env(safe-area-inset-top));transform:translateX(-50%);text-align:center;text-shadow:0 2px 6px #000}
#spd{font:800 36px ui-monospace,monospace;line-height:1}
#hud small{font-size:12px;opacity:.8}
#rpmBar{width:min(34vw,200px);height:8px;background:#fff3;border-radius:4px;overflow:hidden;margin:4px auto}
#rpmBar i{display:block;height:100%;width:0;background:linear-gradient(90deg,#4ade80,#facc15 65%,#ef4444)}
#gearTxt{font:800 22px ui-monospace,monospace;color:#ff9d2e}
`;

const NOTCH_MAN = [['5', 5], ['4', 4], ['3', 3], ['2', 2], ['1', 1], ['N', 0], ['R', -1]];
const NOTCH_AUTO = [['D', 'D'], ['N', 0], ['R', -1]];

import { Q, nextQuality } from './quality.js';

export class Controls {
  constructor(vehicle) {
    this.v = vehicle;
    this.state = { throttle: 0, brake: 0, clutch: false, steer: 0 };
    this.held = { gas: false, brake: false, clutch: false, left: false, right: false };
    this.thr = 0; this.brk = 0; this.str = 0;
    this.dragging = false;

    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    const ui = document.createElement('div'); ui.id = 'ui';
    ui.innerHTML = `
      <div id="tl"><button id="bMode">AUTO</button><button id="bEng">MOTOR OFF</button><button id="bReset">↺</button><button id="bGfx">GFX</button></div>
      <div id="toast"></div>
      <div id="lever"><div id="knob"></div></div>
      <div id="steer"><button id="bL">◀</button><button id="bR">▶</button></div>
      <div id="hud"><div id="spd">0</div><small>km/h</small><div id="rpmBar"><i></i></div><small id="rpmTxt">0 rpm</small><div id="gearTxt">N</div></div>
      <div id="pedals"><button id="pClutch">CLUTCH</button><button id="pBrake">FRENO</button><button id="pGas">GAS</button></div>`;
    document.body.appendChild(ui);
    this.$ = (id) => ui.querySelector('#' + id);

    const hold = (id, key) => {
      const el = this.$(id);
      const on = (e) => { e.preventDefault(); el.setPointerCapture(e.pointerId); this.held[key] = true; el.classList.add('on'); };
      const off = () => { this.held[key] = false; el.classList.remove('on'); };
      el.addEventListener('pointerdown', on);
      el.addEventListener('pointerup', off); el.addEventListener('pointercancel', off); el.addEventListener('lostpointercapture', off);
    };
    hold('pGas', 'gas'); hold('pBrake', 'brake'); hold('pClutch', 'clutch'); hold('bL', 'left'); hold('bR', 'right');
    ui.addEventListener('contextmenu', (e) => e.preventDefault());

    this.$('bMode').addEventListener('click', () => {
      const next = { AUTO: 'SEMI', SEMI: 'MAN', MAN: 'AUTO' }[this.v.mode];
      this.v.setMode(next);
      this.$('bMode').textContent = { AUTO: 'AUTO', SEMI: 'SEMI', MAN: 'MANUAL' }[next];
      this.buildLever();
    });
    this.$('bEng').addEventListener('click', () => this.v.toggleEngine());
    this.$('bGfx').textContent = 'GFX ' + Q.name;
    this.$('bGfx').addEventListener('click', nextQuality);
    this.$('bReset').addEventListener('click', () => this.v.reset(this.v.pos.x, this.v.pos.z, this.v.heading()));

    this.buildLever();
    this.bindLever();
    this.bindKeys();
  }

  /* ---------- palanca ---------- */
  buildLever() {
    const lever = this.$('lever');
    lever.querySelectorAll('.n').forEach((n) => n.remove());
    this.notches = this.v.mode === 'AUTO' ? NOTCH_AUTO : NOTCH_MAN;
    const n = this.notches.length;
    this.notches.forEach(([label], i) => {
      const d = document.createElement('div'); d.className = 'n'; d.textContent = label;
      d.style.top = this.notchY(i) + '%'; d.dataset.i = i; lever.appendChild(d);
    });
  }
  notchY(i) { return 8 + (84 * i) / (this.notches.length - 1); }
  currentNotch() {
    const v = this.v;
    if (v.mode === 'AUTO') return v.autoDrive ? 0 : (v.gear < 0 ? 2 : 1);
    return this.notches.findIndex(([, g]) => g === v.gear);
  }
  bindLever() {
    const lever = this.$('lever'), knob = this.$('knob');
    const yPct = (e) => { const r = lever.getBoundingClientRect(); return Math.min(92, Math.max(8, ((e.clientY - r.top) / r.height) * 100)); };
    lever.addEventListener('pointerdown', (e) => { e.preventDefault(); lever.setPointerCapture(e.pointerId); this.dragging = true; knob.classList.add('drag'); knob.style.top = yPct(e) + '%'; });
    lever.addEventListener('pointermove', (e) => { if (this.dragging) knob.style.top = yPct(e) + '%'; });
    const end = (e) => {
      if (!this.dragging) return;
      this.dragging = false; knob.classList.remove('drag');
      const p = yPct(e); let best = 0, bd = 1e9;
      this.notches.forEach((_, i) => { const d = Math.abs(this.notchY(i) - p); if (d < bd) { bd = d; best = i; } });
      this.v.requestGear(this.notches[best][1]);       // si no se puede (sin clutch) la palanca regresa sola
    };
    lever.addEventListener('pointerup', end); lever.addEventListener('pointercancel', end);
  }

  bindKeys() {
    const map = { ArrowUp: 'gas', KeyW: 'gas', ArrowDown: 'brake', KeyS: 'brake', Space: 'brake', ShiftLeft: 'clutch', ShiftRight: 'clutch', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };
    addEventListener('keydown', (e) => {
      if (map[e.code]) { this.held[map[e.code]] = true; e.preventDefault(); }
      if (e.repeat) return;
      if (e.code === 'KeyE') this.v.toggleEngine();
      if (e.code === 'KeyX' || e.code === 'KeyZ') {
        const g = this.v.gear + (e.code === 'KeyX' ? 1 : -1);
        if (g >= -1 && g <= 5) this.v.requestGear(g);
      }
    });
    addEventListener('keyup', (e) => { if (map[e.code]) this.held[map[e.code]] = false; });
  }

  toast(msg) {
    const t = this.$('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(this._tt); this._tt = setTimeout(() => t.classList.remove('show'), 1800);
  }

  /* ---------- cada frame ---------- */
  update(dt) {
    const h = this.held, s = this.state;
    this.thr += ((h.gas ? 1 : 0) - this.thr) * Math.min(1, dt * (h.gas ? 5 : 10));
    this.brk += ((h.brake ? 1 : 0) - this.brk) * Math.min(1, dt * (h.brake ? 6 : 12));
    const sT = (h.left ? 1 : 0) - (h.right ? 1 : 0);
    const sr = sT === 0 ? 4.5 : 2.8;
    this.str += Math.max(-sr * dt, Math.min(sr * dt, sT - this.str));
    s.throttle = this.thr; s.brake = this.brk; s.clutch = h.clutch; s.steer = this.str;
  }

  updateHud() {
    const v = this.v;
    if (v.msg) { this.toast(v.msg); v.msg = ''; }
    this.$('spd').textContent = Math.round(Math.abs(v.fwdSpeed) * 3.6);
    this.$('rpmBar').firstElementChild.style.width = Math.min(100, (v.rpm / 2400) * 100) + '%';
    this.$('rpmTxt').textContent = Math.round(v.rpm / 10) * 10 + ' rpm';
    const g = v.gear;
    this.$('gearTxt').textContent = (v.mode === 'AUTO' && v.autoDrive ? 'D' + g : g === 0 ? 'N' : g < 0 ? 'R' : String(g)) + (v.engineOn ? '' : '  · APAGADO') + (v.mud > 0.5 ? '  · LODO' : '');
    const eng = this.$('bEng'); eng.textContent = v.engineOn ? 'MOTOR ON' : 'MOTOR OFF'; eng.classList.toggle('on', v.engineOn);
    const ci = this.currentNotch();
    this.$('lever').querySelectorAll('.n').forEach((n) => n.classList.toggle('cur', +n.dataset.i === ci));
    if (!this.dragging && ci >= 0) this.$('knob').style.top = this.notchY(ci) + '%';
    this.$('pClutch').style.opacity = v.mode === 'AUTO' ? 0.45 : 1;
  }
}
