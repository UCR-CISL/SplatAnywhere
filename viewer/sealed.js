/*
 * NOTICE: The 3D models and the Google Street View pictures shown on this page (SplatAnywhere, ICLR 2027) are
 * provided for viewing on this page only. Downloading, saving, copying, extracting, decrypting,
 * reverse-engineering or redistributing them, or any part of them, in any form or by any means, is prohibited.
 * The models are derived from Google Street View imagery and remain subject to its terms of use.
 */
// Model files are stored sealed and opened in memory for rendering on this page only.
import { dyno } from '@sparkjsdev/spark';
const HDR = 512;
const S = '3e86fc2f00f5a1c52634555d1eb11e3f';
const W = ['80840ce09a1fe4157e4b85684fbd608a0e8b0f8d7993b864ff62c0f905e68a8a', '20d0be78ddf2f4881d5b5e39196a9e73dd3fba3461362d70bfd693d7bd66752b'];
const C = '0ceaa64ffb8a3b82ffb8c0db47919143bc377f44cc2e7da4b477d8db2a1147d3ab9b494b2eb0f0bc6f';
const hex = (h) => Uint8Array.from(h.match(/../g), (x) => parseInt(x, 16));
let keyP = null;
async function key() {
  if (!globalThis.crypto || !crypto.subtle) throw new Error('the 3D viewer needs an https page');
  const salt = hex(S), c = hex(C);
  for (const h of [location.hostname.toLowerCase()]) {
    const host = new TextEncoder().encode(h), m = new Uint8Array(salt.length + host.length);
    m.set(salt); m.set(host, salt.length);
    const d = new Uint8Array(await crypto.subtle.digest('SHA-256', m));
    for (const w of W) {
      const k = await crypto.subtle.importKey('raw', hex(w).map((x, i) => x ^ d[i]), 'AES-GCM', false, ['decrypt']);
      try {
        await crypto.subtle.decrypt({ name: 'AES-GCM', iv: c.subarray(0, 12) }, k, c.subarray(12));
        return k;
      } catch (_) { /* masked for another host */ }
    }
  }
  throw new Error('the 3D models open only on the SplatAnywhere project page');
}
export async function openSealed(url, total, onProgress) {
  keyP = keyP || key();
  const k = await keyP;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  const n = Number(r.headers.get('content-length')) || total || 0;
  const rd = r.body.getReader(), parts = [];
  let got = 0;
  for (;;) {
    const { done, value } = await rd.read();
    if (done) break;
    parts.push(value); got += value.length;
    if (onProgress) onProgress(got, Math.max(n, got));
  }
  const buf = new Uint8Array(got);
  let o = 0;
  for (const c of parts) { buf.set(c, o); o += c.length; }
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.subarray(HDR, HDR + 12) }, k, buf.subarray(HDR + 12)));
  return { seed: new DataView(plain.buffer, plain.byteOffset, 4).getUint32(0, true), bytes: plain.subarray(4) };
}
const GLSL = `
uint saPcg(uint v) {
  uint s = v * 747796405u + 2891336453u;
  uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}
vec3 saUnperm(vec3 w, uint p) {
  if (p == 1u) return vec3(w.x, w.z, w.y);
  if (p == 2u) return vec3(w.y, w.x, w.z);
  if (p == 3u) return vec3(w.z, w.x, w.y);
  if (p == 4u) return vec3(w.y, w.z, w.x);
  if (p == 5u) return vec3(w.z, w.y, w.x);
  return w;
}
vec3 saFlip(vec3 w, uint b, float a, float m) {
  return vec3((b & 1u) != 0u ? a + m * w.x : w.x, (b & 2u) != 0u ? a + m * w.y : w.y, (b & 4u) != 0u ? a + m * w.z : w.z);
}
`;
export function sealModifier(seed) {
  return new dyno.Dyno({
    inTypes: { gsplat: dyno.Gsplat },
    outTypes: { gsplat: dyno.Gsplat },
    globals: () => [GLSL],
    statements: ({ inputs, outputs }) => {
      const a = inputs.gsplat, b = outputs.gsplat;
      return [
        `${b} = ${a};`,
        `{`,
        `  uint h1 = saPcg(uint(${a}.index) ^ ${seed >>> 0}u);`,
        `  uint h2 = saPcg(h1);`,
        `  uint h3 = saPcg(h2);`,
        `  uint cc = 1u + h1 % 47u;`,
        `  uint kc = 1u + h2 % 47u;`,
        `  uint ks = 1u + h3 % 5u;`,
        `  ${b}.center = saUnperm(saFlip(${a}.center, cc & 7u, 0.0, -1.0), cc >> 3u);`,
        `  ${b}.rgba.rgb = saUnperm(saFlip(${a}.rgba.rgb, kc & 7u, 1.0, -1.0), kc >> 3u);`,
        `  ${b}.scales = saUnperm(${a}.scales, ks);`,
        `}`,
      ];
    },
  });
}
