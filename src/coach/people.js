// What real people play in the opening, counted from Lichess games by scripts/make-book.mjs.
export const BANDS = [
  { name: 'New players', under: 1200, level: 0 },
  { name: 'Club players', under: 1700, level: 1 },
  { name: 'Strong players', under: Infinity, level: 2 },
];
const ENOUGH = 20; // fewer games than this say nothing about what people play

/** A short name for a position. Move counters are left out, so every move order gets the same one. */
export function keyOf(fen) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (const c of fen.split(' ').slice(0, 4).join(' ')) {
    a = Math.imul(a ^ c.charCodeAt(0), 2654435761);
    b = Math.imul(b ^ c.charCodeAt(0), 1597334677);
  }
  return ((a ^ (a >>> 15)) >>> 0).toString(36) + ((b ^ (b >>> 13)) >>> 0).toString(36);
}

export class People {
  constructor({ games, book }) { this.games = games; this.book = book; }
  static load = async () => new People(await (await fetch('./people.json')).json());

  /** @returns {Array<{san: string, share: number}>} most common first. Empty when too few people have been here. */
  moves(fen, band) {
    const rows = (this.book[keyOf(fen)] ?? '').split('|').filter(Boolean).map((r) => r.split(' ')).map(([san, ...n]) => ({ san, n: +n[band] }));
    const total = rows.reduce((sum, r) => sum + r.n, 0);
    return total < ENOUGH ? [] : rows.filter((r) => r.n).map((r) => ({ san: r.san, share: r.n / total })).sort((x, y) => y.share - x.share);
  }

  /** One of those moves, picked as often as people pick it. */
  pick(fen, band, random = Math.random()) {
    for (const m of this.moves(fen, band)) if ((random -= m.share) < 0) return m;
    return null;
  }
}
