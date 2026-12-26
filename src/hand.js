// Choosing a piece and where it goes. The same rules serve every board: click then click, or drag.
export class Hand {
  /** @param {{ changed: () => void, play: (move: object, dragged: boolean) => void }} on */
  constructor(on) { this.on = on; this.moves = []; this.selected = null; this.over = null; }

  /** @param {Array} moves the verbose chess.js moves the learner may make now. None means hands off. */
  allow(moves) { this.moves = moves; this.choose(null); }

  legal = (square) => Boolean(square) && this.targets.some((m) => m.to === square);
  movable = (square) => Boolean(square) && this.moves.some((m) => m.from === square);
  get targets() { return this.moves.filter((m) => m.from === this.selected); }

  choose(square) { this.selected = square; this.over = null; this.on.changed(); }
  hover(square) { if (square !== this.over) { this.over = square; this.on.changed(); } }

  /** Pointer down or Enter on a square. Returns true when a piece is in the hand and may be dragged. */
  press(square) {
    if (this.legal(square)) { this.#play(square, false); return false; }
    this.again = square === this.selected;
    if (!this.movable(square)) { if (this.selected) this.choose(null); return false; }
    if (!this.again) this.choose(square);
    return true;
  }

  /** Pointer up, after a press that returned true. */
  release(square, dragged) {
    if (dragged) { if (this.legal(square)) this.#play(square, true); else this.choose(null); }
    else if (this.again) this.choose(null);
  }

  #play(to, dragged) {
    const options = this.targets.filter((m) => m.to === to);
    const move = options.find((m) => m.promotion === 'q') ?? options[0];
    this.moves = [];
    this.choose(null);
    this.on.play(move, dragged);
  }

  /** @returns {Array<[string, string]>} */
  get marks() {
    if (!this.selected) return [];
    const seen = new Map(this.targets.map((m) => [m.to, m.captured ? 'capture' : 'move']));
    return [['chosen', this.selected], ...(this.legal(this.over) ? [['over', this.over]] : []), ...[...seen].map(([square, style]) => [style, square])];
  }
}
