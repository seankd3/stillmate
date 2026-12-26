// Makes public/scans, which is committed, so this only needs to run again when the table changes.
// Downloads CC0 scans and rooms from Poly Haven into .cache, keeps only what is on the table, and packs it for the web.
import { mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, textureCompress } from '@gltf-transform/functions';
import { FloatType } from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { STOPS, toScale } from '../src/room.js';

const CACHE = fileURLToPath(new URL('../.cache/', import.meta.url));
const OUT = fileURLToPath(new URL('../public/scans/', import.meta.url));
const UA = { headers: { 'User-Agent': 'stillmate-asset-fetch/1.0' } };
// colour maps, surface maps, and the parts that are on the table: detail goes where the camera looks closely
const MODELS = {
  chess_set: ['4k', '2k', /^board$|_(king|queen)_|_01$/],
  round_wooden_table_01: ['4k', '2k'],
  dining_chair_02: ['1k', '1k'],
  brass_candleholders: ['1k', '1k', /holder_02$/],
  vintage_pocket_watch: ['1k', '1k'],
  tea_set_01: ['1k', '1k', /saucer_circular_03|cup_small_01/],
  book_encyclopedia_set_01: ['1k', '1k', /book(01|13)$/],
};
const SHARP = /(board|table_01)_diff/; // the two surfaces that fill the view keep 4k colour
const ROOMS = ['lythwood_lounge', 'fireplace', 'aft_lounge', 'anniversary_lounge'];

const md5 = (b) => createHash('md5').update(b).digest('hex');
async function get(file, path) {
  const dest = join(CACHE, path);
  const have = await readFile(dest).catch(() => null);
  if (have && md5(have) === file.md5) return have;
  const r = await fetch(file.url, UA);
  if (!r.ok) throw new Error(`${r.status} ${file.url}`);
  const b = Buffer.from(await r.arrayBuffer());
  if (md5(b) !== file.md5) throw new Error(`checksum mismatch ${path}`);
  await mkdir(dirname(dest), { recursive: true });
  await writeFile(dest, b);
  return b;
}
const files = async (id) => (await fetch(`https://api.polyhaven.com/files/${id}`, UA)).json();

async function model(id, [colour, surface, keep = /./]) {
  const { gltf } = await files(id);
  await get(gltf[colour].gltf, `${id}/model.gltf`);
  const low = Object.entries(gltf[surface].gltf.include);
  await Promise.all(Object.entries(gltf[colour].gltf.include).map(([p, f]) => {
    // the glTF names files by resolution, so a smaller map is saved under the name it asks for
    const smaller = !SHARP.test(p) && low.find(([q]) => q === p.replace(`_${colour}.`, `_${surface}.`));
    return get(smaller ? smaller[1] : f, `${id}/${p}`);
  }));
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const doc = await io.read(join(CACHE, id, 'model.gltf'));
  for (const node of doc.getRoot().listNodes()) if (!keep.test(node.getName())) node.dispose();
  await doc.transform(prune({ keepAttributes: true, keepSolidTextures: true }), textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 90 }));
  await mkdir(join(OUT, id), { recursive: true });
  await io.write(join(OUT, id, 'model.gltf'), doc);
}

/** A room as two WebP pictures: a small one of how bright each area is, and a sharp one divided by it. See src/room.js. */
async function room(id) {
  const { data, width: W, height: H } = new HDRLoader().setDataType(FloatType).parse(new Uint8Array(await get((await files(id)).hdri['4k'].hdr, `hdri/${id}.hdr`)).buffer);
  const B = 4, w = W / B, h = H / B;
  const peak = new Float32Array(w * h);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4, j = Math.floor(y / B) * w + Math.floor(x / B);
    peak[j] = Math.max(peak[j], data[i], data[i + 1], data[i + 2]);
  }
  const light = Buffer.alloc(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let m = 1e-6;
    // covers the neighbours too, so blending between areas never falls below a pixel's own brightness
    for (let v = -1; v < 2; v++) for (let u = -1; u < 2; u++) m = Math.max(m, peak[Math.min(h - 1, Math.max(0, y + v)) * w + (x + u + w) % w]);
    light[y * w + x] = Math.min(255, Math.max(0, Math.ceil((Math.log2(m) - STOPS[0]) / (STOPS[1] - STOPS[0]) * 255)));
  }
  const scale = toScale(light, w, h, W, H);
  const detail = Buffer.alloc(W * H * 3);
  const srgb = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
  for (let y = 0; y < H; y++) {
    const row = scale(y);
    for (let x = 0; x < W; x++) for (let c = 0; c < 3; c++) detail[(y * W + x) * 3 + c] = Math.round(255 * srgb(Math.min(1, data[(y * W + x) * 4 + c] / row[x])));
  }
  await mkdir(join(OUT, 'rooms'), { recursive: true });
  await sharp(light, { raw: { width: w, height: h, channels: 1 } }).webp({ lossless: true }).toFile(join(OUT, 'rooms', `${id}-light.webp`));
  await sharp(detail, { raw: { width: W, height: H, channels: 3 } }).webp({ quality: 92, smartSubsample: true }).toFile(join(OUT, 'rooms', `${id}.webp`));
}

// node scripts/fetch-assets.mjs [id...] packs only those
const wanted = process.argv.slice(2);
if (!wanted.length) await rm(OUT, { recursive: true, force: true });
const pick = (ids) => ids.filter((id) => !wanted.length || wanted.includes(id));
await Promise.all(pick(Object.keys(MODELS)).map((id) => model(id, MODELS[id])));
for (const id of pick(ROOMS)) await room(id);
