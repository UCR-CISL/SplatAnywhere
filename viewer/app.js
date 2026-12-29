/*
 * NOTICE: The 3D models and the Google Street View pictures shown on this page (SplatAnywhere, ICLR 2027) are
 * provided for viewing on this page only. Downloading, saving, copying, extracting, decrypting,
 * reverse-engineering or redistributing them, or any part of them, in any form or by any means, is prohibited.
 * The models are derived from Google Street View imagery and remain subject to its terms of use.
 */
/* SplatAnywhere 3D viewer: one scene on a turntable. ?load=<scene> picks the scene. */
import * as THREE from 'three';
import { SparkRenderer } from '@sparkjsdev/spark';
import { openSealed, sealedMesh } from './sealed.js?v=5fdb6dc9';
import { createOrbit } from './orbit.js?v=5fdb6dc9';

const Q = new URLSearchParams(location.search);
const TOUCH = matchMedia('(pointer: coarse)').matches;
const $ = (id) => document.getElementById(id);
if (window.parent === window) document.body.classList.add('solo');
const overlay = $('overlay'), card = $('card'), track = $('track'), fill = $('fill'), msg = $('msg'), hint = $('hint');

// ---- loading card ----
const failed = () => card.classList.contains('error');
function progress(text, frac) {            // frac 0..1, or null while the length of a step is unknown
  if (failed()) return;
  msg.textContent = text;
  track.classList.toggle('busy', frac == null);
  if (frac != null) fill.style.width = `${Math.round(100 * Math.min(1, frac))}%`;
}
const ERRORS = [                           // what went wrong, what the visitor reads, whether trying again can help
  [/open only on/, 'The 3D models open only on the SplatAnywhere project page.', false],
  [/https/, 'The 3D view needs a secure (https) page.', false],
  [/deflate-raw|DecompressionStream/, 'This browser is too old for the 3D view. Please update it.', false],
  [/webgl/i, 'This browser or device cannot run the 3D view (it needs WebGL 2).', false],
  [/no such scene|HTTP 404/, 'This scene is not available.', false],
  [/context lost/, 'The browser stopped the 3D view, most likely to free memory.', true],
  [/no graphics card/, 'The 3D view needs a graphics card, and this browser is drawing without one.', false],
  [/too slow/, 'This device is too slow for the 3D view.', true],
  [/not drawn/, 'This device could not draw the scene, most likely for lack of memory.', true],
  [/^/, 'This scene could not be loaded.', true],
];
function showError(e) {
  console.error(e);
  if (failed()) return;                    // the first one says what happened
  const m = String((e && e.message) || e), [, text, again] = ERRORS.find(([what]) => what.test(m));
  window.sorry(text, again);               // in app.html
}

// ---- renderer: Spark set to the 3DGS rasterizer (pixel filter of variance 0.3 px^2 with the opacity left alone, cut at
// 3 sigma, sorted by depth, sizes and colors unrounded) ----
const container = $('app');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
} catch (e) {
  showError(new Error('WebGL 2 is not available'));
  throw e;
}
container.appendChild(renderer.domElement);
// no harm while a scene is still loading, if the graphics card comes back in time
renderer.domElement.addEventListener('webglcontextlost', () => { if (orbit) showError(new Error('context lost')); });
// drawing in software takes seconds a picture and freezes the page
const gl = renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
if (/swiftshader|llvmpipe|softpipe|basic render/i.test(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)))
  showError(new Error('no graphics card'));
// Spark's precise buffer writes 36 bytes a pixel into three targets; Apple's chips before 2017 take 32 and get the compact one
function precise() {
  gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
  [gl.RGBA32UI, gl.RGBA32UI, gl.RGBA8].forEach((format, i) => {
    const target = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, target);
    gl.renderbufferStorage(gl.RENDERBUFFER, format, 1, 1);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.RENDERBUFFER, target);
  });
  const fits = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindRenderbuffer(gl.RENDERBUFFER, null);
  return fits;
}
const scene = new THREE.Scene();
const spark = new SparkRenderer({ renderer, onDirty: () => draw(), enableLod: false, accumExtSplats: precise(),
  sortRadial: false, preBlurAmount: 0.3, blurAmount: 0, maxStdDev: 3, minAlpha: 1 / 255, maxPixelRadius: 2048, clipXY: 2 });
scene.add(spark);                                    // before the first frame (Spark stalls if added later)

// ---- camera: looks at the pivot (the origin of the model) from azimuth, elevation and distance; the horizon is level. The
// frame sits up to 8 degrees (tangent RISE) above the line of sight, which shows more of the street and less of the road in
// front, until its upper edge is TOP above the horizon, where the training pictures end ----
const RISE = 0.14, TOP = 24 * Math.PI / 180, WIDE = 0.466;     // WIDE: tangent of half the height of a frame of 16:9
const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 3000);
const east = new THREE.Vector3(1, 0, 0), north = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3();
let orbit = null, near = null, lift = 0, start = 0;  // lift: height of the pivot above the road, metres; start: elevation of the start view
let width = 0, height = 0;                           // of the picture, in points
function place({ az, el, dist }) {
  dir.copy(east).multiplyScalar(Math.cos(az)).addScaledVector(north, Math.sin(az)).multiplyScalar(Math.cos(el))
    .addScaledVector(camera.up, Math.sin(el));
  camera.position.copy(dir).multiplyScalar(dist);
  camera.lookAt(0, 0, 0);
  const half = Math.tan(camera.fov * Math.PI / 360), rise = Math.max(0, Math.min(RISE, Math.tan(start + TOP) - Math.max(half, WIDE)));
  camera.setViewOffset(width, height, 0, -rise / (2 * half) * height, width, height);
  // what stands before the first piece of road in the picture (a pole, a tree, a facade) is left out
  const low = Math.atan(half - rise), h = dist * Math.sin(el) + lift;
  near(dir.negate(), 0.92 * h * Math.cos(low) / Math.sin(Math.min(el + low, Math.PI / 2)));
}

// ---- drawing, only when something changed: with all the pixels of the screen when the scene stands still, with as many as
// the device keeps up with while it turns ----
const MOST = 9e6;                                    // pixels of a picture
const ratio = { now: 0, full: 1, rest: 1, move: 1, best: 1, least: 1 };                  // pixels a point; best, least: of move
let speed = null;                                    // { a, b }: a picture takes a + b * pixels milliseconds
let queued = 0, lastT = 0, restT = 0, slow = 0, fast = 0;
function setRatio(r) {
  if (r !== ratio.now) renderer.setPixelRatio(ratio.now = r);
}
function budget() {
  const area = width * height, { a, b } = speed || { a: 0, b: 0 };
  const within = (ms) => Math.sqrt(Math.max(0, ms - a) / Math.max(1e-9, b * area));
  ratio.full = Math.min(window.devicePixelRatio || 1, 3);
  ratio.rest = Math.max(Math.min(1, ratio.full), Math.min(ratio.full, Math.sqrt(MOST / area), within(600)));
  // while it turns: 12 ms, or 40 % more than the smallest picture takes
  ratio.least = Math.min(1, ratio.full, Math.sqrt(1.5e6 / area));
  ratio.move = ratio.best = Math.max(ratio.least, Math.min(ratio.rest, within(Math.max(12, 1.4 * a))));
}
function draw() {
  if (!queued && orbit && !failed()) queued = requestAnimationFrame(frame);
}
function frame(now) {
  queued = 0;
  const ms = now - lastT;
  lastT = now;
  if (orbit.step(Math.min(ms / 1000, 0.05))) {
    slow = ms > 40 && ms < 1500 ? slow + 1 : 0;      // slower than measured: the device got warm, or is busy
    fast = ms < 25 ? fast + 1 : 0;
    if (slow > 8) { ratio.move = Math.max(0.75 * ratio.least, ratio.move * 0.85); slow = 0; }
    if (fast > 30) { ratio.move = Math.min(ratio.best, ratio.move / 0.85); fast = 0; }
    restT = now + 140;
  }
  setRatio(now < restT ? ratio.move : ratio.rest);
  place(orbit.get());
  renderer.render(scene, camera);
  if (now < restT) draw();
}
function onResize() {
  if (!container.clientWidth || !container.clientHeight) return;
  width = container.clientWidth;
  height = container.clientHeight;
  // 50 degrees high; at least 41 wide in a narrow frame (at most 75 high), at most 79 in a wide one, like the poster behind it
  const a = camera.aspect = width / height, half = a > 16 / 9 ? WIDE * 16 / 9 / a : Math.min(0.767, Math.max(WIDE, 0.37 / a));
  camera.fov = 2 * Math.atan(half) * 180 / Math.PI;
  budget();
  renderer.setSize(width, height);
  if (orbit && !failed()) { cancelAnimationFrame(queued); frame(performance.now()); }        // a resized canvas is empty
}
new ResizeObserver(onResize).observe(container);
onResize();
(function watch() {                                  // another screen, or the browser's zoom
  matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`).addEventListener('change', () => { onResize(); watch(); }, { once: true });
})();

// waits until the graphics card is done
const pixel = new Uint8Array(4);
function finish() {
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);         // three.js leaves the buffer of its own readbacks bound
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
}
// times a step of the turntable at two sizes (frame intervals would mislead, as browsers cap them)
function measure() {
  const at = orbit.get(), area = width * height;
  const time = (r) => {
    let best = Infinity;
    setRatio(r);
    for (let i = 0, spent = 0; i < 4 && spent < (i < 2 ? 4000 : 150); i++) {
      place({ ...at, az: at.az + 0.001 * (i & 1) });
      const t = performance.now();
      renderer.render(scene, camera);
      finish();
      best = Math.min(best, performance.now() - t);
      spent += performance.now() - t;
    }
    return best;
  };
  const lo = Math.min(1, ratio.full), hi = Math.min(2, ratio.full), t0 = time(lo), t1 = hi > lo && t0 < 60 ? time(hi) : Infinity;
  const b = t1 < Infinity ? Math.max(0, t1 - t0) / (area * (hi ** 2 - lo ** 2)) : t0 / (area * lo ** 2);
  const a = t1 < Infinity ? Math.max(0, t0 - b * area * lo ** 2) : 0, cost = (s) => s.a + s.b * area * hi ** 2;
  if (!speed || cost({ a, b }) < cost(speed)) speed = { a, b };
  budget();
  return t0;
}
// once more a little later, as the device may have been busy at the opening
function again() {
  if (failed() || ratio.move === ratio.full) return;
  if (document.hidden || queued) { setTimeout(again, 1000); return; }
  measure();
  cancelAnimationFrame(queued);                      // measure() asked for one too
  frame(performance.now());
}

$('reset').addEventListener('click', () => { if (orbit) orbit.reset(); });
const fullBtn = $('full');
if (!document.fullscreenEnabled) fullBtn.style.display = 'none';
fullBtn.addEventListener('click', () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else {
    document.documentElement.requestFullscreen()     // phones turn the picture
      .then(() => TOUCH && Math.min(screen.width, screen.height) < 600 && screen.orientation.lock('landscape')).catch(() => {});
  }
});
document.addEventListener('fullscreenchange', () => {
  const on = !!document.fullscreenElement;
  fullBtn.title = fullBtn.querySelector('span').textContent = on ? 'Exit full screen' : 'Full screen';
  fullBtn.querySelector('path').setAttribute('d',
    on ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5' : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5');
});
// the space bar scrolls the page, as elsewhere on it (Chrome leaves the key to the frame)
window.addEventListener('keydown', (e) => {
  if (e.key !== ' ' || e.target.tagName === 'BUTTON' || window.parent === window || document.fullscreenElement) return;
  try {
    window.parent.scrollBy(0, (e.shiftKey ? -0.88 : 0.88) * window.parent.innerHeight);
    e.preventDefault();
  } catch (_) { /* the page is in a sandbox and out of reach */ }
});
const CONTROLS = TOUCH ? [['Drag', 'turn the scene'], ['Pinch', 'zoom']] : [['Drag', 'turn the scene'], ['Scroll', 'zoom']];
hint.innerHTML = CONTROLS.map(([key, does]) => `<span><kbd>${key}</kbd> ${does}</span>`).join('');

// ---- load the scene ----
async function load() {
  new DecompressionStream('deflate-raw');            // throws in browsers from before 2023
  progress('Connecting…', null);
  const id = Q.get('load');
  const man = await (await fetch('./models.json?v=5fdb6dc9')).json();
  if (failed()) return;
  const sc = id ? man.scenes.find((s) => s.id === id) : man.scenes[0];
  if (!sc) throw new Error(`no such scene: ${id}`);
  document.title = `${sc.name} · SplatAnywhere 3D viewer`;
  $('t-name').textContent = sc.name;
  $('c-title').textContent = `Loading ${sc.name}`;
  hint.classList.add('show');
  const data = await openSealed(man.data_base + sc.file, sc.bytes, (got, n) =>
    progress(`Downloading ${(got / 1e6).toFixed(1)} of ${(n / 1e6).toFixed(1)} MB`, got / n),
  () => progress('Preparing the scene…', null));
  if (failed()) return;

  const v = sc.view, sealed = sealedMesh(data), rad = Math.PI / 180;
  near = sealed.near;
  lift = v.lift;
  camera.up.set(...v.up);
  east.set(...v.x);
  north.crossVectors(camera.up, east);
  scene.add(sealed.mesh);
  // a plain grey ground behind the few holes in the road; fades out from 20 to 40 m
  const disc = new THREE.RingGeometry(0, 40, 48, 4), at = disc.attributes.position, shade = new Float32Array(at.count * 3);
  for (let i = 0; i < at.count; i++) shade.fill(Math.min(1, 2 - Math.hypot(at.getX(i), at.getY(i)) / 20), 3 * i, 3 * i + 3);
  disc.setAttribute('color', new THREE.BufferAttribute(shade, 3));
  const ground = new THREE.Mesh(disc,
    new THREE.MeshBasicMaterial({ color: 0x7a7a78, vertexColors: true, depthTest: false, depthWrite: false }));
  ground.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), camera.up);
  ground.position.copy(camera.up).multiplyScalar(-lift - 0.2);
  scene.add(ground);
  await sealed.mesh.initialized;
  if (gl.isContextLost()) throw new Error('context lost');
  const [az, el, dist] = camera.aspect > 1.2 ? v.wide : v.tall;
  start = el * rad;
  // the highest view from afar; from close by at most 20 degrees
  const [close, far] = v.dist, high = v.el[1], top = (d) => (high + Math.min(0, 20 - high) * (far - d) / (far - close)) * rad;
  orbit = createOrbit(container, { home: { az: az * rad, el: el * rad, dist },
    limits: { el: v.el.map((e) => e * rad), dist: v.dist, top }, onChange: draw });
  do {                                               // until Spark has sorted the Gaussians
    if (failed()) return;
    place(orbit.get());
    renderer.render(scene, camera);
    finish();                                        // a slow graphics card would pile them up
    await new Promise((r) => setTimeout(r, 15));
  } while (spark.sorting || spark.sortDirty || spark.display !== spark.current || !spark.activeSplats);
  if (measure() > 1000) throw new Error('too slow'); // every turn would freeze the page
  for (let e; (e = gl.getError());)                  // or the picture would be black
    if (e === gl.OUT_OF_MEMORY || e === gl.INVALID_FRAMEBUFFER_OPERATION) throw new Error('not drawn');
  draw();
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  if (failed()) return;
  container.classList.add('ready');
  overlay.classList.add('done');
  $('title').classList.add('show');
  $('tools').classList.add('show');
  setTimeout(orbit.greet, 600);                      // after the fade
  setTimeout(again, 5000);
}
load().catch(showError);
