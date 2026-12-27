// Lays the words over the drawn frames. One canvas, one frame at a time.
import '@fontsource-variable/newsreader/opsz.css';
import { mix } from '../../src/sound.js';
import { FADE, FPS, length, plan } from './timing.js';

const films = import.meta.glob('../../films/*.js', { eager: true, import: 'default' });
const canvas = document.body.appendChild(document.createElement('canvas')), g = canvas.getContext('2d', { alpha: false });
const smooth = (k) => { const t = Math.min(1, Math.max(0, k)); return t * t * (3 - 2 * t); };
const cache = new Map();
/** Pictures by name. Only the last few are kept, since each is 8 MB once it's open. */
async function picture(s, n) {
  const name = `${String(s.i).padStart(2, '0')}-${n >= s.motion ? 'held' : String(n).padStart(3, '0')}.png`;
  if (!cache.has(name)) {
    cache.set(name, (async () => { const i = new Image(); i.src = `/frames/${name}`; await i.decode(); return i; })());
    if (cache.size > 6) cache.delete(cache.keys().next().value);
  }
  return cache.get(name);
}
/** Breaks a line in as few rows as fit, and as even as they can be. */
function lines(text, width) {
  const rows = wrap(text, width);
  let least = width;
  while (wrap(text, least - 8).length === rows.length && wrap(text, least - 8).every((r) => g.measureText(r).width <= least - 8)) least -= 8;
  return wrap(text, least);
}
function wrap(text, width) {
  const out = [''];
  for (const word of text.split(' ')) {
    const next = `${out.at(-1)} ${word}`.trim();
    if (g.measureText(next).width <= width) out[out.length - 1] = next; else out.push(word);
  }
  return out;
}

const sheets = new Map();
/** A canvas by name, and what is drawn on it. */
function sheet(name, w, h, paint) {
  const c = sheets.get(name) ?? Object.assign(document.createElement('canvas'), { width: w, height: h }), x = c.getContext('2d', { willReadFrequently: w < 1000 });
  sheets.set(name, c);
  x.globalCompositeOperation = 'source-over';
  x.clearRect(0, 0, w, h);
  paint(x, w, h);
  return c;
}
/** Spreads each value to its neighbours up to `r` away. */
function widen(values, width, r) {
  for (const step of [1, width]) {
    const from = values.slice();
    for (let d = 1; d <= r; d++) {
      const by = d * step;
      for (let i = by; i < values.length; i++) if (from[i - by] > values[i]) values[i] = from[i - by];
      for (let i = values.length - by - 1; i >= 0; i--) if (from[i + by] > values[i]) values[i] = from[i + by];
    }
  }
  return values;
}
/**
 * A frame in which only a piece moves. Each part of it looks like the still picture before the move, or the one after, or
 * neither. The first two are far cleaner, so only what is truly in between comes from the frame itself.
 */
function steady(frame, before, after) {
  const w = canvas.width, h = canvas.height, sw = w >> 2, sh = h >> 2;
  const [f, b, a] = [frame, before, after].map((image, i) => sheet(`small${i}`, sw, sh, (x) => x.drawImage(image, 0, 0, sw, sh)).getContext('2d').getImageData(0, 0, sw, sh).data);
  const cells = sw * sh, news = new Float32Array(cells), moves = new Float32Array(cells);
  const mask = (weights) => { const m = new ImageData(sw, sh); for (let i = 0; i < cells; i++) m.data[i * 4 + 3] = 255 * weights[i]; return m; };
  for (let i = 0; i < cells; i++) {
    let was = 0, will = 0;
    for (let c = i * 4; c < i * 4 + 3; c++) { was += Math.abs(f[c] - b[c]); will += Math.abs(f[c] - a[c]); }
    news[i] = smooth((was - will) / 16);
  }
  widen(news, sw, 1);
  // wherever the two still pictures together don't give what this frame shows, something is on its way
  for (let i = 0; i < cells; i++) {
    let off = 0;
    for (let c = i * 4; c < i * 4 + 3; c++) off += Math.abs(f[c] - b[c] - (a[c] - b[c]) * news[i]);
    moves[i] = smooth((off - 20) / 16);
  }
  widen(moves, sw, 3);
  const isNew = mask(news), isMoving = mask(moves);
  const masked = (name, image, mask, spread) => sheet(name, w, h, (x) => {
    const small = sheet(`${name} mask`, sw, sh, (m) => m.putImageData(mask, 0, 0));
    x.filter = `blur(${spread}px)`;
    x.drawImage(small, 0, 0, w, h);
    x.filter = 'none';
    x.globalCompositeOperation = 'source-in';
    x.drawImage(image, 0, 0, w, h);
  });
  return sheet('steady', w, h, (x) => {
    x.drawImage(before, 0, 0, w, h);
    x.drawImage(masked('new', after, isNew, 2), 0, 0);
    x.drawImage(masked('moving', frame, isMoving, 4), 0, 0);
  });
}

window.cut = {
  async open(id, w, h) {
    this.shots = plan(films[`../../films/${id}.js`]);
    canvas.width = w; canvas.height = h;
    await document.fonts.load('400 90px "Newsreader Variable"');
    return length(this.shots);
  },
  /** The words sit above the board, clear of the buttons and titles that apps lay over the edges. */
  words(s, alpha, rise) {
    const { width: w, height: h } = canvas, size = w * (s.big ? 0.125 : 0.108);
    g.textAlign = 'center';
    g.font = `400 ${size}px "Newsreader Variable"`;
    g.letterSpacing = `${-size * 0.015}px`;
    const rows = lines(s.text, w * 0.8), step = size * 1.06;
    g.globalAlpha = alpha;
    g.fillStyle = '#f3ebdc';
    g.shadowColor = '#000a'; g.shadowBlur = size * 0.35;
    rows.forEach((row, i) => g.fillText(row, w / 2, h * 0.187 + size * 0.3 + (i - (rows.length - 1) / 2) * step + rise * size * 0.18));
    g.shadowBlur = 0;
    g.globalAlpha = 0.62;
    g.font = `400 ${w * 0.04}px "Newsreader Variable"`;
    g.letterSpacing = '0px';
    g.fillText('chesslop', w / 2, h * 0.09);
    g.globalAlpha = 1;
  },
  /** Returns nothing when the picture is the same as the one before. */
  async frame(f) {
    const { width: w, height: h } = canvas, i = this.shots.findLastIndex((s) => s.start <= f), s = this.shots[i], was = this.shots[i - 1];
    const n = f - s.start, fade = FADE * FPS;
    const calm = n > s.motion + fade && n > 11 && s.motion + s.hold - n > 8;
    if (calm && this.calm === i) return null;
    this.calm = calm ? i : null;
    const drawn = async (n) => (n < s.motion ? steady(await picture(s, n), await picture(was, was.motion), await picture(s, s.motion)) : picture(s, n));
    const lay = (image, alpha) => { g.globalAlpha = alpha; g.drawImage(image, 0, 0, w, h); g.globalAlpha = 1; };
    // the still picture is cleaner than the moving ones, so it comes in gently. So does a cut
    const still = n - s.motion;
    if (still >= 0 && still < fade && s.motion) lay(await drawn(s.motion - 1), 1);
    else if (was && n < fade) lay(await picture(was, was.motion), 1);
    lay(await drawn(n), still >= 0 && (s.motion || was) ? smooth((still + 1) / fade) : was && !s.motion ? smooth((n + 1) / fade) : was ? smooth((n + 1) / 5) : 1);
    const shade = g.createLinearGradient(0, 0, 0, h * 0.36);
    shade.addColorStop(0, '#0e0a07f0'); shade.addColorStop(0.6, '#0e0a07c8'); shade.addColorStop(1, '#0e0a0700');
    g.fillStyle = shade;
    g.fillRect(0, 0, w, h * 0.36);
    const came = smooth((n + 1) / 10), total = s.motion + s.hold, going = smooth((total - n) / 7);
    this.words(s, Math.min(came, going), 1 - came);
    return canvas.toDataURL('image/jpeg', 0.95);
  },
  async sound() {
    const landings = this.shots.filter((s) => s.play).map((s) => ({ at: (s.start + s.landed * FPS) / FPS, type: s.piece, taken: s.took }));
    const samples = await mix(landings, length(this.shots) / FPS), bytes = new Uint8Array(new Float32Array(samples).buffer);
    let text = '';
    for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
    return btoa(text);
  },
};
window.ready = true;
