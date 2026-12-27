// A plain board from above. It needs no graphics card, so it works on a phone.
import { pieceSet, placePieces } from '../placement.js';
import { Hand } from '../hand.js';
import * as sound from '../sound.js';

const NAMES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const MOVE_MS = 260;
const xy = (square) => [square.charCodeAt(0) - 97, 8 - square[1]];

export class FlatBoard {
  constructor(root, onMove) {
    this.root = root;
    this.set = pieceSet();
    this.images = new Map();
    this.lesson = [];
    this.hand = new Hand({ changed: () => this.#mark(), play: onMove });
    root.innerHTML = `<div class="squares" role="group" aria-label="Chess board. Arrow keys move, Enter picks up and puts down.">${
      Array.from({ length: 64 }, (_, i) => `<button tabindex="-1" data-square="${'abcdefgh'[i % 8]}${8 - (i >> 3)}">${i > 55 || i < 8 ? `<i>${'abcdefgh'[i % 8]}</i>` : ''}${i % 8 && i % 8 < 7 ? '' : `<b>${8 - (i >> 3)}</b>`}</button>`).join('')}</div><div class="pieces"></div><svg viewBox="0 0 8 8" aria-hidden="true"></svg>`;
    [this.squares, this.pieces, this.svg] = root.children;
    this.buttons = new Map([...this.squares.children].map((b) => [b.dataset.square, b]));
    this.buttons.get('e2').tabIndex = 0;
    this.#listen();
  }

  allow(moves) { this.hand.allow(moves); }
  point(marks) { this.lesson = marks; this.#mark(); }
  look() {}
  resize() {}
  drops = true; // a dragged piece is already where it belongs
  /** Puts this side at the bottom. */
  face(side) {
    this.root.classList.toggle('turned', side === 'b');
    for (const img of this.images.values()) if (img.dataset.square) { img.classList.add('instant'); this.#put(img, ...this.#at(img.dataset.square)); }
    this.#mark();
  }
  /** Where a square is on the screen, counted from the top left. */
  #at(square) { const [x, y] = xy(square); return this.root.classList.contains('turned') ? [7 - x, 7 - y] : [x, y]; }

  /** @param {Array} moves verbose chess.js moves from the start of the game */
  async arrange(moves, { instant = false } = {}) {
    const { places, at, extra } = placePieces(this.set, moves);
    for (const p of extra) places.set(p.id, { square: [...at].find(([, id]) => id === p.id)[0] });
    const last = moves.at(-1);
    let moved = false;
    for (const p of [...this.set, ...extra]) {
      const { square } = places.get(p.id) ?? {};
      const img = this.images.get(p.id) ?? this.#image(p);
      if (img.dataset.square === (square ?? '')) continue;
      moved = true;
      img.classList.toggle('instant', instant || !img.dataset.square);
      img.dataset.square = square ?? '';
      if (square) this.#put(img, ...this.#at(square));
    }
    const byId = new Map([...this.set, ...extra].map((p) => [p.id, p]));
    for (const [square, button] of this.buttons) {
      const p = byId.get(at.get(square));
      button.setAttribute('aria-label', p ? `${square}, ${p.color === 'w' ? 'white' : 'black'} ${NAMES[p.type]}` : square);
    }
    if (!moved || instant) return;
    await new Promise((r) => setTimeout(r, MOVE_MS));
    if (last) sound[last.captured ? 'capture' : 'place'](last.piece);
  }

  #image(p) {
    const img = Object.assign(new Image(), { src: `./flat/${p.color}${p.type.toUpperCase()}.svg`, alt: '', draggable: false });
    img.dataset.square = '';
    this.images.set(p.id, img);
    this.pieces.append(img);
    return img;
  }

  #put(img, x, y) { img.style.translate = `${x * 100}% ${y * 100}%`; }

  #mark() {
    const marks = [...this.lesson, ...this.hand.marks];
    for (const [square, button] of this.buttons) button.className = marks.filter(([, s]) => s === square).map(([style]) => style).join(' ');
    this.svg.innerHTML = marks.filter(([, s]) => s.length === 4).map(([, s]) => {
      const [a, b] = [this.#at(s.slice(0, 2)), this.#at(s.slice(2))];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]) - 0.12, turn = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;
      return `<path transform="translate(${a[0] + 0.5} ${a[1] + 0.5}) rotate(${turn})" d="M.2-.09H${length - 0.42}V-.24L${length} 0 ${length - 0.42} .24V.09H.2Z"/>`;
    }).join('');
  }

  #listen() {
    const { hand, squares } = this;
    const under = (e) => {
      const box = squares.getBoundingClientRect(), x = (e.clientX - box.left) / box.width * 8, y = (e.clientY - box.top) / box.height * 8;
      const [col, row] = this.root.classList.contains('turned') ? [7 - Math.floor(x), 7 - Math.floor(y)] : [Math.floor(x), Math.floor(y)];
      return { x, y, square: col >= 0 && col < 8 && row >= 0 && row < 8 ? 'abcdefgh'[col] + (8 - row) : null };
    };
    let press = null;
    const settle = () => { if (press?.img) { press.img.classList.remove('carried'); if (press.img.dataset.square) this.#put(press.img, ...this.#at(press.img.dataset.square)); } };
    squares.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const { square } = under(e);
      if (!hand.press(square)) return;
      sound.lift();
      press = { x: e.clientX, y: e.clientY, img: [...this.images.values()].find((i) => i.dataset.square === square) };
      squares.setPointerCapture(e.pointerId);
    });
    squares.addEventListener('pointermove', (e) => {
      if (!press || (!press.drag && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 6)) return;
      press.drag = true;
      const { x, y, square } = under(e);
      press.img.classList.add('carried', 'instant');
      this.#put(press.img, x - 0.5, y - 0.5);
      hand.hover(square);
    });
    const letGo = (e) => {
      if (!press) return;
      const { drag } = press;
      settle();
      press = null;
      hand.release(e.type === 'pointerup' ? under(e).square : null, drag);
    };
    squares.addEventListener('pointerup', letGo);
    squares.addEventListener('pointercancel', letGo);
    // a click with no pointer behind it is Enter or a screen reader
    squares.addEventListener('click', (e) => { if (e.detail === 0 && e.target.dataset.square) hand.press(e.target.dataset.square); });
    squares.addEventListener('keydown', (e) => {
      const step = { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
      const from = e.target.dataset.square;
      if (e.key === 'Escape') hand.choose(null);
      if (!step || !from) return;
      e.preventDefault();
      if (this.root.classList.contains('turned')) { step[0] *= -1; step[1] *= -1; }
      const next = this.buttons.get('abcdefgh'[from.charCodeAt(0) - 97 + step[0]] + (+from[1] + step[1]));
      if (!next) return;
      e.target.tabIndex = -1;
      next.tabIndex = 0;
      next.focus();
    });
  }
}
