import * as THREE from 'three';
import { terrainHeight, terrainNormal, terrainSoft } from './terrain.js';
import { treesNear } from './trees.js';

const V3 = THREE.Vector3, Q = THREE.Quaternion;
const G = 9.81;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const RPM = 60 / (2 * Math.PI);

/* ===================== PARÁMETROS DEL CAMIÓN (metros, kg, Nm) ===================== */
const P = {
  mass: 8000,
  com: new V3(0, 1.25, 0.1),            // centro de masa (relativo al origen del modelo)
  Ix: 60000, Iy: 60000, Iz: 24000,      // inercia: cabeceo, giro, balanceo
  R: 0.65, Iw: 90,                      // radio y inercia de cada llanta
  anchorY: 1.02, rest: 0.55, tMin: 0.12, tMax: 0.70,   // suspensión (recorrido)
  k: 110000, cComp: 11000, cReb: 15000, arb: 40000,
  mu: 0.9, cdA: 6.3, sinkBase: 0.12, digMax: 0.34, bow: 42000,
  // motor
  idleRpm: 750, maxRpm: 2400, Tmax: 1800, Ie: 2.5,
  // caja
  ratios: [0, 6.0, 3.5, 2.2, 1.45, 1.0], rev: 5.5, final: 5.8,
  clutchCap: 3600, clutchK: 400, brakeT: 12000,
};
const WHEELS = [
  { id: 'LF', x: 1.08, z: 2.326, front: true },
  { id: 'RF', x: -1.08, z: 2.326, front: true },
  { id: 'LR', x: 1.08, z: -1.967, front: false },
  { id: 'RR', x: -1.08, z: -1.967, front: false },
];
// puntos de la carrocería que pueden pegar contra el suelo (parachoques, panza, atrás)
const BODY_PTS = [
  [0.9, 0.6, 4.2], [-0.9, 0.6, 4.2], [0.9, 0.55, -3.6], [-0.9, 0.55, -3.6],
  [1.0, 0.5, 0.3], [-1.0, 0.5, 0.3], [0, 0.45, 1.2], [0, 0.45, -1.2],
].map((a) => new V3(...a));

// temporales para no generar basura cada frame
const t1 = new V3(), t2 = new V3(), t3 = new V3(), t4 = new V3(), t5 = new V3(), t6 = new V3();
const TREE_PTS = [[0.95,0.7,4.2],[-0.95,0.7,4.2],[1.2,1.6,3.6],[-1.2,1.6,3.6],[1.1,0.7,-3.8],[-1.1,0.7,-3.8],[1.25,0.9,0.5],[-1.25,0.9,0.5],[1.25,0.9,-1.5],[-1.25,0.9,-1.5]].map((a) => new V3(...a));
const tq = new Q(), tq2 = new Q();
const F = new V3(), T = new V3();
const UP = new V3(0, 1, 0);

export class Vehicle {
  constructor() {
    this.pos = new V3(); this.q = new Q(); this.vel = new V3(); this.w = new V3();
    this.wheels = WHEELS.map((d) => ({
      d, anchorL: new V3(d.x, P.anchorY, d.z).sub(P.com),
      omega: 0, t: P.rest - 0.18, contact: false, fn: 0, comp: 0, spin: 0, sink: 0, dig: 0, slip: 0,
      n: new V3(0, 1, 0), cp: new V3(), anchorW: new V3(), vA: 0, tireT: 0, pen: 0, soft: 0,
    }));
    this.we = 0;                 // velocidad angular del motor (rad/s)
    this.engineOn = false; this.starter = 0;
    this.gear = 0; this.autoDrive = false; this.mode = 'AUTO';
    this.clutchUser = 0; this.clutchAuto = 1; this.clutchEff = 1;
    this.shift = null; this.sinceShift = 9;
    this.steerV = 0; this.brakeV = 0;
    this.msg = '';
    this.nearTrees = [];
    this.speed = 0; this.rpm = 0; this.fwdSpeed = 0;
    this.reset(2048, 2048, 0);
  }

  reset(x, z, yaw) {
    tq.setFromAxisAngle(UP, yaw);
    this.q.copy(tq);
    const rootY = terrainHeight(x, z) + 0.25;
    this.pos.set(x, rootY, z).add(t1.copy(P.com).applyQuaternion(this.q));
    this.vel.set(0, 0, 0); this.w.set(0, 0, 0);
    for (const w of this.wheels) { w.omega = 0; w.t = P.rest - 0.18; w.sink = 0; w.dig = 0; }
    this.we = this.engineOn ? P.idleRpm / RPM : 0;
  }

  /* ---------- posición/orientación para dibujar ---------- */
  rootPosition(out) { return out.copy(P.com).applyQuaternion(this.q).negate().add(this.pos); }
  heading() { t1.set(0, 0, 1).applyQuaternion(this.q); return Math.atan2(t1.x, t1.z); }

  /* ---------- mando de la caja y el motor ---------- */
  setMode(m) {
    this.mode = m;
    if (m === 'AUTO') { if (this.gear > 0) this.autoDrive = true; else this.autoDrive = false; }
    else this.autoDrive = false;
  }
  // g: -1 (reversa), 0 (neutral), 1..5, o 'D'. Devuelve false si no se pudo (p.ej. sin clutch).
  requestGear(g) {
    if (g === 'D') { if (this.mode !== 'AUTO') return false; this.autoDrive = true; if (this.gear < 1) this.startShift(1); return true; }
    if (this.mode === 'AUTO') { this.autoDrive = false; this.startShift(g); return true; }
    if (g === this.gear) return true;
    if (this.mode === 'MAN') {
      if (this.clutchUser < 0.65) { this.msg = '¡Pisa el clutch!'; return false; }
      this.gear = g; return true;
    }
    this.startShift(g); return true;       // SEMI: el clutch lo mete la computadora
  }
  startShift(g) { if (g === this.gear) return; this.shift = { t: 0, target: g }; }
  toggleEngine() {
    if (this.engineOn) { this.engineOn = false; return; }
    if (this.mode === 'MAN' && this.gear !== 0 && this.clutchUser < 0.5) { this.msg = 'Pisa el clutch o pon N para encender'; return; }
    this.engineOn = true; this.starter = 1.0; if (this.we < 20) this.we = 20;
  }

  /* ---------- lógica por frame (clutch, cambios automáticos) ---------- */
  control(dt, inp) {
    const thr = inp.throttle;
    this.sinceShift += dt;
    // pedal de clutch del jugador: se pisa rápido y se suelta con "mordida"
    const target = inp.clutch ? 1 : 0;
    const rate = target > this.clutchUser ? 7 : 1.5;
    this.clutchUser += clamp(target - this.clutchUser, -rate * dt, rate * dt);

    // secuencia de cambio (SEMI y AUTO)
    let cTarget;
    const rpm = this.rpm;
    if (this.mode === 'AUTO' && this.autoDrive && !this.shift && this.gear >= 1) {
      if (this.sinceShift > 1.0) {
        if (this.gear < 5 && ((rpm > 1950 && thr > 0.35) || (rpm > 1650 && thr <= 0.35))) this.startShift(this.gear + 1);
        else if (this.gear > 1 && (rpm < 950 || (thr > 0.85 && rpm < 1350))) this.startShift(this.gear - 1);
      }
    }
    if (this.shift) {
      this.shift.t += dt;
      if (this.shift.t > 0.17 && this.gear !== this.shift.target) { this.gear = this.shift.target; this.sinceShift = 0; }
      if (this.shift.t > 0.4) this.shift = null;
      cTarget = 1;
    } else {
      // clutch automático tipo centrífugo: abre cerca de ralentí, cierra al subir rpm
      cTarget = 1 - sstep(820, 1150, rpm);
      if (inp.brake > 0.5 && this.fwdSpeed < 1.5 && Math.abs(this.fwdSpeed) < 1.5) cTarget = 1;
    }
    const cr = cTarget > this.clutchAuto ? 12 : 4;
    this.clutchAuto += clamp(cTarget - this.clutchAuto, -cr * dt, cr * dt);

    this.clutchEff = this.mode === 'MAN' ? this.clutchUser : (this.mode === 'SEMI' ? Math.max(this.clutchAuto, this.clutchUser) : this.clutchAuto);

    // dirección y freno suavizados
    const sMax = 0.55 / (1 + Math.abs(this.fwdSpeed) / 10);
    const sT = inp.steer * sMax;
    this.steerV += clamp(sT - this.steerV, -1.6 * dt, 1.6 * dt);
    this.brakeV = inp.brake;
  }

  /* ---------- un paso de física ---------- */
  step(h, inp) {
    const q = this.q;
    F.set(0, -P.mass * G, 0); T.set(0, 0, 0);
    const sp = this.vel.length();
    F.addScaledVector(this.vel, -0.5 * 1.2 * P.cdA * sp);

    const wh = this.wheels;
    /* --- 1) geometría de cada llanta contra el suelo --- */
    for (const w of wh) {
      t1.copy(w.anchorL).applyQuaternion(q); w.anchorW.copy(this.pos).add(t1);       // ancla en el mundo
      const up = t2.set(0, 1, 0).applyQuaternion(q);
      // normal aprox. del suelo bajo la llanta
      t3.copy(w.anchorW).addScaledVector(up, -w.t);
      terrainNormal(t3.x, t3.z, w.n);
      const ny = w.n.y;
      w.soft = terrainSoft(t3.x, t3.z);
      const sinkT = w.soft * (P.sinkBase + w.dig);
      w.sink += (sinkT - w.sink) * Math.min(1, h * 5);
      const g = (t) => {
        const cx = w.anchorW.x - up.x * t, cy = w.anchorW.y - up.y * t, cz = w.anchorW.z - up.z * t;
        return (cy - (terrainHeight(cx, cz) - w.sink)) * ny - P.R;
      };
      w.pen = 0;
      if (g(P.tMax) > 0) {            // llanta en el aire: la suspensión se estira
        w.contact = false; w.t = Math.min(P.tMax, w.t + 2.5 * h); w.fn = 0;
      } else {
        w.contact = true;
        let lo = P.tMin, hi = P.tMax;
        if (g(lo) < 0) { w.pen = -g(lo); w.t = lo; }
        else { for (let i = 0; i < 7; i++) { const m = 0.5 * (lo + hi); if (g(m) > 0) lo = m; else hi = m; } w.t = 0.5 * (lo + hi); }
        t3.copy(w.anchorW).addScaledVector(up, -w.t);
        terrainNormal(t3.x, t3.z, w.n);
        w.cp.copy(t3).addScaledVector(w.n, -P.R);
        // velocidad del ancla a lo largo de la normal
        t4.copy(w.anchorW).sub(this.pos);
        t5.copy(this.w).cross(t4).add(this.vel);
        w.vA = t5.dot(w.n);
      }
      w.comp = P.rest - w.t;
    }

    /* --- 2) fuerzas de suspensión + llantas --- */
    let tireTorque = 0;
    const arbF = [(wh[0].comp - wh[1].comp) * P.arb, (wh[2].comp - wh[3].comp) * P.arb];
    const wSum = wh.reduce((s, w) => s + w.omega, 0);
    for (let i = 0; i < 4; i++) {
      const w = wh[i]; w.tireT = 0;
      if (!w.contact) continue;
      let fn = P.k * w.comp + (w.vA < 0 ? P.cComp : P.cReb) * -w.vA;
      if (w.t < 0.22) fn += P.k * 6 * (0.22 - w.t);
      fn += P.k * 20 * w.pen;
      fn += (i % 2 === 0 ? arbF[i >> 1] : -arbF[i >> 1]);
      fn = clamp(fn, 0, 160000);
      w.fn = fn;
      // fuerza del resorte, aplicada en el ancla
      t1.copy(w.n).multiplyScalar(fn);
      F.add(t1);
      t2.copy(w.anchorW).sub(this.pos); T.add(t3.copy(t2).cross(t1));

      // --- fuerzas de la llanta (tracción, frenado, lateral) ---
      const fnT = Math.min(fn, 40000);
      const mu = P.mu - 0.4 * w.soft;
      const st = w.d.front ? this.steerV : 0;
      t1.set(Math.sin(st), 0, Math.cos(st)).applyQuaternion(q);          // adelante de la llanta
      t1.addScaledVector(w.n, -t1.dot(w.n)).normalize();
      t2.copy(w.n).cross(t1);                                             // lateral
      t4.copy(w.cp).sub(this.pos);
      t5.copy(this.w).cross(t4).add(this.vel);                            // vel. del punto de contacto
      const vl = t5.dot(t1), vs = t5.dot(t2);
      const sx = 0.6 + 0.6 * clamp(Math.abs(vl) / 6, 0, 1);
      const sy = 0.15 + 1.05 * clamp(Math.hypot(vl, vs) / 4, 0, 1);
      // en lodo: si la llanta patina, CAVA y se hunde más; si no patina, se va recuperando
      w.slip = Math.abs(w.omega * P.R - vl);
      if (w.soft > 0.3 && w.slip > 1.0) w.dig = Math.min(P.digMax, w.dig + (w.slip - 1.0) * 0.02 * h);
      else w.dig = Math.max(0, w.dig - (w.soft < 0.1 ? 0.5 : (inp.throttle < 0.1 ? 0.15 : 0.08)) * h);
      let fx = mu * fnT * Math.tanh((w.omega * P.R - vl) / sx);
      let fy = -mu * fnT * Math.tanh(vs / sy);
      const lim = mu * fnT, mag = Math.hypot(fx, fy);
      if (mag > lim) { fx *= lim / mag; fy *= lim / mag; }
      fx -= Math.tanh(vl / 0.5) * w.sink * P.bow;     // la llanta empuja la tierra frente a ella
      t3.copy(t1).multiplyScalar(fx).addScaledVector(t2, fy);
      F.add(t3);
      T.add(t4.cross(t3));
      w.tireT = -(fx + Math.tanh(vl / 0.5) * w.sink * P.bow) * P.R;
      tireTorque += w.tireT;
    }

    /* --- 3) carrocería contra el suelo --- */
    for (const bp of BODY_PTS) {
      t1.copy(bp).sub(P.com).applyQuaternion(q); t2.copy(this.pos).add(t1);
      const pen = terrainHeight(t2.x, t2.z) - t2.y;
      if (pen > 0) {
        terrainNormal(t2.x, t2.z, t3);
        t4.copy(this.w).cross(t1).add(this.vel);
        const vn = t4.dot(t3);
        const fnB = Math.max(0, 150000 * pen - 25000 * Math.min(vn, 0));
        t5.copy(t3).multiplyScalar(fnB);
        t4.addScaledVector(t3, -vn);
        t5.addScaledVector(t4, -Math.min(25000, 0.8 * fnB / (t4.length() + 0.1)));
        F.add(t5); T.add(t1.cross(t5));
      }
    }

    /* --- 3b) choques contra los troncos de los árboles --- */
    if (this.nearTrees.length) {
      for (const bp of TREE_PTS) {
        t1.copy(bp).sub(P.com).applyQuaternion(q); t2.copy(this.pos).add(t1);
        for (const tr of this.nearTrees) {
          const dx = t2.x - tr.x, dz = t2.z - tr.z, rr = tr.r + 0.1, d2 = dx * dx + dz * dz;
          if (d2 < rr * rr) {
            const d = Math.sqrt(d2) || 0.001, pen = rr - d;
            t3.set(dx / d, 0, dz / d);
            t4.copy(this.w).cross(t1).add(this.vel);
            const vn = t4.dot(t3);
            const f = Math.max(0, 1500000 * pen - 150000 * Math.min(vn, 0));
            t5.copy(t3).multiplyScalar(f); F.add(t5); T.add(t6.copy(t1).cross(t5));
          }
        }
      }
    }

    /* --- 4) motor, clutch y caja (solución implícita: estable con cualquier relación) --- */
    const rpm = this.we * RPM;
    let Te;
    if (this.engineOn) {
      let thr = inp.throttle;
      const idleThr = clamp(0.08 + (P.idleRpm + 30 - rpm) * 0.004, 0, 0.6);
      thr = Math.max(thr, idleThr);
      let curve = Math.max(0.35, 0.55 + 0.45 * (1 - Math.pow((rpm - 1500) / 900, 2)));
      if (rpm > P.maxRpm) curve *= Math.max(0, 1 - (rpm - P.maxRpm) / 100);
      Te = thr * P.Tmax * curve - (70 + 0.06 * rpm);
      if (this.starter > 0) { this.starter -= h; if (rpm < 550) Te += 700; }
    } else Te = -(110 + 0.08 * rpm);

    const r = this.gear > 0 ? P.ratios[this.gear] * P.final : (this.gear < 0 ? -P.rev * P.final : 0);
    const c = this.clutchEff;
    const cap = this.gear === 0 ? 0 : P.clutchCap * clamp((0.78 - c) / 0.5, 0, 1);
    const a = h / P.Ie, b = h / (4 * P.Iw), K = P.clutchK;
    const wAvg = wSum / 4;
    let Tc = K * (this.we + a * Te - r * wAvg - r * b * tireTorque) / (1 + K * a + K * r * r * b);
    Tc = clamp(Tc, -cap, cap);
    this.we = Math.max(0, this.we + a * (Te - Tc));
    if (this.engineOn && this.starter <= 0 && this.we * RPM < 330) {
      this.engineOn = false; this.msg = '¡Se apagó el motor!';
    }

    /* --- 5) velocidad de cada llanta + frenos --- */
    const tb = P.brakeT * this.brakeV * h / P.Iw;
    for (const w of wh) {
      const roll = w.contact ? (0.02 + 0.2 * w.sink) * Math.min(w.fn, 40000) * P.R * Math.tanh(w.omega * 0.6) : 4 * w.omega;
      w.omega += h / P.Iw * (r * Tc / 4 + w.tireT - roll);
      if (tb > 0) { if (Math.abs(w.omega) <= tb) w.omega = 0; else w.omega -= Math.sign(w.omega) * tb; }
    }

    /* --- 6) integrar el cuerpo rígido --- */
    const qi = tq.copy(q).invert();
    const wl = t1.copy(this.w).applyQuaternion(qi);
    const tl = t2.copy(T).applyQuaternion(qi);
    const Iw = t3.set(P.Ix * wl.x, P.Iy * wl.y, P.Iz * wl.z);
    const gy = t4.copy(wl).cross(Iw);
    t5.set((tl.x - gy.x) / P.Ix, (tl.y - gy.y) / P.Iy, (tl.z - gy.z) / P.Iz).applyQuaternion(q);
    this.w.addScaledVector(t5, h).multiplyScalar(1 - 0.25 * h);
    this.vel.addScaledVector(F, h / P.mass);
    this.pos.addScaledVector(this.vel, h);
    tq2.set(this.w.x, this.w.y, this.w.z, 0).multiply(q);
    q.set(q.x + 0.5 * h * tq2.x, q.y + 0.5 * h * tq2.y, q.z + 0.5 * h * tq2.z, q.w + 0.5 * h * tq2.w).normalize();
  }

  update(dt, inp) {
    dt = Math.min(dt, 0.033);
    t1.set(0, 0, 1).applyQuaternion(this.q);
    this.fwdSpeed = this.vel.dot(t1);
    this.speed = this.vel.length();
    this.rpm = this.we * RPM;
    this.control(dt, inp);
    this.nearTrees = treesNear(this.pos.x, this.pos.z, 9);
    const H = 1 / 240;
    this.acc = (this.acc || 0) + dt;
    let n = 0;
    while (this.acc >= H && n < 8) { this.step(H, inp); this.acc -= H; n++; }
    if (n === 8) this.acc = 0;
    for (const w of this.wheels) w.spin += w.omega * dt;
    this.mud = Math.max(...this.wheels.map((w) => w.soft));
    if (!isFinite(this.pos.x + this.pos.y + this.pos.z) || this.pos.y < -80) this.reset(2048, 2048, 0);
  }
}
