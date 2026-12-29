/*
 * NOTICE: The 3D models and the Google Street View pictures shown on this page (SplatAnywhere, ICLR 2027) are
 * provided for viewing on this page only. Downloading, saving, copying, extracting, decrypting,
 * reverse-engineering or redistributing them, or any part of them, in any form or by any means, is prohibited.
 * The models are derived from Google Street View imagery and remain subject to its terms of use.
 */
// SplatAnywhere project page

(function () {
  'use strict';

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const media = window.splatMedia;                           // media.js
  delete window.splatMedia;

  // upright phones get their own cuts of the videos (*_p.mp4); a frame that has no size yet is not one
  const phone = matchMedia('(min-width: 1px) and (max-width: 700px) and (orientation: portrait)').matches;
  // nothing moves or downloads by itself with reduced motion or data saver on
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const calm = still || !!(navigator.connection && navigator.connection.saveData);

  const press = (buttons, on) => {
    buttons.forEach((b) => {
      b.classList.toggle('is-on', b === on);
      b.setAttribute('aria-pressed', String(b === on));
    });
    const row = on.parentNode, r = row.getBoundingClientRect(), q = on.getBoundingClientRect();
    if (row.scrollWidth > row.clientWidth) {                 // slides sideways on phones: bring it to the middle
      row.scrollBy({ left: q.left + q.width / 2 - r.left - r.width / 2, behavior: still ? 'auto' : 'smooth' });
    }
  };

  const whenNear = (el, margin, enter, leave) =>
    new IntersectionObserver((es) => (es[es.length - 1].isIntersecting ? enter : leave)(), { rootMargin: margin }).observe(el);

  function newVideo(box) {
    const v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.setAttribute('muted', '');
    v.setAttribute('playsinline', '');
    v.tabIndex = -1;
    box.prepend(v);
    return v;
  }

  // ---------- Street View pictures ----------
  const paint = (c, name) => media.picture(c, name).catch((e) => console.error(e));
  const firstTime = (el, run) => new IntersectionObserver((es, io) => {
    if (es.some((e) => e.isIntersecting)) { io.disconnect(); run(); }
  }, { rootMargin: '1200px' }).observe(el);
  $$('canvas[data-pic]').forEach((c) => firstTime(c.closest('.years') || c, () => {
    paint(c, c.dataset.pic);
    let wait = 0, seen = 0;
    new ResizeObserver(() => {
      if (seen++) { clearTimeout(wait); wait = setTimeout(() => paint(c, c.dataset.pic), 250); }
    }).observe(c.parentNode);
  }));

  // figures of the paper: a click enlarges them
  (function () {
    const box = document.createElement('dialog'), full = document.createElement('canvas'), close = document.createElement('button');
    box.className = 'enlarged';
    close.type = 'button';
    close.setAttribute('aria-label', 'Close');
    close.innerHTML = '<i class="fas fa-xmark" aria-hidden="true"></i>';
    box.append(full, close);
    document.body.appendChild(box);
    box.addEventListener('click', () => box.close());
    $$('.enlarge').forEach((b) => b.addEventListener('click', () => {
      const small = $('canvas', b);
      full.setAttribute('role', 'img');
      full.setAttribute('aria-label', small.getAttribute('aria-label'));
      media.picture(full, small.dataset.pic, true).then(() => {
        full.style.width = full.width / (phone ? 2 : 1) + 'px';
        box.showModal();
      }).catch((e) => console.error(e));
    }));
  })();

  // pause / play button; run(playing) does the work
  function pauseButton(btn, what, run) {
    const state = { paused: calm };
    const show = () => {
      $('i', btn).className = 'fas fa-' + (state.paused ? 'play' : 'pause');
      btn.setAttribute('aria-label', (state.paused ? 'Play ' : 'Pause ') + what);
    };
    state.set = (paused) => { state.paused = paused; show(); run(!paused); };
    btn.addEventListener('click', () => state.set(!state.paused));
    show();
    return state;
  }

  // ---------- top bar ----------
  (function () {
    const bar = $('.topbar');
    whenNear($('.opening h1'), '-64px 0px 9999px 0px', () => bar.classList.remove('is-solid'), () => bar.classList.add('is-solid'));
    const links = $$('nav a', bar);
    let here = null;
    const mark = (a) => { here = a; links.forEach((x) => x.classList.toggle('is-active', x === a)); };
    links.forEach((a) => whenNear($(a.getAttribute('href')), '-40% 0px -59% 0px', () => mark(a), () => { if (here === a) mark(null); }));
  })();

  // ---------- opening film ----------
  (function () {
    const top = $('.opening'), box = $('.film'), cities = $$('.reel-cities button'), last = cities.length - 1;
    const FADE = 700, CUT = 350;                              // ms, at the end of a clip and when a visitor moves on
    const name = (i) => 'hero_' + cities[i].dataset.clip + (phone ? '_p' : '');
    const file = (i) => 'static/videos/' + name(i) + '.mp4?v=4';
    const image = (i) => 'static/images/' + name(i) + '.jpg';
    // two layers, cross-faded; each has the city's first frame under its clip
    const layers = [0, 1].map(() => {
      const el = document.createElement('div'), video = newVideo(el), img = new Image(), l = { el, img, video, i: -1 };
      el.className = 'layer';
      img.alt = '';
      el.prepend(img);
      video.addEventListener('loadeddata', () => el.classList.add('is-live'));
      box.append(el);
      return l;
    });
    let front = null, now = 0, inView = false, settle = null;

    const next = (i) => (i + 1) % cities.length;
    const back = () => (layers[0] === front ? layers[1] : layers[0]);
    const play = (v) => v.play().catch((e) => { if (e.name === 'NotAllowedError') pause.set(true); });
    function fill(l, i) {
      if (l.i === i) return;
      l.i = i;
      l.el.classList.remove('is-live');
      l.img.src = image(i);
      l.video.src = file(i);
    }

    const pause = pauseButton($('.reel-pause'), 'the film', (playing) => {
      if (!playing) return layers.forEach((l) => l.video.pause());
      if (front) play(front.video); else show(0);
    });

    function show(i, fade) {
      if (settle) settle();
      const l = back();
      now = i;
      cities.forEach((b, k) => { b.style.setProperty('--p', k < i ? 1 : 0); b.classList.toggle('is-on', k === i); b.setAttribute('aria-pressed', String(k === i)); });
      gate.moved(!front);
      const go = () => {
        if (now !== i || front === l || l.i !== i) return;    // another city was picked meanwhile
        const old = front;
        front = l;
        if (l.video.currentTime > .1) l.video.currentTime = 0;
        if (pause.paused || !inView) l.video.pause();
        box.style.setProperty('--fade', (fade || FADE) + 'ms');
        if (old) old.el.style.zIndex = 1;
        l.el.style.zIndex = 2;
        l.el.classList.add('is-on');
        const end = setTimeout(() => {
          settle();
          if (!calm) fill(back(), next(i));
        }, (fade || FADE) + 50);
        settle = () => {                                      // also called when the next city comes before the fade is over
          clearTimeout(end);
          settle = null;
          layers.forEach((x) => { x.el.style.transition = 'none'; });
          if (old) { old.el.classList.remove('is-on'); old.video.pause(); }
          void box.offsetWidth;
          layers.forEach((x) => { x.el.style.transition = ''; });
        };
      };
      fill(l, i);
      play(l.video);                                          // first: iOS fetches nothing before play()
      if (l.video.readyState >= 2) return go();
      l.video.addEventListener('loadeddata', go, { once: true });
      l.img.decode().then(go, () => {});
    }

    // the page stays at its top until every city has been shown: a scroll, a swipe or a key brings the next one
    const gate = (function () {
      const HOLD = 700, QUICK = 250;                          // ms a city stays while a scroll goes on, and at least
      const hint = $('.reel-next'), events = [], stills = [];
      let shut = false, since = -HOLD, open = 0;              // since: last change of city
      const zoomed = () => !!window.visualViewport && visualViewport.scale > 1.05;
      const holds = () => shut && scrollY < 2 && top.offsetHeight < innerHeight + 24 && !zoomed();
      const on = (el, type, run, opt) => { el.addEventListener(type, run, opt); events.push(() => el.removeEventListener(type, run, opt)); };
      const sync = () => {
        if (shut && scrollY > 60) release();
        top.classList.toggle('is-gate', holds());             // takes up and down swipes from the browser (index.css)
      };
      function release() {
        shut = false;
        clearTimeout(open);
        events.forEach((off) => off());
        top.classList.remove('is-gate');
      }
      function step(d, hold) {
        if (performance.now() - since < hold || now + d < 0 || now + d > last) return false;
        show(now + d, CUT);
        return true;
      }

      // wheel and trackpad: a scroll that goes on brings a city every HOLD ms, one that is running out brings none
      let at = 0, way = 0, speed = 0, high = 0, turned = -HOLD;         // time of the last event, distance, speed, top speed, time of the last city
      function wheel(e) {
        if (!holds() || e.ctrlKey || !e.cancelable) return;
        const d = e.deltaY * (e.deltaMode === 1 ? 30 : e.deltaMode === 2 ? 600 : 1), t = performance.now();
        if (Math.abs(e.deltaX) > Math.max(Math.abs(e.deltaY), 3)) return;       // sideways: back to the last page
        e.preventDefault();                                   // from the first event on, or the browser keeps the whole scroll
        if (t - at > 200 || d * way < 0) way = speed = high = 0;        // a new scroll
        speed = speed * Math.exp((at - t) / 60) + Math.abs(d);          // over some 60 ms: browsers put events together
        high = Math.max(high * Math.exp((at - t) / 4000), speed);
        at = t;
        way += d;
        if (t - turned < HOLD || Math.abs(way) < 16 || speed < .7 * high) return;
        if (step(Math.sign(d), QUICK)) { turned = t; way = 0; }
      }
      let from = null;
      const swipe = (e) => {
        if (from === null || !e.isPrimary || Math.abs(from - e.clientY) < 40) return;
        const d = Math.sign(from - e.clientY);
        from = null;                                          // one city a swipe
        step(d, QUICK);
      };
      const key = (e) => {
        const d = { ArrowDown: 1, PageDown: 1, ' ': 1, ArrowUp: -1, PageUp: -1 }[e.key];
        if (!d || !holds() || e.ctrlKey || e.metaKey || e.altKey || (e.key === ' ' && e.target.closest('a, button'))) return;
        if (d < 0 && !now) return;
        e.preventDefault();
        step(e.shiftKey ? -d : d, e.repeat ? HOLD : QUICK);
      };

      return {
        start() {
          shut = true;
          if (matchMedia('(pointer: coarse)').matches) $('span', hint).textContent = 'Swipe up for the next city';
          for (let i = 1; i <= last; i++) {                   // loaded ahead
            stills[i] = new Image();
            stills[i].fetchPriority = 'low';
            stills[i].src = image(i);
          }
          on(window, 'wheel', wheel, { passive: false });
          on(window, 'keydown', key);
          on(top, 'pointerdown', (e) => { from = e.pointerType === 'touch' && e.isPrimary && holds() ? e.clientY : null; });
          on(top, 'pointermove', swipe);
          on(window, 'scroll', sync, { passive: true });
          on(window, 'resize', sync);
          if (window.visualViewport) on(visualViewport, 'resize', sync);
          new ResizeObserver(sync).observe(top);              // the fonts arrive later
          sync();
        },
        moved(first) {
          if (!first) since = performance.now();
          clearTimeout(open);
          if (shut && now === last) open = setTimeout(release, HOLD);
        },
      };
    })();

    function tick() {
      requestAnimationFrame(tick);
      if (!front || front.i !== now || !front.video.duration) return;
      const { currentTime: t, duration: T } = front.video;
      cities[now].style.setProperty('--p', Math.min(t / T, 1));
      if (!pause.paused && T - t < FADE / 1000) show(next(now));
    }

    cities.forEach((b, i) => b.addEventListener('click', () => show(i, CUT)));
    cities[0].classList.add('is-on');
    whenNear(top, '0px', () => {
      inView = true;
      if (front) { if (!pause.paused) play(front.video); return; }
      // a link to a section passes the top first: do not fetch the film for that
      if (!calm) setTimeout(() => { if (inView && !front) show(0); }, location.hash ? 900 : 0);
    }, () => { inView = false; layers.forEach((l) => l.video.pause()); });
    if (!calm) gate.start();
    tick();
  })();

  // ---------- Street View strip: a click widens a year ----------
  $$('.years button').forEach((b, _, all) => b.addEventListener('click', () => {
    const open = !b.classList.contains('is-wide');
    all.forEach((x) => {
      x.classList.toggle('is-wide', open && x === b);
      x.setAttribute('aria-pressed', String(open && x === b));
    });
  }));

  // ---------- comparison ----------
  // The video of a city holds all methods, in the quarters of a 4K frame (side by side for phones); a second one holds the
  // same frames after Difix3D+.

  // Draws one method left of x and another right of it; the graphics card gets every frame once. Enlarges with a cubic
  // filter (Catmull-Rom), as the browser's own is softer. Sizes in pixels
  function cardPainter(canvas, again) {
    const gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false }), at = {};
    if (!gl) throw new Error('no WebGL');
    const vertex = 'attribute vec2 p; void main() { gl_Position = vec4(p, 0, 1); }', fragment = `
      precision highp float;
      uniform sampler2D frame;
      uniform vec2 whole, part, size;                        // of the frame, the part of a method in view, the canvas
      uniform vec4 corners;                                  // of that part, left and right
      uniform float x;
      void main() {
        vec2 p = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y), corner = p.x < x ? corners.xy : corners.zw;
        vec2 q = corner + p * part / size, c = floor(q - .5) + .5, f = q - c, lo = corner - .5, hi = corner + part + .5;
        vec2 w0 = f * (f * (1. - .5 * f) - .5), w2 = f * (.5 + f * (2. - 1.5 * f)), w3 = f * f * (.5 * f - .5), w = 1. - w0 - w3;
        vec2 a = clamp(c - 1., lo, hi) / whole, b = clamp(c + w2 / w, lo, hi) / whole, d = clamp(c + 2., lo, hi) / whole;
        vec4 sum = vec4(texture2D(frame, b).rgb, 1.) * w.x * w.y
          + vec4(texture2D(frame, vec2(a.x, b.y)).rgb, 1.) * w0.x * w.y + vec4(texture2D(frame, vec2(d.x, b.y)).rgb, 1.) * w3.x * w.y
          + vec4(texture2D(frame, vec2(b.x, a.y)).rgb, 1.) * w.x * w0.y + vec4(texture2D(frame, vec2(b.x, d.y)).rgb, 1.) * w.x * w3.y;
        gl_FragColor = vec4(sum.rgb / sum.a, 1.);
      }`;
    function start() {
      const program = gl.createProgram();
      [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]].forEach(([type, text]) => {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, text);
        gl.compileShader(shader);
        gl.attachShader(program, shader);
      });
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(program));
      gl.useProgram(program);
      ['whole', 'part', 'size', 'corners', 'x'].forEach((n) => { at[n] = gl.getUniformLocation(program, n); });
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const p = gl.getAttribLocation(program, 'p');
      gl.enableVertexAttribArray(p);
      gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach((n) => gl.texParameteri(gl.TEXTURE_2D, n, gl.CLAMP_TO_EDGE));
      [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].forEach((n) => gl.texParameteri(gl.TEXTURE_2D, n, gl.LINEAR));
    }
    start();
    canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());      // phones do that to pages in the background
    canvas.addEventListener('webglcontextrestored', () => { start(); again(); });
    return {
      take: (source) => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source),
      draw(whole, part, corners, x) {
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.uniform2f(at.whole, ...whole);
        gl.uniform2f(at.part, ...part);
        gl.uniform2f(at.size, canvas.width, canvas.height);
        gl.uniform4f(at.corners, ...corners);
        gl.uniform1f(at.x, x);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      },
    };
  }
  // without WebGL
  function plainPainter(canvas) {
    const ctx = canvas.getContext('2d');
    let source = null;
    return {
      take: (s) => { source = s; },
      draw(whole, part, corners, x) {
        const W = canvas.width, H = canvas.height, k = part[0] / W;
        if (x > 0) ctx.drawImage(source, corners[0], corners[1], x * k, part[1], 0, 0, x, H);
        if (x < W) ctx.drawImage(source, corners[2] + x * k, corners[3], (W - x) * k, part[1], x, 0, W - x, H);
      },
    };
  }

  (function () {
    const box = $('.slider'), handle = $('.slider-handle', box);
    const methods = box.dataset.methods.split(','), picks = $$('.slider-left button', box), cities = $$('[data-compare]');
    const kinds = $$('.slider-kind button', box), videos = { '': newVideo(box), _difix: newVideo(box) };   // before, after Difix3D+
    const poster = new Image(), suffix = phone ? '_p' : '', columns = phone ? 3 : 2, rows = phone ? 1 : 2;
    let left = methods[0], kind = '', pos = 0.5, source = null, near = false, touched = false;
    let canvas = $('canvas', box), painter = null, whole = null, asked = 0, shown = { css: 0, w: 0, h: 0 };

    function take() {
      if (!source || (source !== poster && source.readyState < 2)) return;       // still loading
      whole = [source.videoWidth || source.naturalWidth, source.videoHeight || source.naturalHeight];
      try {
        if (!painter) painter = cardPainter(canvas, take);
        painter.take(source);
      } catch (e) {
        console.warn(e);
        const other = canvas.cloneNode();                    // a canvas takes one kind of context only
        canvas.replaceWith(other);
        painter = plainPainter(canvas = other);
        painter.take(source);
      }
      draw();
    }

    function draw() {
      if (asked) cancelAnimationFrame(asked);
      asked = 0;
      handle.style.transform = 'translateX(' + (pos - 0.5) * shown.css + 'px)';
      if (!whole || !shown.w || !shown.h) return;
      // the middle of a method in the shape of the box, at least 2 px inside, so that no neighbor bleeds in
      const [w, h] = [whole[0] / columns, whole[1] / rows], k = Math.min((w - 4) / shown.w, (h - 4) / shown.h);
      const part = [shown.w * k, shown.h * k], corner = (m) => {
        const i = methods.indexOf(m);
        return [i % columns * w + (w - part[0]) / 2, Math.floor(i / columns) * h + (h - part[1]) / 2];
      };
      // in the pixels of the screen, or of the picture where the screen has far fewer: then the browser reduces it
      const own = shown.w > 0.85 * part[0], W = own ? shown.w : Math.round(part[0]), H = own ? shown.h : Math.round(part[1]);
      if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
      painter.draw(whole, part, [...corner(left), ...corner('ours')], Math.round(W * pos));
    }
    const ask = () => { if (!asked) asked = requestAnimationFrame(draw); };
    new ResizeObserver(([{ contentRect: r }]) => {
      const k = Math.min(window.devicePixelRatio || 1, 3);
      shown = { css: r.width, w: Math.round(r.width * k), h: Math.round(r.height * k) };
      draw();
    }).observe(box);

    // Some browsers do not announce the frames of a video that is not itself in view: then every screen refresh takes one
    const fresh = new Set();
    let told = 0;
    Object.values(videos).forEach((v) => {
      v.loop = true;
      v.crossOrigin = 'anonymous';                           // WebGL refuses it otherwise when the page is in a sandbox
      if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(function next() {
        told = performance.now();
        fresh.add(v);
        if (source === v) take();
        v.requestVideoFrameCallback(next);
      });
      ['emptied', 'seeking'].forEach((n) => v.addEventListener(n, () => fresh.delete(v)));
    });
    (function frame() {
      if (source && source !== poster && !source.paused && performance.now() - told > 200) take();
      requestAnimationFrame(frame);
    })();

    function move(p) {
      pos = Math.min(Math.max(p, 0), 1);
      handle.setAttribute('aria-valuenow', Math.round(pos * 100));
      ask();
    }

    const pause = pauseButton($('.slider-pause', box), 'the comparison', (playing) => {
      held = false;
      if (!playing) return Object.values(videos).forEach((v) => v.pause());
      if (!started()) load(); else play(videos[kind]);
    });
    const started = () => !!videos[kind].dataset.city;
    const play = (v) => v.play().catch((e) => { if (e.name === 'NotAllowedError') pause.set(true); });

    // the flight stands still while the divider is dragged
    const LOOK = 500;                                        // ms until it goes on
    let held = false, later = 0;
    function hold() {
      clearTimeout(later);
      if (source !== videos[kind]) return;
      held = true;
      source.pause();
    }
    function release(ms) {
      clearTimeout(later);
      later = setTimeout(() => {
        if (held && near && !pause.paused) play(videos[kind]);
        held = false;
      }, ms);
    }

    // another city, or the other rendering of this one, which goes on from the same frame
    function load() {
      const v = videos[kind], city = box.dataset.city, old = source === poster ? null : source;
      const wanted = () => v === videos[kind] && city === box.dataset.city;
      const show = () => {
        if (!wanted()) return;
        source = v;
        box.classList.remove('is-loading');
        if (fresh.has(v)) take(); else setTimeout(take, 150);
        if (pause.paused || !near || held) v.pause(); else play(v);
      };
      const meet = () => {
        if (!wanted()) return;
        if (!old || old === v || old.dataset.city !== city) return show();
        v.pause();
        v.addEventListener('seeked', show, { once: true });
        v.currentTime = old.currentTime;
        setTimeout(show, 1500);                              // should the seek hang
      };
      box.classList.add('is-loading');
      held = false;
      if (old && old !== v) old.pause();
      if (v.dataset.city === city && v.readyState >= 2) return meet();
      v.addEventListener('loadeddata', meet, { once: true });
      if (v.dataset.city !== city) { v.dataset.city = city; v.src = 'static/videos/compare_' + city + kind + suffix + '.mp4?v=7'; }
      play(v);                                               // also when paused: iOS fetches nothing before play()
    }

    poster.crossOrigin = 'anonymous';
    poster.onload = () => { if (!source) { source = poster; take(); } };
    whenNear(box, '600px', () => {
      if (!poster.src) poster.src = 'static/images/compare_london' + suffix + '.jpg';
      if (!started() && !calm) load();
    }, () => {});
    whenNear(box, '0px', () => { near = true; if (started() && !pause.paused && !held) play(videos[kind]); },
      () => { near = false; Object.values(videos).forEach((v) => v.pause()); });

    picks.forEach((b) => b.addEventListener('click', () => { left = b.dataset.method; press(picks, b); ask(); }));
    cities.forEach((b) => b.addEventListener('click', () => { box.dataset.city = b.dataset.compare; press(cities, b); load(); }));
    kinds.forEach((b) => b.addEventListener('click', () => { if (kind !== b.dataset.kind) { kind = b.dataset.kind; press(kinds, b); load(); } }));

    let drag = null;
    const at = (e) => { const r = box.getBoundingClientRect(); move((e.clientX - r.left) / r.width); };
    box.addEventListener('pointerdown', (e) => {
      if (e.button || e.target.closest('button')) return;
      drag = e.clientX;
      touched = true;
      box.setPointerCapture(e.pointerId);
      at(e);
      clearTimeout(later);
      later = setTimeout(hold, 150);                         // a swipe that scrolls the page is cancelled before
    });
    box.addEventListener('pointermove', (e) => {
      if (drag === null) return;
      at(e);
      if (!held && Math.abs(e.clientX - drag) > 4) hold();
    });
    [['pointerup', LOOK], ['pointercancel', 0], ['lostpointercapture', LOOK]].forEach(([n, ms]) => box.addEventListener(n, () => {
      if (drag === null) return;
      drag = null;
      release(ms);
    }));
    handle.addEventListener('keydown', (e) => {
      const to = { ArrowLeft: pos - 0.03, ArrowDown: pos - 0.03, ArrowRight: pos + 0.03, ArrowUp: pos + 0.03, Home: 0, End: 1 }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      touched = true;
      move(to);
      hold();
      release(LOOK);
    });

    // when first seen, the divider swings once to show that it moves
    if (!still) new IntersectionObserver((es, io) => {
      if (!es[0].isIntersecting) return;
      io.disconnect();
      const t0 = performance.now() + 500, T = 2600;
      (function swing(t) {
        const u = (t - t0) / T;
        if (touched || u >= 1) return;
        if (u > 0) move(0.5 + 0.17 * Math.sin(2 * Math.PI * u) * Math.sin(Math.PI * u));
        requestAnimationFrame(swing);
      })(performance.now());
    }, { threshold: 0.6 }).observe(box);
  })();

  // ---------- 3D view (viewer/), loaded on request ----------
  (function () {
    const box = $('.viewer'), poster = $('.viewer-poster', box), upright = $('source', box), enter = $('.viewer-enter', box), sites = $$('.sites button');
    let site = sites[0], frame = null;

    function open(e) {                                       // a new frame each time frees the memory of the last scene
      const from = e.currentTarget, keyed = from.matches(':focus-visible');
      if (frame) frame.remove();
      frame = document.createElement('iframe');
      frame.title = 'Interactive 3D view of ' + site.textContent.replace('*', '');
      frame.allow = 'fullscreen';
      frame.allowFullscreen = true;
      frame.src = box.dataset.base + 'app.html?v=13&load=' + encodeURIComponent(site.dataset.scene);
      // if the viewer's page has not arrived, the button comes back (a page in a sandbox, origin 'null', cannot tell)
      const view = frame, blind = window.origin === 'null', check = () => {
        try { if (view !== frame || blind || view.contentDocument.getElementById('card')) return true; } catch (_) { /* the browser's error page */ }
        view.remove();
        frame = null;
        box.classList.remove('is-live');
        $('span', enter).textContent = 'Not loaded. Try again';
      };
      setTimeout(check, 20000);
      view.addEventListener('load', () => {                   // so that the arrow keys work at once
        if (!check() || ![from, document.body].includes(document.activeElement)) return;
        view.focus({ preventScroll: true });
        if (keyed && !blind) view.contentDocument.getElementById('app').focus({ preventScroll: true });
      });
      box.appendChild(frame);
      box.classList.add('is-live');
    }
    enter.addEventListener('click', open);
    sites.forEach((b) => b.addEventListener('click', (e) => {
      if (frame && b === site) return;
      const name = b.textContent.replace('*', '');
      site = b;
      press(sites, b);
      box.scrollIntoView({ block: 'nearest', behavior: still ? 'auto' : 'smooth' });
      upright.srcset = 'static/images/sites/' + b.dataset.scene + '_p.jpg?v=3';
      poster.src = 'static/images/sites/' + b.dataset.scene + '.jpg?v=3';
      poster.alt = 'Start view of the ' + name + ' scene';
      $('span', enter).textContent = 'Open ' + name;
      $('small', enter).textContent = b.dataset.mb + ' MB';
      if (frame) open(e);
    }));
  })();

  // ---------- 3DSE bars, largest error first ----------
  (function () {
    const box = $('.bars'), list = $('.bars-list', box), picks = $$('.pick button', box), what = $('.bars-what', box);
    const rows = $$('[data-v]', box), max = +box.dataset.max;
    const values = (row) => row.dataset.v.split(' ');

    picks.forEach((b, k) => b.addEventListener('click', () => {
      press(picks, b);
      what.textContent = b.dataset.what;
      rows.forEach((row) => {
        $('i', row).style.setProperty('--v', 100 * values(row)[k] / max);
        $('em', row).textContent = values(row)[k];
      });
      const items = $$('li', list), from = items.map((li) => li.getBoundingClientRect().top);
      items.slice().sort((a, c) => values(c)[k] - values(a)[k]).forEach((li) => list.appendChild(li));
      if (!still) items.forEach((li, n) => {
        const d = from[n] - li.getBoundingClientRect().top;
        if (d) li.animate([{ transform: 'translateY(' + d + 'px)' }, { transform: 'none' }], { duration: 500, easing: 'cubic-bezier(.3,0,.1,1)' });
      });
    }));

    // hover or focus shows the three values of a method
    const tip = document.createElement('div');
    tip.className = 'bars-tip';
    tip.setAttribute('role', 'status');
    tip.hidden = true;
    document.body.appendChild(tip);
    const place = (x, y) => {
      tip.style.left = Math.min(x + 16, innerWidth - tip.offsetWidth - 8) + 'px';
      tip.style.top = Math.max(y - tip.offsetHeight - 12, 64) + 'px';
    };
    rows.forEach((row) => {
      const target = $('.bars-row', row), name = $('span', target).firstChild.textContent;
      const fill = () => {
        tip.innerHTML = '<b></b>' + picks.map((b, k) => '<span>' + b.textContent + '<i>' + values(row)[k] + ' m</i></span>').join('');
        tip.firstChild.textContent = name;
        tip.hidden = false;
      };
      target.addEventListener('pointerenter', (e) => { fill(); place(e.clientX, e.clientY); });
      target.addEventListener('pointermove', (e) => place(e.clientX, e.clientY));
      target.addEventListener('focus', () => { if (target.matches(':focus-visible')) { fill(); const r = $('em', row).getBoundingClientRect(); place(r.right, r.bottom); } });
      ['pointerleave', 'pointercancel', 'blur'].forEach((n) => target.addEventListener(n, () => { tip.hidden = true; }));
    });
  })();

  // ---------- copy BibTeX ----------
  $$('.copy-btn').forEach((btn) => btn.addEventListener('click', () => {
    const code = $('.bibtex-block code'), label = 'Copy BibTeX';
    const done = () => { btn.textContent = 'Copied'; setTimeout(() => { btn.textContent = label; }, 2000); };
    const select = () => { getSelection().selectAllChildren(code); btn.textContent = 'Selected'; };   // no clipboard access
    if (navigator.clipboard) navigator.clipboard.writeText(code.textContent).then(done, select); else select();
  }));
})();
