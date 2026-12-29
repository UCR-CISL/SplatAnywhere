/*
 * NOTICE: The 3D models and the Google Street View pictures shown on this page (SplatAnywhere, ICLR 2027) are
 * provided for viewing on this page only. Downloading, saving, copying, extracting, decrypting,
 * reverse-engineering or redistributing them, or any part of them, in any form or by any means, is prohibited.
 * The models are derived from Google Street View imagery and remain subject to its terms of use.
 */
// Model files are stored sealed and opened in memory for rendering on this page only.
import * as THREE from 'three';
import { PackedSplats, SplatMesh, dyno } from '@sparkjsdev/spark';
const HDR = 512;
const S = 'f963221194713a85e2c6c688205f9da2';
const W = ['3822912e8fc0ee15c81a3a86fee856c38f5a30fcefe1d13dcc9bde933a054358', 'b1c4c948427465f62318132f24b5cdaee808fbc11d2e99ca398abeeb9abe7250'];
const C = 'fd6d3ce1cb495aaaf0bdf7ed244ae2057912d64d6c16a419d3f186dfe6d1dc17a875d1f332a32101b3';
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
export async function openSealed(url, total, onProgress, onUnpack) {
  keyP = keyP || key();
  const k = await keyP;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  const n = Number(r.headers.get('content-length')) || total || 0;
  let rd = r.body.getReader(), parts = [];
  let got = 0;
  for (;;) {
    const { done, value } = await rd.read();
    if (done) break;
    parts.push(value); got += value.length;
    if (onProgress) onProgress(got, Math.max(n, got));
  }
  let buf = new Uint8Array(got), o = 0;
  for (const c of parts) { buf.set(c, o); o += c.length; }
  parts = null;
  if (onUnpack) onUnpack();
  await new Promise((r) => setTimeout(r, 60));
  buf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.subarray(HDR, HDR + 12) }, k, buf.subarray(HDR + 12));
  return unpack(new Uint8Array(buf));
}
async function unpack(b) {
  const dv = new DataView(b.buffer), seed = dv.getUint32(0, true), n = dv.getUint32(4, true);
  const [rgbMin, rgbMax, lnScaleMin, lnScaleMax] = [8, 12, 16, 20].map((o) => dv.getFloat32(o, true));
  const rows = Math.ceil(n / 2048), splats = new Uint32Array(rows * 2048 * 4), view = new Uint32Array(rows * 2048 * 8);
  const planes = [];
  for (const w of [40, 56, 72, 32, 48, 64, 24, 0, 8, 16, 96, 104, 112, 80, 88, 120]) planes.push([splats, 4, w >> 5, w & 31]);
  for (let i = 0; i < 15; i++) planes.push([view, 8, Math.floor(i / 5), 6 * (i % 5)]);
  for (let i = 0; i < 6; i++) planes.push([view, 8, 3, 5 * i]);
  for (let i = 0; i < 12; i++) planes.push([view, 8, 4 + (i >> 2), 8 * (i & 3)]);
  const rd = new Response(b.subarray(24)).body.pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  let p = 0, i = 0, t = performance.now();
  for (;;) {
    const { done, value } = await rd.read();
    if (done) break;
    for (let o = 0; o < value.length;) {
      const [to, step, word, shift] = planes[p], m = Math.min(n - i, value.length - o);
      for (let e = o + m, j = i * step + word; o < e; o++, j += step) to[j] |= value[o] << shift;
      i += m;
      if (i === n) { i = 0; p++; }
    }
    if (performance.now() - t > 40) {
      await new Promise((r) => setTimeout(r));
      t = performance.now();
    }
  }
  if (p !== planes.length) throw new Error('the model file is incomplete');
  return { seed, n, rows, splats, view, encoding: { rgbMin, rgbMax, lnScaleMin, lnScaleMax } };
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
vec3 saView(usampler2D t, int i, vec3 d, uint sl, uint sc) {
  ivec2 p = ivec2((i & 2047) << 1, i >> 11);
  uvec4 a = texelFetch(t, p, 0), b = texelFetch(t, p + ivec2(1, 0), 0);
  float x = d.x, y = d.y, z = d.z, xx = x * x, yy = y * y, zz = z * z;
  float B[15] = float[15](-0.4886025 * y, 0.4886025 * z, -0.4886025 * x,
    1.0925484 * x * y, -1.0925484 * y * z, 0.3153916 * (2.0 * zz - xx - yy), -1.0925484 * x * z, 0.5462742 * (xx - yy),
    -0.5900436 * y * (3.0 * xx - yy), 2.8906114 * x * y * z, -0.4570458 * y * (4.0 * zz - xx - yy),
    0.3731763 * z * (2.0 * zz - 3.0 * xx - 3.0 * yy), -0.4570458 * x * (4.0 * zz - xx - yy),
    1.4453057 * z * (xx - yy), -0.5900436 * x * (xx - 3.0 * yy));
  float l = 0.0;
  vec2 c = vec2(0.0);
  for (int k = 0; k < 15; k++) {
    float v = float((a[k / 5] >> uint(6 * (k % 5))) & 63u) - 32.0;
    l += B[k] * ((sl >> uint(k) & 1u) != 0u ? -v : v);
    for (int j = 0; j < 2; j++) {
      int q = k - 3 + 12 * j;
      float w = k < 3 ? float((a.w >> uint(5 * (k + 3 * j))) & 31u) - 16.0
                      : 2.0 * (float((b[q >> 3] >> uint(4 * (q & 7))) & 15u) - 8.0);
      c[j] += B[k] * ((sc >> uint(k + 15 * j) & 1u) != 0u ? -w : w);
    }
  }
  return (l + vec3(c.x, -0.5093697 * c.x - 0.1942078 * c.y, c.y)) / 32.0;
}
`;
export function sealedMesh({ seed, n, rows, splats, view, encoding }) {
  const tex = new THREE.DataTexture(view, 4096, rows, THREE.RGBAIntegerFormat, THREE.UnsignedIntType);
  tex.internalFormat = 'RGBA32UI';
  tex.onUpdate = () => { tex.image.data = null; };
  tex.needsUpdate = true;
  const cut = new dyno.DynoVec4({ value: new THREE.Vector4(0, 0, 1, 0) });
  const mesh = new SplatMesh({ packedSplats: new PackedSplats({ packedArray: splats, numSplats: n }),
    splatEncoding: encoding, enableLod: false, editable: false, raycastable: false });
  mesh.maxSh = 0;
  mesh.enableViewToObject = true;
  mesh.objectModifier = new dyno.Dyno({
    inTypes: { gsplat: dyno.Gsplat, view: 'usampler2D', eye: 'vec3', cut: 'vec4' },
    outTypes: { gsplat: dyno.Gsplat },
    inputs: { view: new dyno.DynoUsampler2D({ value: tex }), eye: mesh.context.viewToObject.translate, cut },
    globals: () => [GLSL],
    statements: ({ inputs, outputs }) => {
      const a = inputs.gsplat, b = outputs.gsplat;
      return [
        `${b} = ${a};`,
        `{`,
        `  uint h1 = saPcg(uint(${a}.index) ^ ${seed}u);`,
        `  uint h2 = saPcg(h1);`,
        `  uint h3 = saPcg(h2);`,
        `  uint h4 = saPcg(h3);`,
        `  uint cc = 1u + h1 % 47u;`,
        `  uint kc = 1u + h2 % 47u;`,
        `  uint ks = 1u + h3 % 5u;`,
        `  ${b}.center = saUnperm(saFlip(${a}.center, cc & 7u, 0.0, -1.0), cc >> 3u);`,
        `  ${b}.scales = saUnperm(${a}.scales, ks);`,
        `  vec3 d = ${b}.center - ${inputs.eye};`,
        `  ${b}.rgba.a *= smoothstep(0.88, 1.0, dot(d, ${inputs.cut}.xyz) / max(${inputs.cut}.w, 0.001));`,
        `  ${b}.rgba.rgb = max(saUnperm(saFlip(${a}.rgba.rgb, kc & 7u, ${(encoding.rgbMin + encoding.rgbMax).toFixed(6)}, -1.0), kc >> 3u)`,
        `    + saView(${inputs.view}, ${a}.index, normalize(d), saPcg(h4), h4), 0.0);`,
        `}`,
      ];
    },
  });
  const near = (d, far) => {
    if (Math.abs(far - cut.value.w) > 1e-6) mesh.updateVersion();
    cut.value.set(d.x, d.y, d.z, far);
  };
  return { mesh, near };
}
