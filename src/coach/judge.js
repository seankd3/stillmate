// Says in plain words what a move does. Stockfish supplies the scores and the moves that follow. Every sentence here is
// read off those moves, so the coach never says more than the board shows.
import { Chess } from 'chess.js';

export const NAMES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const WORTH = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const SIDES = { w: 'White', b: 'Black' };
export const GOOD = 0.05, MISTAKE = 0.1; // how much of the chance to win a move gives away

/** The chance to win from a score, as Lichess fits it to real games. */
export const chance = (score) => 1 / (1 + Math.exp(-0.00368208 * score));
const list = (words) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);
const pieces = (types) => {
  const n = {};
  for (const t of types) n[t] = (n[t] ?? 0) + 1;
  return list(Object.keys(n).sort((a, b) => WORTH[b] - WORTH[a]).map((t) => (n[t] > 1 ? `${['two', 'three', 'four'][n[t] - 2] ?? 'many'} ${NAMES[t]}s` : `a ${NAMES[t]}`)));
};
const total = (types) => types.reduce((sum, t) => sum + WORTH[t], 0);

function play(fen, line) {
  const chess = new Chess(fen), moves = [];
  for (const uci of line) {
    try { moves.push(chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })); } catch { break; }
  }
  return moves;
}

/** What `side` wins and loses along a line, up to where the trades are over. */
export function trades(moves, side) {
  const settled = [];
  let won = [], lost = [];
  // a line that starts trading later than this is a guess, not something the move did
  if (!moves.slice(0, 3).some((m) => m.captured || m.promotion)) return { length: 0, won, lost, net: 0 };
  for (const [i, m] of moves.slice(0, 8).entries()) {
    if (m.captured) m.color === side ? won = [...won, m.captured] : lost = [...lost, m.captured];
    if (m.promotion) m.color === side ? won = [...won, m.promotion] : lost = [...lost, m.promotion];
    // a line cut off in the middle of a trade says nothing
    if (moves[i + 1] && !moves[i + 1].captured && !m.san.includes('+')) settled.push({ length: i + 1, won, lost, net: total(won) - total(lost) });
  }
  // the shortest line that already shows most of it
  const end = settled.at(-1)?.net ?? 0;
  return (end && settled.find((s) => s.net / end >= 0.5 && s.net / end <= 1.5)) || { length: 0, won: [], lost: [], net: 0 };
}

const evenOut = ({ won, lost }) => {
  const mine = [...won], theirs = [];
  for (const t of lost) { const i = mine.indexOf(t); if (i < 0) theirs.push(t); else mine.splice(i, 1); }
  return { won: mine, lost: theirs };
};

/** The pieces worth saving that a piece on this square attacks. */
function targets(fen, square, by) {
  const chess = new Chess(fen), attacker = chess.get(square);
  return chess.board().flat().filter((p) => p && p.color !== by && p.square !== square && chess.attackers(p.square, by).includes(square)
    && (p.type === 'k' || WORTH[p.type] > WORTH[attacker.type] || (p.type !== 'p' && !chess.attackers(p.square, p.color).length)));
}

/**
 * @param {string} fen the position before the move
 * @param {string} san the move
 * @param {{score, mate, line}} before what the engine thinks of the position, for the player
 * @param {{score, mate, line}} after what it thinks once the move is played, for the opponent
 * @returns {{ grade, lost, say, show, arrows, better }} `show` is a line to play out: `from` 'after' the move, or 'before'
 *   it when the point is the move that was missed
 */
export function judge(fen, san, before, after) {
  const chess = new Chess(fen), side = chess.turn(), them = SIDES[side === 'w' ? 'b' : 'w'];
  const best = play(fen, before.line), better = best[0]?.san, move = chess.move(san), now = chess.fen();
  const over = chess.isGameOver();
  const score = chess.isCheckmate() ? 10000 : over ? 0 : -after.score;
  const lost = san === better ? 0 : Math.max(0, chance(before.score) - chance(score));
  const grade = lost < GOOD ? 'good' : lost < MISTAKE ? 'fair' : 'mistake';
  const gain = before.mate > 0 ? null : trades(best, side);
  const result = { grade, lost, better, chance: chance(score) };
  if (grade === 'good') {
    const news = praise(san, move, chess, gain, better);
    return { ...result, news, say: news ?? (san === better ? 'That’s the best move.' : 'Good move.') };
  }

  const reply = over ? [] : play(now, after.line), cost = trades(reply, side), swap = evenOut({ won: [...(move.captured ? [move.captured] : []), ...cost.won], lost: cost.lost });
  const net = total(swap.won) - total(swap.lost);
  const line = (length) => ({ from: 'after', line: reply.slice(0, length).map((m) => m.san) });
  const instead = (length) => ({ from: 'before', line: best.slice(0, length).map((m) => m.san) });
  const last = (moves) => { const m = moves.at(-1); return m ? [m.from + m.to] : []; };

  if (after.mate > 0 && after.mate <= 6 && !over) {
    const mate = reply.slice(0, after.mate * 2 - 1);
    return { ...result, say: after.mate === 1 ? `That lets ${them} checkmate you right away.` : `That lets ${them} force checkmate in ${after.mate} moves.`, show: line(mate.length), arrows: last(mate) };
  }
  if (before.mate > 0 && before.mate <= 5) {
    const mate = best.slice(0, before.mate * 2 - 1);
    return { ...result, say: before.mate === 1 ? 'You had checkmate in one move.' : `You had a forced checkmate in ${before.mate} moves.`, show: instead(mate.length), arrows: last(mate) };
  }
  if (net < 0 && swap.lost.length) {
    const first = reply[0], back = swap.won.length ? ` You only got ${pieces(swap.won)} for it.` : '';
    const show = line(cost.length), arrows = last(reply.slice(0, cost.length));
    if (first.captured && first.to === move.to) return { ...result, say: `${them}’s ${NAMES[first.piece]} takes your ${NAMES[first.captured]}.${cost.length === 1 ? back || ' You get nothing back.' : ` When the trades are over, you have lost ${pieces(swap.lost)}${swap.won.length ? ` for ${pieces(swap.won)}` : ''}.`}`, show, arrows };
    if (first.captured) return { ...result, say: `Now ${them}’s ${NAMES[first.piece]} can take your ${NAMES[first.captured]} on ${first.to}. You lose ${pieces(swap.lost)}${swap.won.length ? ` for ${pieces(swap.won)}` : ''}.`, show, arrows };
    const hit = targets(first.after, first.to, first.color);
    if (hit.length > 1) return { ...result, say: `${them}’s ${NAMES[first.piece]} lands on ${first.to} and attacks your ${list(hit.map((p) => NAMES[p.type]))} at the same time. You lose ${pieces(swap.lost)}${swap.won.length ? ` for ${pieces(swap.won)}` : ''}.`, show, arrows: hit.map((p) => first.to + p.square) };
    return { ...result, say: `After ${first.san}, you lose ${pieces(swap.lost)}${swap.won.length ? ` for ${pieces(swap.won)}` : ''}.`, show, arrows };
  }
  if (gain?.net > 0 && gain.net > net) {
    const prize = evenOut(gain);
    return { ...result, say: `You had a chance here. ${better} wins ${pieces(prize.won)}${prize.lost.length ? ` for ${pieces(prize.lost)}` : ''}.`, show: instead(gain.length), arrows: last(best.slice(0, gain.length)) };
  }
  const chaser = reply[0], hit = chaser && targets(chaser.after, chaser.to, chaser.color).find((p) => p.square === move.to);
  if (hit) return { ...result, say: `${them}’s ${NAMES[chaser.piece]} attacks your ${NAMES[hit.type]}, and it has to move again. You lose time.`, show: line(1), arrows: [chaser.to + hit.square] };
  return { ...result, say: `${fault(fen, move)} ${purpose(best[0])}`, show: instead(1), arrows: last(best.slice(0, 1)) };
}

/** What a quiet move fails to do. */
function fault(fen, move) {
  const { piece, from, to, color, captured } = move, rank = color === 'w' ? '1' : '8', name = NAMES[piece];
  const home = { n: ['b', 'g'], b: ['c', 'f'], q: ['d'], r: ['a', 'h'] }[piece]?.map((f) => f + rank) ?? [];
  if (captured || fen.split(' ')[5] > 12) return 'That doesn’t do enough.';
  if (piece === 'k' && /[KQ]/.test(fen.split(' ')[2].replace(color === 'w' ? /[kq]/g : /[KQ]/g, '').toUpperCase())) return 'Your king moved, so it can’t castle any more.';
  if (home.includes(to)) return `That puts your ${name} back where it started, and you lose time.`;
  if (piece === 'n' && /[ah]/.test(to)) return 'At the edge of the board, a knight reaches fewer squares.';
  if (piece === 'p' && /f/.test(from)) return 'Moving that pawn opens a path to your king.';
  if (piece === 'p' && /[abgh]/.test(from)) return 'That pawn is far from the middle, so it doesn’t help much yet.';
  if (piece === 'q') return 'Your queen moved before your other pieces were out.';
  if (home.length && !home.includes(from)) return `You moved the same ${name} again. Your other pieces are still waiting.`;
  return 'That doesn’t do enough.';
}

/** What a better move does, in one sentence. */
function purpose(move) {
  const { san, piece, from, to, color, captured, after } = move, name = NAMES[piece], rank = color === 'w' ? '1' : '8';
  if (captured) return `${san} was better. It takes a ${NAMES[captured]}.`;
  if (move.isKingsideCastle() || move.isQueensideCastle()) return 'Castling was better. It gets your king safe.';
  const [hit] = targets(after, to, color);
  if (hit && hit.type !== 'k') return `${san} was better. It attacks the ${NAMES[hit.type]} on ${hit.square}.`;
  if (piece === 'p' && /^[de][45]$/.test(to)) return `${san} was better. It takes space in the middle.`;
  if ('nb'.includes(piece) && from[1] === rank) return `${san} was better. It brings out a ${name}.`;
  return `${san} was better.`;
}

/** Something worth saying about a good move, if there is anything. */
function praise(san, move, chess, gain, better) {
  if (chess.isCheckmate()) return 'Checkmate!';
  if (san === better && gain?.net > 0) { const { won, lost } = evenOut(gain); if (won.length) return `That wins ${pieces(won)}${lost.length ? ` for ${pieces(lost)}` : ''}.`; }
  if (move.isKingsideCastle() || move.isQueensideCastle()) return 'Your king is safe.';
  return null;
}

/** Judges moves with an engine, and remembers what it worked out. */
export class Judge {
  #known = new Map();
  /** @param engine anything with `analyse(fen, limits)` */
  constructor(engine, limits) { Object.assign(this, { engine, limits }); }

  look(fen) {
    if (!this.#known.has(fen)) this.#known.set(fen, new Chess(fen).isGameOver() ? Promise.resolve({ score: 0, line: [] }) : this.engine.analyse(fen, this.limits));
    return this.#known.get(fen);
  }
  async move(fen, san) {
    const chess = new Chess(fen);
    chess.move(san);
    const [before, after] = await Promise.all([this.look(fen), this.look(chess.fen())]);
    return judge(fen, san, before, after);
  }
}
