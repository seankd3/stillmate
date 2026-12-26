// Room photos hold far brighter light than an ordinary picture can. Each is stored as two WebP pictures: `-light` says how
// bright each area is, in stops, and the main one holds the detail relative to that. Together they are a tenth of the
// size of the original.
import { DataTexture, DataUtils, HalfFloatType, LinearFilter, LinearSRGBColorSpace, RGBAFormat } from 'three';

export const STOPS = [-14, 18];

/** Brightness of each area, blended smoothly, one row of the full picture at a time. */
export function toScale(light, w, h, W, H) {
  const row = new Float32Array(W);
  const span = (STOPS[1] - STOPS[0]) / 255;
  return (y) => {
    const v = Math.min(h - 1, Math.max(0, (y + 0.5) * h / H - 0.5)), y0 = Math.floor(v), fy = v - y0;
    const a = y0 * w, b = Math.min(h - 1, y0 + 1) * w;
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) * w / W - 0.5 + w, x0 = Math.floor(u), fx = u - x0, l = x0 % w, r = (x0 + 1) % w;
      const top = light[a + l] * (1 - fx) + light[a + r] * fx, low = light[b + l] * (1 - fx) + light[b + r] * fx;
      row[x] = 2 ** (STOPS[0] + span * (top * (1 - fy) + low * fy));
    }
    return row;
  };
}

async function pixels(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Could not load the room (${r.status})`);
  const bitmap = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none' });
  const { width, height } = bitmap;
  const context = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true });
  context.drawImage(bitmap, 0, 0);
  bitmap.close();
  return context.getImageData(0, 0, width, height);
}

/** @returns {Promise<DataTexture>} the room at its real brightness, as half floats */
export async function loadRoom(url) {
  const [detail, area] = await Promise.all([pixels(`${url}.webp`), pixels(`${url}-light.webp`)]);
  const { width: W, height: H } = detail;
  const light = new Uint8Array(area.width * area.height);
  for (let i = 0; i < light.length; i++) light[i] = area.data[i * 4];
  const scale = toScale(light, area.width, area.height, W, H);
  const linear = Float32Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  const out = new Uint16Array(W * H * 4);
  const half = (v) => DataUtils.toHalfFloat(Math.min(65504, v));
  const one = half(1);
  for (let y = 0; y < H; y++) {
    const row = scale(y);
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      for (let c = 0; c < 3; c++) out[i + c] = half(linear[detail.data[i + c]] * row[x]);
      out[i + 3] = one;
    }
  }
  const texture = new DataTexture(out, W, H, RGBAFormat, HalfFloatType);
  Object.assign(texture, { colorSpace: LinearSRGBColorSpace, minFilter: LinearFilter, magFilter: LinearFilter, flipY: true, needsUpdate: true });
  return texture;
}
