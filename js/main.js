import { loadWorldData } from './terrain.js';
import { createWorld } from './world.js';
import { createForest } from './forest.js';
import { createWater } from './water.js';
import { loadTruck } from './truck.js';
import { CameraRig } from './camera.js';
import { FpsCounter } from './hud.js';
import { Vehicle } from './vehicle.js';
import { Controls } from './controls.js';

const $ = (id) => document.getElementById(id);

/* ---------- MENÚ: la imagen cubre la pantalla y el botón PLAY queda sobre la palabra ---------- */
const IMG_W = 2400, IMG_H = 1080;
function layoutMenu() {
  const s = Math.max(innerWidth / IMG_W, innerHeight / IMG_H);
  const st = $('stage');
  st.style.width = IMG_W * s + 'px';
  st.style.height = IMG_H * s + 'px';
}
addEventListener('resize', layoutMenu);
layoutMenu();

/* ---------- INICIO DEL JUEGO ---------- */
let started = false;
$('play').addEventListener('click', async () => {
  if (started) return;
  started = true;
  try { await document.documentElement.requestFullscreen?.(); await screen.orientation?.lock?.('landscape'); } catch (e) {}
  $('loading').classList.remove('hidden');
  await startGame();
});

async function startGame() {
  const onProgress = (p) => {
    $('pct').textContent = Math.round(p * 100);
    $('bar').firstElementChild.style.width = p * 100 + '%';
  };

  await loadWorldData('assets/world/world.bin', (p) => onProgress(p * 0.3));          // mapa de 4096 m
  const spawn = await (await fetch('assets/world/spawn.json')).json();
  const world = await createWorld($('game'), (p) => onProgress(0.3 + p * 0.25));       // cielo + terreno
  const forest = await createForest(world.scene); onProgress(0.65);                    // pinos
  const water = await createWater(world.scene); onProgress(0.7);                       // río
  const truck = await loadTruck(world.scene, (p) => onProgress(0.7 + p * 0.3));
  const rig = new CameraRig(world.camera, world.canvas);
  const fps = new FpsCounter($('fps'));
  const vehicle = new Vehicle();
  vehicle.reset(spawn.x, spawn.z, spawn.heading);
  const controls = new Controls(vehicle);
  vehicle.toggleEngine();          // el motor arranca encendido
  truck.sync(vehicle);

  $('menu').classList.add('hidden');
  $('loading').classList.add('hidden');
  $('fps').classList.remove('hidden');

  let last = performance.now();
  function frame(now) {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    controls.update(dt);
    vehicle.update(dt, controls.state);
    truck.sync(vehicle);
    controls.updateHud();
    rig.update(dt, vehicle.pos, vehicle.heading());
    forest.update(vehicle.pos);
    water.update(dt);
    world.update(truck.root.position);
    world.render();
    fps.tick(now);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
