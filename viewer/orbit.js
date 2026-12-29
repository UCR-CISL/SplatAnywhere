/*
 * NOTICE: The 3D models and the Google Street View pictures shown on this page (SplatAnywhere, ICLR 2027) are
 * provided for viewing on this page only. Downloading, saving, copying, extracting, decrypting,
 * reverse-engineering or redistributing them, or any part of them, in any form or by any means, is prohibited.
 * The models are derived from Google Street View imagery and remain subject to its terms of use.
 */
/* Turntable: the scene turns about a fixed point and comes closer or goes back; the horizon stays level. Angles in radians,
   distance in metres. The caller draws: step(dt) once per frame while it returns true, and again after onChange().
   touch-action of the element: pan-y inside a page (a finger that sets out sideways turns the scene, up or down scrolls the
   page), none where there is no page around it. */
const DRAG = 1.15;                                   // for a drag as long as the view is high: facades keep up with the hand
const LAG = { az: 0.05, el: 0.05, dist: 0.1 };       // s by which the scene runs after its goal
const GLIDE = 0.6, FLICK = 1.2;                      // let go, it runs out within 0.6 s and 1.2 rad
const RESET = 0.7, GREET = 2.6, SWING = 0.24;        // s, s; the greeting swings 0.18 rad to either side
const SPEED = { az: 1, el: 0.4, dist: 1 };           // per second a key is held down (dist: logarithm of a factor)
const WAYS = { ArrowLeft: ['az', 1], ArrowRight: ['az', -1], ArrowUp: ['el', 1], ArrowDown: ['el', -1],
  '+': ['dist', -1], '=': ['dist', -1], '-': ['dist', 1], _: ['dist', 1] };
const between = (lo, v, hi) => Math.min(hi, Math.max(lo, v));

export function createOrbit(el, { home, limits, onChange = () => {} }) {
  const now = { ...home }, goal = { ...home };       // what is seen, and what it runs after
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const on = (type, f) => el.addEventListener(type, f, { passive: false });
  const alone = () => getComputedStyle(el).touchAction === 'none';         // no page around that could want to scroll
  let film = null, touched = false;                  // film: the goal moves by itself, path(u), u from 0 to 1 in T seconds

  function put(k, v) {
    goal[k] = limits[k] ? between(limits[k][0], v, limits[k][1]) : v;
    if (limits.top) goal.el = Math.min(goal.el, limits.top(goal.dist));    // depends on the distance
  }
  function add(k, d) {                               // d: radians; for the distance the logarithm of a factor
    put(k, k === 'dist' ? goal.dist * Math.exp(d) : goal[k] + d);
    onChange();
  }
  function turn(dx, dy) {                            // the picture goes with the hand: most of it lies beyond the pivot
    add('az', dx * DRAG / el.clientHeight);
    add('el', -dy * DRAG / el.clientHeight);
  }
  function take() {                                  // a hand on the scene stops it
    film = null;
    touched = true;
    goal.az = now.az;
    goal.el = now.el;
  }
  const play = (T, path) => { film = { t: 0, T, path }; onChange(); };
  function set(v) {                                  // at once
    film = null;
    Object.assign(goal, Object.assign(now, v));
    onChange();
  }
  function reset() {                                 // back to the start view, the short way round
    take();
    now.az = goal.az -= 2 * Math.PI * Math.round((now.az - home.az) / (2 * Math.PI));
    const from = { ...now };
    if (calm.matches) set(home);
    else play(RESET, (u) => { for (const k in from) goal[k] = from[k] + (home[k] - from[k]) * u * u * (3 - 2 * u); });
  }

  // ---- mouse, pen and fingers ----
  const down = new Map();
  let ours = null;                                   // null: too early to tell; false: this finger scrolls the page
  const spread = () => { const [a, b] = down.values(); return Math.hypot(a.x - b.x, a.y - b.y) || 1; };
  on('pointerdown', (e) => {
    if (e.button) return;
    if (e.isPrimary) down.clear();                   // a finger whose end was not reported
    take();
    spot = null;
    ours = e.pointerType === 'mouse' || down.size > 0 || alone() || null;
    down.set(e.pointerId, { x: e.clientX, y: e.clientY });
    el.classList.add('dragging');
    el.setPointerCapture(e.pointerId);
  });
  on('pointermove', (e) => {
    if (spot && Math.hypot(e.screenX - spot.screenX, e.screenY - spot.screenY) > 10) spot = null;
    const p = down.get(e.pointerId);
    if (!p) return;
    if (e.pointerType === 'mouse' && !(e.buttons & 1)) return up(e);       // let go outside the window
    const dx = e.clientX - p.x, dy = e.clientY - p.y, before = down.size === 2 && spread();
    if (ours === null && Math.hypot(dx, dy) >= 8) ours = Math.abs(dx) >= Math.abs(dy);       // once, for the whole drag
    if (!ours) return;
    p.x = e.clientX;
    p.y = e.clientY;
    if (down.size === 1) turn(dx, dy);
    else if (before) add('dist', Math.log(before / spread()));
  });
  function up(e) {
    if (!down.delete(e.pointerId) || down.size) return;
    el.classList.remove('dragging');
    if (!ours || e.type === 'pointercancel' || calm.matches) return;
    const from = { ...goal }, run = (k) => (goal[k] - now[k]) / LAG[k] * GLIDE / 2;
    const way = { az: FLICK * Math.tanh(run('az') / FLICK), el: run('el') };
    if (Math.hypot(way.az, way.el) < 0.01) return;
    play(GLIDE, (u) => { for (const k in way) put(k, from[k] + way[k] * u * (2 - u)); });
  }
  on('pointerup', up);
  on('pointercancel', up);
  on('touchmove', (e) => { if (ours && e.cancelable) e.preventDefault(); });     // Firefox and iOS would scroll the page too
  on('contextmenu', (e) => e.preventDefault());      // a long press too

  // ---- wheel and trackpad. The start of a gesture decides whose it is: the page's when the zoom is at its end, and while the
  // page slides the viewer under a resting pointer (spot: where it rests, null once it has moved on the viewer) ----
  let last = -1e9, push = 0, top = 0, low = 0, sx = 0, sy = 0, whose = '', ended = 0;
  let spot = document.documentElement.matches(':hover') ? null : {};       // null: just opened with the mouse
  on('pointerenter', (e) => { spot = e; });
  on('pointerleave', (e) => { spot = e; });          // Firefox sends the wheel before it tells that the pointer is back
  on('wheel', (e) => {
    const px = [1, 33, 400][e.deltaMode], x = e.deltaX * px, y = e.deltaY * px, t = performance.now();
    const big = Math.max(Math.abs(x), Math.abs(y));
    push += 0.3 * (big - push);                      // strength, smoothed: single events may be tiny
    if (t - last > 400 || (low < top / 4 && push > 2 * low + 2)) {         // a pause, or a new push while the last runs out
      whose = '';
      sx = sy = top = 0;
      push = big;
      ended = t;
    }
    last = t;
    low = push > top ? push : Math.min(low, push);
    top = Math.max(top, push);
    sx += x;
    sy += y;
    if (!whose && (spot || Math.hypot(sx, sy) > 3)) {
      const aside = Math.abs(sx) > Math.abs(sy), end = goal.dist === limits.dist[sy > 0 ? 1 : 0];
      whose = !alone() && !down.size && (spot || (end && !aside)) ? 'page' : aside ? 'turn' : 'zoom';
    }
    if (whose !== 'zoom' || down.size || goal.dist !== limits.dist[y > 0 ? 1 : 0]) ended = t;
    else if (t - ended > 800 && push > 0.7 * top && !alone()) whose = 'page';                // keeps turning at the end of the zoom: on down the page
    if ((whose === 'page' && !e.ctrlKey) || !e.cancelable) {               // ctrl: a pinch on the trackpad, never the page's
      whose = 'page';
      spot = e;
      return;
    }
    e.preventDefault();
    if (!touched || film) take();
    if (e.ctrlKey) add('dist', between(-0.15, y / 100, 0.15));
    else if (whose === 'turn') turn(-x, 0);
    else if (whose) add('dist', y * 0.0015);
  });
  let size = 1;                                      // Safari's own events for a pinch (on phones they come besides the fingers)
  on('gesturestart', (e) => { e.preventDefault(); size = 1; });
  on('gesturechange', (e) => {
    e.preventDefault();
    if (!down.size) add('dist', Math.log(size / e.scale));
    size = e.scale;
  });

  // ---- keys and the greeting, while at least half of the viewer is in sight ----
  const held = new Map();
  let seen = false, due = false;
  function greet() {                                 // a small swing shows that the scene turns
    due = !seen;
    if (due || touched || calm.matches) return;
    const from = goal.az;
    play(GREET, (u) => { goal.az = from + SWING * Math.sin(2 * Math.PI * u) * Math.sin(Math.PI * u); });
  }
  new IntersectionObserver((es) => {
    seen = es[es.length - 1].intersectionRatio >= 0.5;
    if (seen && due) greet();
  }, { threshold: 0.5 }).observe(el);
  window.addEventListener('keydown', (e) => {
    const way = WAYS[e.key];
    if (e.ctrlKey || e.metaKey || e.altKey) return held.clear();           // macOS does not tell when a key under Cmd goes up
    if (!way || !seen) return;
    e.preventDefault();
    if (e.repeat) return;
    if (!held.size) take();
    held.set(e.code, way);
    add(way[0], way[1] * SPEED[way[0]] * 0.1);       // a short tap counts too
  });
  window.addEventListener('keyup', (e) => held.delete(e.code));
  window.addEventListener('blur', () => held.clear());

  function step(dt) {                                // seconds; true while there is more to come
    if (film) {
      const u = Math.min(1, (film.t += dt) / film.T);
      film.path(u);
      if (u === 1) film = null;
    }
    held.forEach(([k, way]) => add(k, way * SPEED[k] * dt));
    let more = !!film || held.size > 0;
    for (const k in now) {
      const left = goal[k] - now[k];
      if (Math.abs(left) < 3e-4 * (k === 'dist' ? goal.dist : 1)) now[k] = goal[k];          // a quarter of a pixel
      else { now[k] += left * (1 - Math.exp(-dt / LAG[k])); more = true; }
    }
    return more;
  }
  return { step, get: () => ({ ...now }), set, reset, greet };
}
