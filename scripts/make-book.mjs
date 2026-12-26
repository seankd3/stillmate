// Counts what real people play in the opening, from a month of Lichess games (CC0), and writes public/people.json.
//   curl -s https://database.lichess.org/standard/lichess_db_standard_rated_2026-11.pgn.zst | zstd -dc |
//     LC_ALL=C grep -E '^\[(Event|WhiteElo|BlackElo) |^1\. ' | cut -c1-1100 | node scripts/make-book.mjs 20
// It reads for that many minutes and keeps every move seen at least 60 times, or as many as the second number says.
// Each position maps to its moves for every band of players in src/coach/people.js. Bullet games are left out.
import { createInterface } from 'node:readline';
import { writeFileSync } from 'node:fs';
import { Chess } from 'chess.js';
import { BANDS, keyOf } from '../src/coach/people.js';

const END = Date.now() + (Number(process.argv[2]) || 1) * 60000, PLIES = 16, KEEP = Number(process.argv[3]) || 60;
const node = () => ({ n: BANDS.map(() => 0), next: new Map() });
const root = node();
let games = 0, white = 0, black = 0, bullet = false;

for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  if (line[0] === '[') {
    if (line.startsWith('[Event ')) bullet = /bullet/i.test(line);
    else if (line.startsWith('[WhiteElo ')) white = +line.slice(11, -2);
    else if (line.startsWith('[BlackElo ')) black = +line.slice(11, -2);
    continue;
  }
  if (!line.startsWith('1. ') || bullet || !white || !black) continue;
  const band = BANDS.findIndex((b) => (white + black) / 2 < b.under);
  const sans = line.replace(/\{[^}]*\}?/g, '').replace(/\d+\.+|[?!]/g, '').split(' ').filter(Boolean).slice(0, PLIES);
  let at = root;
  at.n[band]++;
  for (const san of sans) {
    if (!/^[a-hKQRBNO]/.test(san)) break;
    let next = at.next.get(san);
    if (!next) at.next.set(san, next = node());
    next.n[band]++;
    at = next;
  }
  if (++games % 1000 === 0 && Date.now() > END) break;
}

// different move orders reach the same position, so they are added up there
const book = {}, chess = new Chess();
(function walk(at) {
  const key = keyOf(chess.fen()), moves = book[key] ??= {};
  for (const [san, next] of at.next) {
    const total = next.n.reduce((a, b) => a + b);
    if (total < 8) continue;
    try { chess.move(san); } catch { continue; }
    next.n.forEach((n, i) => { (moves[san] ??= BANDS.map(() => 0))[i] += n; });
    walk(next);
    chess.undo();
  }
})(root);
for (const [key, moves] of Object.entries(book)) {
  for (const [san, n] of Object.entries(moves)) if (n.reduce((a, b) => a + b) < KEEP) delete moves[san];
  if (!Object.keys(moves).length) delete book[key]; else book[key] = Object.entries(moves).map(([san, n]) => [san, ...n].join(' ')).join('|');
}
writeFileSync('public/people.json', JSON.stringify({ games, book }));
console.error(`${games} games, ${Object.keys(book).length} positions`);
process.exit(0);
