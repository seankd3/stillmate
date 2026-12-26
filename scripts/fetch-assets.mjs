// Downloads the CC0 scanned models and rooms from Poly Haven into public/assets.
import { mkdir, writeFile, readFile, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
const OUT = new URL('../public/assets/', import.meta.url).pathname;
const UA = { headers: { 'User-Agent': 'marble-chess-asset-fetch/1.0' } };
// [colour maps, surface maps]: detail goes where the camera looks closely
const MODELS = {
  chess_set: ['4k', '2k'], round_wooden_table_01: ['4k', '2k'], dining_chair_02: ['1k', '1k'], brass_candleholders: ['1k', '1k'],
  vintage_pocket_watch: ['1k', '1k'], tea_set_01: ['1k', '1k'], book_encyclopedia_set_01: ['1k', '1k'],
};
const SHARP = /chess_set_board_nor/; // the board fills the view and its engraved line needs the finest relief
const HDRIS = { lythwood_lounge: '4k', fireplace: '4k', aft_lounge: '4k', anniversary_lounge: '4k' };
const md5 = (b) => createHash('md5').update(b).digest('hex');
async function get(file, path) {
  const dest = join(OUT, path);
  if (await stat(dest).catch(() => null) && md5(await readFile(dest)) === file.md5) return;
  const r = await fetch(file.url, UA);
  if (!r.ok) throw new Error(`${r.status} ${file.url}`);
  const b = Buffer.from(await r.arrayBuffer());
  if (md5(b) !== file.md5) throw new Error(`checksum mismatch ${path}`);
  await mkdir(dirname(dest), { recursive: true });
  await writeFile(dest, b);
  console.log(path, (b.length / 1e6).toFixed(1) + 'MB');
}
const files = async (id) => (await fetch(`https://api.polyhaven.com/files/${id}`, UA)).json();
for (const [id, [colour, surface]] of Object.entries(MODELS)) {
  const { gltf } = await files(id);
  const g = gltf[colour].gltf;
  await get(g, `${id}/model.gltf`);
  const low = Object.entries(gltf[surface].gltf.include);
  await Promise.all(Object.entries(g.include).map(([p, f]) => {
    // the glTF names files by resolution, so a smaller map is saved under the name it asks for
    const smaller = !/_diff_/.test(p) && !SHARP.test(p) && low.find(([q]) => q === p.replace(`_${colour}.`, `_${surface}.`));
    return get(smaller ? smaller[1] : f, `${id}/${p}`);
  }));
}
for (const [id, res] of Object.entries(HDRIS)) await get((await files(id)).hdri[res].hdr, `hdri/${id}.hdr`);
