/*
 * NOTICE: The 3D models and the Google Street View pictures shown on this page (SplatAnywhere, ICLR 2027) are
 * provided for viewing on this page only. Downloading, saving, copying, extracting, decrypting,
 * reverse-engineering or redistributing them, or any part of them, in any form or by any means, is prohibited.
 * The models are derived from Google Street View imagery and remain subject to its terms of use.
 */
// SplatAnywhere project page. Loaded at the end of <body>, no dependencies.

(function () {
  'use strict';

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const media = window.splatMedia;                           // opens the Street View pictures (media.js)
  delete window.splatMedia;

  // Upright phones get their own cuts of the videos (*_p.mp4); a frame that has no size yet is not one
  const phone = matchMedia('(min-width: 1px) and (max-width: 700px) and (orientation: portrait)').matches;
  // Nothing moves or downloads on its own for visitors who asked for that
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const calm = still || !!(navigator.connection && navigator.connection.saveData);

  const press = (buttons, on) => buttons.forEach((b) => {
    b.classList.toggle('is-on', b === on);
    b.setAttribute('aria-pressed', String(b === on));
  });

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

  // ---------- Street View pictures: opened and painted when they come near, again when shown at another size ----------
  const paint = (c, name) => media.picture(c, name).catch((e) => console.error(e));
  const firstTime = (el, run) => new IntersectionObserver((es, io) => {
    if (es.some((e) => e.isIntersecting)) { io.disconnect(); run(); }
  }, { rootMargin: '1200px' }).observe(el);
  $$('canvas[data-pic]').forEach((c) => firstTime(c.closest('.years') || c, () => {           // a row that scrolls sideways: all of it
    paint(c, c.dataset.pic);
    let wait = 0, seen = 0;
    new ResizeObserver(() => {
      if (seen++) { clearTimeout(wait); wait = setTimeout(() => paint(c, c.dataset.pic), 250); }
    }).observe(c.parentNode);
  }));

  // The figures of the paper: a click shows them at full size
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

  // A pause / play button; run(playing) does the work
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
    // solid as soon as the title reaches it
    whenNear($('.opening h1'), '-64px 0px 9999px 0px', () => bar.classList.remove('is-solid'), () => bar.classList.add('is-solid'));
    const links = $$('nav a', bar);
    let here = null;
    const mark = (a) => { here = a; links.forEach((x) => x.classList.toggle('is-active', x === a)); };
    links.forEach((a) => whenNear($(a.getAttribute('href')), '-40% 0px -59% 0px', () => mark(a), () => { if (here === a) mark(null); }));
  })();

  // ---------- opening film: one city after another, cross-faded; the lane dashes show where we are ----------
  (function () {
    const box = $('.film'), cities = $$('.reel-cities button');
    const FADE = 700;
    const file = (i) => 'static/videos/hero_' + cities[i].dataset.clip + (phone ? '_p' : '') + '.mp4?v=2';   // raise v when the clips change
    const players = [newVideo(box), newVideo(box)];
    let front = null, now = 0, inView = false;

    const next = (i) => (i + 1) % cities.length;
    const back = () => (players[0] === front ? players[1] : players[0]);
    const load = (v, i) => { if (v.dataset.i !== String(i)) { v.dataset.i = i; v.src = file(i); } };
    const play = (v) => v.play().catch((e) => { if (e.name === 'NotAllowedError') pause.set(true); });

    const pause = pauseButton($('.reel-pause'), 'the film', (playing) => {
      if (!playing) return players.forEach((v) => v.pause());
      if (front) play(front); else show(0);
    });

    function show(i) {
      const v = back();
      now = i;
      cities.forEach((b, k) => { b.style.setProperty('--p', 0); b.classList.toggle('is-on', k === i); b.setAttribute('aria-pressed', String(k === i)); });
      const go = () => {
        if (now !== i || front === v) return;                 // another city was picked in the meantime
        const old = front;
        front = v;
        v.currentTime = 0;
        if (pause.paused || !inView) v.pause();
        if (old) old.style.zIndex = 1;
        v.style.zIndex = 2;
        v.classList.add('is-on');
        setTimeout(() => {                                    // the old one is covered now: hide it, fetch the next city
          if (front !== v || now !== i) return;
          if (old) { old.classList.remove('is-on'); old.pause(); }
          if (!calm) load(back(), next(i));
        }, FADE + 50);
      };
      load(v, i);
      play(v);                                                // first of all: iOS fetches nothing before play()
      if (v.readyState >= 2) go(); else v.addEventListener('loadeddata', go, { once: true });
    }

    function tick() {
      requestAnimationFrame(tick);
      if (!front || !front.duration || front.dataset.i !== String(now)) return;
      cities[now].style.setProperty('--p', Math.min(front.currentTime / front.duration, 1));
      if (!pause.paused && front.duration - front.currentTime < FADE / 1000) show(next(now));
    }

    cities.forEach((b, i) => b.addEventListener('click', () => show(i)));
    cities[0].classList.add('is-on');
    whenNear($('.opening'), '0px', () => {
      inView = true;
      if (front) { if (!pause.paused) play(front); return; }
      // a link to a section passes the top first: do not fetch the film for that
      if (!calm) setTimeout(() => { if (inView && !front) show(0); }, location.hash ? 900 : 0);
    }, () => { inView = false; players.forEach((v) => v.pause()); });
    tick();
  })();

  // ---------- street strip: tap a year to open it ----------
  $$('.years button').forEach((b, _, all) => b.addEventListener('click', () => {
    const open = !b.classList.contains('is-wide');
    all.forEach((x) => {
      x.classList.toggle('is-wide', open && x === b);
      x.setAttribute('aria-pressed', String(open && x === b));
    });
  }));

  // ---------- comparison: two methods in one frame ----------
  // The video of a city holds all methods, stacked (side by side for phones), so both sides are always in step.
  (function () {
    const box = $('.slider'), canvas = $('canvas', box), ctx = canvas.getContext('2d'), handle = $('.slider-handle', box);
    const methods = box.dataset.methods.split(','), picks = $$('.slider-left button', box), cities = $$('[data-compare]');
    const video = newVideo(box), poster = new Image(), suffix = phone ? '_p' : '';
    let left = methods[0], pos = 0.5, source = null, near = false, touched = false;
    video.loop = true;
    canvas.width = phone ? 576 : 1280;
    canvas.height = 720;

    function draw() {
      if (!source || (source === video && video.readyState < 2)) return;   // the next city is still loading
      const W = canvas.width, H = canvas.height, x = Math.round(W * pos);
      const sw = (source.videoWidth || source.naturalWidth) / (phone ? methods.length : 1);
      const sh = (source.videoHeight || source.naturalHeight) / (phone ? 1 : methods.length);
      const half = (method, a, b) => {
        if (b <= a) return;
        const k = methods.indexOf(method), f = (sw - 2) / W;   // 1 px inside, so no neighbor bleeds in
        ctx.drawImage(source, (phone ? k * sw : 0) + 1 + a * f, (phone ? 0 : k * sh) + 1, (b - a) * f, sh - 2, a, 0, b - a, H);
      };
      half(left, 0, x);
      half('ours', x, W);
    }

    function move(p) {
      pos = Math.min(Math.max(p, 0), 1);
      box.style.setProperty('--x', pos * 100 + '%');
      handle.setAttribute('aria-valuenow', Math.round(pos * 100));
      draw();
    }

    const pause = pauseButton($('.slider-pause', box), 'the comparison', (playing) => {
      if (!playing) return video.pause();
      if (!video.src) load(); else play();
    });
    const play = () => video.play().catch((e) => { if (e.name === 'NotAllowedError') pause.set(true); });

    function load() {
      box.classList.add('is-loading');
      video.src = 'static/videos/compare_' + box.dataset.city + suffix + '.mp4';
      play();                                                // even if it is to stand still: iOS fetches nothing before play()
    }
    video.addEventListener('loadeddata', () => {
      source = video;
      box.classList.remove('is-loading');
      draw();
      if (pause.paused || !near) video.pause();
    });
    (function frame() {
      if (!video.paused) draw();
      requestAnimationFrame(frame);
    })();

    poster.onload = () => { if (!source) { source = poster; draw(); } };
    whenNear(box, '600px', () => {
      if (!poster.src) poster.src = 'static/images/compare_london' + suffix + '.jpg';
      if (!video.src && !calm) load();
    }, () => {});
    whenNear(box, '0px', () => { near = true; if (video.src && !pause.paused) play(); }, () => { near = false; video.pause(); });

    picks.forEach((b) => b.addEventListener('click', () => { left = b.dataset.method; press(picks, b); draw(); }));
    cities.forEach((b) => b.addEventListener('click', () => { box.dataset.city = b.dataset.compare; press(cities, b); load(); }));

    let drag = false;
    const at = (e) => { const r = canvas.getBoundingClientRect(); move((e.clientX - r.left) / r.width); };
    box.addEventListener('pointerdown', (e) => {
      if (e.button || e.target.closest('button')) return;
      drag = touched = true;
      box.setPointerCapture(e.pointerId);
      at(e);
    });
    box.addEventListener('pointermove', (e) => { if (drag) at(e); });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((n) => box.addEventListener(n, () => { drag = false; }));
    handle.addEventListener('keydown', (e) => {
      const to = { ArrowLeft: pos - 0.03, ArrowDown: pos - 0.03, ArrowRight: pos + 0.03, ArrowUp: pos + 0.03, Home: 0, End: 1 }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      touched = true;
      move(to);
    });

    // Once, when first seen: the divider swings to show that it moves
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

  // ---------- 3D: the bundled viewer (viewer/), loaded only when a site is entered ----------
  (function () {
    const box = $('.viewer'), poster = $('.viewer-poster', box), enter = $('.viewer-enter', box), sites = $$('.sites button');
    let site = sites[0], frame = null;

    function open() {                                        // a new frame each time: frees the last scene's memory
      if (frame) frame.remove();
      frame = document.createElement('iframe');
      frame.title = 'Interactive 3D view of ' + site.textContent;
      frame.allow = 'fullscreen; xr-spatial-tracking';
      frame.allowFullscreen = true;
      frame.src = box.dataset.base + 'app.html?v=3&load=' + encodeURIComponent(site.dataset.scene);
      const view = frame;
      view.addEventListener('load', () => view.focus({ preventScroll: true }));   // W A S D work without a click first
      box.appendChild(frame);
      box.classList.add('is-live');
    }
    enter.addEventListener('click', open);
    sites.forEach((b) => b.addEventListener('click', () => {
      const name = b.textContent.replace('*', '');
      site = b;
      press(sites, b);
      poster.src = 'static/images/sites/' + b.dataset.scene + '.jpg';
      poster.alt = 'Start view of the ' + name + ' scene';
      $('span', enter).textContent = 'Enter ' + name;
      $('small', enter).textContent = b.dataset.mb + ' MB';
      if (frame) open();
    }));
  })();

  // ---------- 3DSE bars: switch the view group, rows re-sort ----------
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
      items.slice().sort((a, c) => values(a)[k] - values(c)[k]).forEach((li) => list.appendChild(li));
      if (!still) items.forEach((li, n) => {
        const d = from[n] - li.getBoundingClientRect().top;
        if (d) li.animate([{ transform: 'translateY(' + d + 'px)' }, { transform: 'none' }], { duration: 500, easing: 'cubic-bezier(.3,0,.1,1)' });
      });
    }));

    // Hover or focus a bar: its three values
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

  // ---------- result tables ----------
  $$('.task-tab').forEach((tab, _, tabs) => tab.addEventListener('click', () => {
    press(tabs, tab);
    $$('.tab-content').forEach((c) => c.classList.toggle('is-active', c.id === tab.dataset.tab));
  }));

  // ---------- video, when there is one on the page ----------
  $$('.explainer[data-youtube]').forEach((box) => {
    const frame = document.createElement('iframe');
    frame.src = 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(box.dataset.youtube) + '?rel=0';
    frame.title = 'SplatAnywhere video';
    frame.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture';
    frame.allowFullscreen = true;
    box.replaceChildren(frame);
  });

  // ---------- copy BibTeX ----------
  $$('.copy-btn').forEach((btn) => btn.addEventListener('click', () => {
    const code = $('.bibtex-block code'), label = 'Copy BibTeX';
    const done = () => { btn.textContent = 'Copied'; setTimeout(() => { btn.textContent = label; }, 2000); };
    const select = () => { getSelection().selectAllChildren(code); btn.textContent = 'Selected'; };   // no clipboard access
    if (navigator.clipboard) navigator.clipboard.writeText(code.textContent).then(done, select); else select();
  }));
})();
