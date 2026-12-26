// Finds the opening mistakes a player keeps making, from their own games.
import { Chess } from 'chess.js';
import { MISTAKE } from './judge.js';
import { keyOf } from './people.js';

const MOVES = 12; // how far into each game to look

/** @returns {Array<{white: string, black: string, result: 'w'|'b'|null, sans: string[]}>} games from the usual start */
export function readPgn(text) {
  return text.replace(/\r/g, '').split(/\n\s*\n(?=\s*\[)/).flatMap((game) => {
    const tag = (name) => game.match(new RegExp(`\\[${name} "([^"]*)"`))?.[1] ?? '';
    if (tag('FEN') || !/^(standard|)$/i.test(tag('Variant'))) return [];
    let moves = game.replace(/^\s*\[.*$/gm, '').replace(/\{[^}]*\}/g, '');
    for (let was; was !== moves;) { was = moves; moves = moves.replace(/\([^()]*\)/g, ''); }
    const sans = moves.replace(/\$\d+|\d+\.+|[?!]/g, ' ').split(/\s+/).filter((m) => /^[a-hKQRBNO]/.test(m));
    return sans.length ? [{ white: tag('White'), black: tag('Black'), result: { '1-0': 'w', '0-1': 'b' }[tag('Result')] ?? null, sans }] : [];
  });
}
export const readLichess = (text) => text.split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((g) => g.variant === 'standard' && g.moves && !g.initialFen)
  .map((g) => ({ white: g.players.white.user?.name ?? '', black: g.players.black.user?.name ?? '', result: { white: 'w', black: 'b' }[g.winner] ?? null, sans: g.moves.split(' ') }));

/** Whoever is in most of the games. */
export function owner(games) {
  const n = new Map();
  for (const g of games) for (const name of [g.white, g.black]) if (name) n.set(name.toLowerCase(), (n.get(name.toLowerCase()) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0];
}

/** Every opening move this player made, with how often they made it. */
export function habits(games, name) {
  const found = new Map(), castled = { yes: { games: 0, won: 0 }, no: { games: 0, won: 0 } };
  let read = 0;
  for (const g of games) {
    const side = g.white.toLowerCase() === name.toLowerCase() ? 'w' : g.black.toLowerCase() === name.toLowerCase() ? 'b' : null;
    if (!side) continue;
    read++;
    const chess = new Chess();
    let safe = false;
    for (const [i, san] of g.sans.entries()) {
      if (i >= MOVES * 2) break;
      const fen = chess.fen(), before = i % 2 === (side === 'w' ? 0 : 1) ? g.sans.slice(0, i) : null;
      let move;
      try { move = chess.move(san); } catch { break; }
      if (!before) continue;
      safe ||= move.isKingsideCastle() || move.isQueensideCastle();
      const id = `${keyOf(fen)} ${move.san}`;
      if (!found.has(id)) found.set(id, { fen, before, san: move.san, side, count: 0 });
      found.get(id).count++;
    }
    if (g.sans.length < MOVES * 2) continue; // too short to say
    const pile = castled[safe ? 'yes' : 'no'];
    pile.games++;
    if (g.result === side) pile.won++;
  }
  return { read, castled, moves: [...found.values()] };
}

/**
 * The mistakes that cost the most over all the games, worst first. Moves made more than once are always checked. The ones
 * made once wait their turn, earliest in the game first, until `ms` runs out.
 */
export async function leaks(moves, quick, careful, { most = 5, hands = 3, ms = 20000, onProgress = () => {} } = {}) {
  const queue = [...moves].sort((a, b) => b.count - a.count || a.before.length - b.before.length), judged = [], start = performance.now();
  const late = () => (performance.now() - start) / ms;
  await Promise.all(Array.from({ length: hands }, async () => {
    for (let m; (m = queue[0]) && (m.count > 1 || late() < 1);) {
      queue.shift();
      judged.push({ ...m, said: await quick.move(m.fen, m.san) });
      onProgress(Math.min(1, Math.max(judged.length / moves.length, late())));
    }
  }));
  const cost = (m) => m.count * m.said.lost;
  const worst = judged.filter((m) => m.said.lost >= MISTAKE).sort((a, b) => cost(b) - cost(a)).slice(0, most * 2);
  // a quick look can be wrong, so the ones worth showing get a careful one
  for (const m of worst) m.said = await careful.move(m.fen, m.san);
  return worst.filter((m) => m.said.lost >= MISTAKE).sort((a, b) => cost(b) - cost(a)).slice(0, most);
}
