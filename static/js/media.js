/*
 * NOTICE: The 3D models and the Google Street View pictures shown on this page (SplatAnywhere, ICLR 2027) are
 * provided for viewing on this page only. Downloading, saving, copying, extracting, decrypting,
 * reverse-engineering or redistributing them, or any part of them, in any form or by any means, is prohibited.
 * The models are derived from Google Street View imagery and remain subject to its terms of use.
 */
// The Street View pictures are stored sealed (static/m/) and opened in memory, for viewing on this page only.
(function () {
  'use strict';

  const HDR = 512, S = '80d82de2e4dc8abdfd09dc8fd1153f1c', W = ['3ded96e3c6c2765bb9609361e72c2c3b9e7070506243432d32c5ddea9a3a53eb', 'c182cda6d347d2d93c767f38ca2111e2032f056e9a0f1845c51a37a2a43ab4d8'], C = 'f9bfa95a2979df6f';

  const hex = (h) => Uint8Array.from(h.match(/../g), (x) => parseInt(x, 16));
  const join = (a, b) => { const c = new Uint8Array(a.length + b.length); c.set(a); c.set(b, a.length); return c; };
  const sha = async (b) => new Uint8Array(await crypto.subtle.digest('SHA-256', b));

  let found = null;
  async function key() {
    if (!window.crypto || !crypto.subtle) throw new Error('the Street View pictures need an https page');
    for (const h of [location.hostname.toLowerCase()]) {
      const mask = await sha(join(hex(S), new TextEncoder().encode(h)));
      for (const w of W) {
        const raw = hex(w).map((x, i) => x ^ mask[i]), sum = await sha(raw);
        if (hex(C).every((x, i) => x === sum[i])) return crypto.subtle.importKey('raw', raw, 'AES-CTR', false, ['decrypt']);
      }
    }
    throw new Error('the Street View pictures open only on the SplatAnywhere project page');
  }

  // A dropped connection gets two more tries
  async function get(name, tries = 3) {
    try {
      const r = await fetch('static/m/' + name + '.bin?v=03324f5b');
      if (!r.ok) throw new Error(name + ': HTTP ' + r.status);
      return await r.arrayBuffer();
    } catch (e) {
      if (tries < 2) throw e;
      await new Promise((ok) => setTimeout(ok, 1500));
      return get(name, tries - 1);
    }
  }

  async function open(name) {
    found = found || key();
    const [k, b] = await Promise.all([found, get(name)]);
    const counter = b.slice(HDR, HDR + 16), sealed = new Uint8Array(b, HDR + 16);
    return new Blob([await crypto.subtle.decrypt({ name: 'AES-CTR', counter, length: 32 }, k, sealed)], { type: 'image/jpeg' });
  }

  const jpegs = {}, sizes = {};
  const jpeg = (name) => jpegs[name] || (jpegs[name] = open(name).catch((e) => { delete jpegs[name]; throw e; }));

  async function bitmap(name) {
    const file = await jpeg(name);
    if (window.createImageBitmap) return createImageBitmap(file);
    const image = new Image(), url = URL.createObjectURL(file);
    image.src = url;
    await new Promise((ok) => image.addEventListener('load', ok, { once: true }));
    URL.revokeObjectURL(url);
    return image;
  }

  // Paints a picture into a canvas, in as many pixels as it takes up on the screen (or in all it has)
  async function picture(canvas, name, full) {
    const fit = ([w, h]) => {
      const box = canvas.getBoundingClientRect(), dots = Math.max(window.devicePixelRatio || 1, 2);   // 1 looks soft between pixels
      const scale = full || !box.width ? 1 : Math.min(1, Math.max(box.width * dots / w, box.height * dots / h));
      return [Math.round(w * scale), Math.round(h * scale)];
    };
    if (canvas.shown === name && Math.abs(fit(sizes[name])[0] - canvas.width) < 3) return;     // still sharp
    canvas.dataset.pic = name;
    const image = await bitmap(name);
    if (canvas.dataset.pic !== name) return;                 // another one was asked for in the meantime
    sizes[name] = [image.width, image.height];
    [canvas.width, canvas.height] = fit(sizes[name]);
    canvas.shown = name;
    const pen = canvas.getContext('2d', { alpha: false });
    pen.imageSmoothingQuality = 'high';
    pen.drawImage(image, 0, 0, canvas.width, canvas.height);
    if (image.close) image.close();
  }

  window.splatMedia = { picture };
})();
