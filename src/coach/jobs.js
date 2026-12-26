// The three jobs of an opening, read off the moves played.
const HOME = { w: ['b1', 'g1', 'c1', 'f1'], b: ['b8', 'g8', 'c8', 'f8'] };

/** @param {Array} moves verbose chess.js moves */
export function jobs(moves, side) {
  const mine = moves.filter((m) => m.color === side);
  const out = HOME[side].filter((s) => moves.some((m) => m.from === s && m.color === side) || moves.some((m) => m.to === s && m.captured && m.color !== side)).length;
  return {
    middle: mine.some((m) => m.piece === 'p' && /^[de][45]$/.test(m.to)),
    pieces: out,
    king: mine.some((m) => m.isKingsideCastle() || m.isQueensideCastle()),
  };
}
export const finished = (j) => j.middle && j.pieces >= 3 && j.king;
