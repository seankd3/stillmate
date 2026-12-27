// What every part of the page shares: the position, the board it's shown on, the words beside it, and the coach.
import { Chess } from 'chess.js';
import { Engine } from '../engine.js';
import { Judge } from '../coach/judge.js';
import { Memory } from '../coach/memory.js';

export const $ = (s) => document.querySelector(s);
export const REPLY_MS = 750;
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const read = (key) => { try { return JSON.parse(localStorage.getItem(key)) ?? {}; } catch { return {}; } };
export const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private window */ } };

export const chess = new Chess();
export const verbose = () => chess.history({ verbose: true });

const cards = { ...read('stillmate-cards') };
export const memory = new Memory({
  read: () => cards,
  write: (next) => { Object.assign(cards, next); write('stillmate-cards', cards); dispatchEvent(new Event('cards')); },
});

let engine, judge;
/** Stockfish loads the first time anyone needs an opinion. */
export const coach = () => (judge ??= new Judge(engine ??= new Engine(), { depth: 14, movetime: 900 }));
export const opponent = () => { coach(); return engine; };

export const desk = {
  board: null,
  allowed: [],
  marks: [],
  along: undefined,
  side: 'w',
  turn: 0, // changes whenever the learner moves on, so an older animation stops

  /** Starts something new. Whatever was still playing out sees that its turn is over. */
  next() { return ++this.turn; },
  stale(id) { return id !== this.turn; },

  show(board) {
    if (this.board !== board) { this.board?.allow([]); this.board = board; }
    board.resize();
    board.face(this.side, 0);
    board.arrange(verbose(), { instant: true });
    board.point(this.marks);
    board.look(this.along);
    board.allow(this.allowed);
  },
  allow(on) { this.allowed = on ? verboseMoves() : []; this.board.allow(this.allowed); },
  point({ points = [], arrows = [] } = {}) {
    const last = verbose().at(-1);
    this.marks = [...(last ? [['last', last.from], ['last', last.to]] : []), ...points.map((s) => ['point', s]), ...arrows.map((s) => ['arrow', s])];
    if (chess.inCheck()) this.marks.push(['check', chess.findPiece({ type: 'k', color: chess.turn() })[0]]);
    this.board.point(this.marks);
  },
  look(line) { this.along = line; this.board.look(line); },
  face(side) { if (side !== this.side) { this.side = side; this.board.face(side); } },

  /** Plays the learner's own move on the board. */
  play(move, dragged) {
    this.allow(false);
    chess.move(move.san);
    this.point();
    return this.board.arrange(verbose(), { instant: dragged && this.board.drops });
  },

  /** Goes to the position after these moves. When it carries on from the one shown, plays them one at a time. */
  async goTo(sans, id) {
    const now = chess.history(), next = Array.isArray(sans) ? sans : sans.split(' ').filter(Boolean);
    const onward = now.length < next.length && now.every((m, i) => m === next[i]) && next.length - now.length < 9;
    if (!onward) {
      chess.reset();
      for (const m of next) chess.move(m);
      this.point();
      await this.board.arrange(verbose());
      return !this.stale(id);
    }
    for (const [i, m] of next.entries()) {
      if (i < now.length) continue;
      chess.move(m);
      this.point();
      await this.board.arrange(verbose());
      if (i < next.length - 1) await wait(REPLY_MS - 350);
      if (this.stale(id)) return false;
    }
    return true;
  },

  tell(text, { tone = '', buttons = [] } = {}) {
    const say = $('#say');
    say.textContent = text;
    say.className = tone;
    $('#buttons').replaceChildren(...buttons.map(([label, act], i) => {
      const b = Object.assign(document.createElement('button'), { textContent: label, onclick: act });
      if (i === 0) b.className = 'main';
      return b;
    }));
  },
  part(text, done = 0, total = 0) {
    $('#part').textContent = text;
    $('#progress').hidden = !total;
    $('#progress').max = total || 1;
    $('#progress').value = done;
  },
  extra(node) { $('#extra').replaceChildren(...(node ? [node].flat() : [])); },

  /** Plays out what the coach is talking about, on from the learner's move or in place of it. */
  async demonstrate(before, san, { show, arrows }, id) {
    if (show.from === 'before' && !await this.goTo(before, id)) return false;
    if (show.from === 'before') await wait(REPLY_MS / 2);
    if (this.stale(id) || !await this.goTo([...before, ...(show.from === 'after' ? [san] : []), ...show.line], id)) return false;
    this.point({ arrows });
    return true;
  },
};
const verboseMoves = () => chess.moves({ verbose: true });
