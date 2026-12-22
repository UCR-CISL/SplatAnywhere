/*
 * NOTICE: The 3D models and the Google Street View pictures shown on this page (SplatAnywhere, ICLR 2027) are
 * provided for viewing on this page only. Downloading, saving, copying, extracting, decrypting,
 * reverse-engineering or redistributing them, or any part of them, in any form or by any means, is prohibited.
 * The models are derived from Google Street View imagery and remain subject to its terms of use.
 */
/* SplatAnywhere 3D viewer: one scene, one camera. ?load=<scene> picks the scene. */
import * as THREE from 'three';
import { SparkRenderer, SplatMesh } from '@sparkjsdev/spark';
import { openSealed, sealModifier } from './sealed.js';

const Q = new URLSearchParams(location.search);
const PR = Math.min(window.devicePixelRatio || 1, 1.5);     // splat cost grows with pixels; 1.5 keeps laptops smooth
const TOUCH = matchMedia('(pointer: coarse)').matches;
const $ = (id) => document.getElementById(id);
if (window.parent === window) document.body.classList.add('solo');
const overlay = $('overlay'), card = $('card'), track = $('track'), fill = $('fill'), msg = $('msg'), hint = $('hint');

// ---- loading card ----
function progress(text, frac) {            // frac 0..1, or null while the length of a step is unknown
  msg.textContent = text;
  track.classList.toggle('busy', frac == null);
  if (frac != null) fill.style.width = `${Math.round(100 * Math.min(1, frac))}%`;
}
function showError(e) {
  console.error(e);
  const m = String((e && e.message) || e);
  let text = 'This scene could not be loaded. Please reload the page and try again.';
  if (/open only on/.test(m)) text = 'The 3D models open only on the SplatAnywhere project page.';
  else if (/https/.test(m)) text = 'The 3D view needs a secure (https) page.';
  else if (/webgl/i.test(m)) text = 'This browser or device cannot run the 3D view (it needs WebGL 2).';
  else if (/no such scene|HTTP 404/.test(m)) text = 'This scene is not available.';
  $('c-title').textContent = 'Cannot show the 3D scene';
  card.classList.add('error');
  hint.classList.remove('show');
  msg.textContent = text;
  overlay.classList.remove('done');
}

// ---- camera: R = camera-to-world rotation (OpenCV axes: x right, y down, z forward), row-major ----
const cam = { R: [1, 0, 0, 0, 1, 0, 0, 0, 1], pos: [0, 0, -5] };
let home = null;
const camAxis = (i) => [cam.R[i], cam.R[3 + i], cam.R[6 + i]];
const worldUp = () => [-cam.R[1], -cam.R[4], -cam.R[7]];
function mat3mul(A, B) { const C = new Array(9); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) C[3 * r + c] = A[3 * r] * B[c] + A[3 * r + 1] * B[3 + c] + A[3 * r + 2] * B[6 + c]; return C; }
function axisAngle(a, ang) { const [x, y, z] = a, c = Math.cos(ang), s = Math.sin(ang), t = 1 - c; return [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c]; }
const move = (axis, s) => { const a = camAxis(axis); cam.pos = [cam.pos[0] + a[0] * s, cam.pos[1] + a[1] * s, cam.pos[2] + a[2] * s]; };
const look = (dx, dy, k) => { cam.R = mat3mul(mat3mul(axisAngle(worldUp(), -dx * k), axisAngle(camAxis(0), -dy * k)), cam.R); };
function resetView() { if (home) { cam.R = home.R.slice(); cam.pos = home.pos.slice(); } }

// ---- renderer ----
const container = $('app');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: false });
} catch (e) {
  showError(new Error('WebGL 2 is not available'));
  throw e;
}
renderer.setPixelRatio(PR);
renderer.setSize(container.clientWidth, container.clientHeight);
container.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.add(new SparkRenderer({ renderer }));          // before the loop starts (Spark stalls if added later)
const camera = new THREE.PerspectiveCamera(58.7, 1, 0.1, 3000);
function onResize() {
  const w = container.clientWidth, h = container.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', onResize);
new ResizeObserver(onResize).observe(container);
onResize();

// ---- controls ----
const keys = {};
let dragging = false, lastX = 0, lastY = 0;
container.addEventListener('mousedown', (e) => { dragging = true; lastX = e.clientX; lastY = e.clientY; container.classList.add('dragging'); });
window.addEventListener('mouseup', () => { dragging = false; container.classList.remove('dragging'); });
window.addEventListener('mousemove', (e) => {
  if (!dragging) return;
  look(e.clientX - lastX, e.clientY - lastY, 0.0025);
  lastX = e.clientX; lastY = e.clientY;
});
container.addEventListener('wheel', (e) => {          // a mouse notch moves about 1 m; trackpads move smoothly
  e.preventDefault();
  const px = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1);
  move(2, Math.max(-1.5, Math.min(1.5, -px * 0.01)));
}, { passive: false });
window.addEventListener('keydown', (e) => { keys[e.key.toLowerCase()] = true; if (e.key.startsWith('Arrow')) e.preventDefault(); });
window.addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });
window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
function stepKeys(dt) {
  const sp = (keys['shift'] ? 8 : 2.5) * dt;
  if (keys['w'] || keys['arrowup']) move(2, sp);
  if (keys['s'] || keys['arrowdown']) move(2, -sp);
  if (keys['a'] || keys['arrowleft']) move(0, -sp);
  if (keys['d'] || keys['arrowright']) move(0, sp);
  if (keys['q']) move(1, sp);                          // +y is down (OpenCV): Q goes down, E up
  if (keys['e']) move(1, -sp);
}
let lastTouches = [];
const snap = (tl) => [...tl].map((t) => ({ x: t.clientX, y: t.clientY }));
container.addEventListener('touchstart', (e) => { e.preventDefault(); lastTouches = snap(e.touches); }, { passive: false });
container.addEventListener('touchmove', (e) => {
  e.preventDefault();
  const cur = snap(e.touches);
  if (cur.length === 1 && lastTouches.length === 1) {
    look(cur[0].x - lastTouches[0].x, cur[0].y - lastTouches[0].y, 0.0035);
  } else if (cur.length >= 2 && lastTouches.length >= 2) {
    const d0 = Math.hypot(lastTouches[0].x - lastTouches[1].x, lastTouches[0].y - lastTouches[1].y);
    const d1 = Math.hypot(cur[0].x - cur[1].x, cur[0].y - cur[1].y);
    const cx = (cur[0].x + cur[1].x - lastTouches[0].x - lastTouches[1].x) / 2;
    const cy = (cur[0].y + cur[1].y - lastTouches[0].y - lastTouches[1].y) / 2;
    move(2, (d1 - d0) * 0.02);
    move(0, -cx * 0.012);
    move(1, -cy * 0.012);
  }
  lastTouches = cur;
}, { passive: false });
container.addEventListener('touchend', (e) => { e.preventDefault(); lastTouches = snap(e.touches); }, { passive: false });

$('reset').addEventListener('click', resetView);
const fullBtn = $('full');
if (!document.fullscreenEnabled) fullBtn.style.display = 'none';
fullBtn.addEventListener('click', () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen().catch(() => {});
});
// the controls stay in view, from the start of the download on (the wheel also moves forward / back, like W and S)
const CONTROLS = TOUCH
  ? [[['Drag'], 'look'], [['Pinch'], 'move'], [['Two fingers'], 'slide']]
  : [[['Drag'], 'look around'], [['W', 'A', 'S', 'D'], 'move'], [['Shift'], 'faster'], [['Q', 'E'], 'down / up']];
hint.innerHTML = CONTROLS.map(([keys, does]) => `<span>${keys.map((k) => `<kbd>${k}</kbd>`).join('')}${does}</span>`).join('');

// ---- render loop ----
function syncCamera() {
  const f = camAxis(2);
  camera.up.set(-cam.R[1], -cam.R[4], -cam.R[7]);
  camera.position.set(cam.pos[0], cam.pos[1], cam.pos[2]);
  camera.lookAt(cam.pos[0] + f[0], cam.pos[1] + f[1], cam.pos[2] + f[2]);
}
let lastT = performance.now();
renderer.setAnimationLoop((now) => {
  const dt = Math.min((now - lastT) / 1000, 0.05);
  lastT = now;
  stepKeys(dt);
  syncCamera();
  renderer.render(scene, camera);
});

// ---- load the scene ----
async function load() {
  const id = Q.get('load');
  const man = await (await fetch('./models.json')).json();
  const sc = id ? man.scenes.find((s) => s.id === id) : man.scenes[0];
  if (!sc) throw new Error(`no such scene: ${id}`);
  const m = sc.models[0];
  document.title = `${sc.name} · SplatAnywhere 3D viewer`;
  $('t-name').textContent = sc.name;
  $('t-sub').textContent = m.label;
  $('c-title').textContent = `Loading ${sc.name}`;
  if (m.camera) {
    home = { R: m.camera.R.slice(), pos: m.camera.pos.slice() };
    if (m.camera.fy && m.camera.height) {
      camera.fov = 2 * Math.atan(m.camera.height / (2 * m.camera.fy)) * 180 / Math.PI;
      camera.updateProjectionMatrix();
    }
    resetView();
  }
  hint.classList.add('show');
  progress('Connecting…', 0);
  const { bytes, seed } = await openSealed(man.data_base + m.file, m.bytes, (got, n) =>
    progress(`Downloading ${(got / 1e6).toFixed(1)} of ${(n / 1e6).toFixed(1)} MB`, got / n));
  progress('Preparing the scene…', null);
  const mesh = new SplatMesh({ fileBytes: bytes, fileType: m.format, enableLod: false, objectModifier: sealModifier(seed) });
  mesh.quaternion.identity();                          // the splat frame matches the camera convention un-flipped
  scene.add(mesh);
  await mesh.initialized;
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  container.classList.add('ready');
  overlay.classList.add('done');
  $('title').classList.add('show');
  $('tools').classList.add('show');
}
load().catch(showError);
