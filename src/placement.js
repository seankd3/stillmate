// Where every physical piece belongs, worked out from the moves played.
// Undo, redo and loading a saved game all ask the same question, so none of them needs code of its own.
const BACK = 'rnbqkbnr';
export const SPARES = ['q', 'q', 'r', 'b', 'n'];

/** Every piece in the box: id, colour, type and starting square. Spares wait for promotions. */
export function pieceSet() {
  const set = [];
  for (const color of ['w', 'b']) {
    for (let f = 0; f < 8; f++) {
      const file = 'abcdefgh'[f];
      set.push({ id: `${color}${file}1`, color, type: BACK[f], square: file + (color === 'w' ? 1 : 8) });
      set.push({ id: `${color}${file}2`, color, type: 'p', square: file + (color === 'w' ? 2 : 7) });
    }
    SPARES.forEach((type, i) => set.push({ id: `${color}spare${i}`, color, type, square: null }));
  }
  return set;
}

/**
 * @param {Array} moves verbose chess.js moves
 * @returns {Map<string, {square?: string, tray?: number, stored?: true}>} by piece id. `tray` is the place in the row of
 *   captured pieces. `extra` lists promotions the box had no spare for.
 */
export function placePieces(set, moves) {
  const at = new Map(), places = new Map(), taken = { w: 0, b: 0 };
  const spares = [];
  const extra = [];
  for (const p of set) {
    if (p.square) { at.set(p.square, p.id); places.set(p.id, { square: p.square }); }
    else { spares.push(p); places.set(p.id, { stored: true }); }
  }
  const put = (id, square) => { at.set(square, id); places.set(id, { square }); };
  for (const m of moves) {
    const id = at.get(m.from);
    at.delete(m.from);
    if (m.captured) {
      const square = m.flags.includes('e') ? m.to[0] + m.from[1] : m.to;
      places.set(at.get(square), { tray: taken[m.color === 'w' ? 'b' : 'w']++ });
      at.delete(square);
    }
    if (m.promotion) {
      places.set(id, { stored: true });
      let i = spares.findIndex((p) => p.color === m.color && p.type === m.promotion);
      if (i < 0) {
        extra.push({ id: `${m.color}extra${extra.length}${m.promotion}`, color: m.color, type: m.promotion, square: null });
        put(extra.at(-1).id, m.to);
      } else put(spares.splice(i, 1)[0].id, m.to);
    } else put(id, m.to);
    if (m.flags.includes('k') || m.flags.includes('q')) {
      const rank = m.from[1], [from, to] = m.flags.includes('k') ? ['h', 'f'] : ['a', 'd'];
      const rook = at.get(from + rank);
      at.delete(from + rank);
      put(rook, to + rank);
    }
  }
  return { places, at, extra };
}
