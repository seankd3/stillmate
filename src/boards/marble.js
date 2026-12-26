// The photoreal board, for lessons. Same calls as the flat board.
import * as THREE from 'three/webgpu';
import { Stage, ROOMS, BOARD_Y, squarePosition } from '../stage.js';
import { View } from '../view.js';
import { Pieces } from '../pieces.js';
import { Marks } from '../marks.js';
import { Table } from '../table.js';
import { Hand } from '../hand.js';
import * as sound from '../sound.js';

const HOME = { eye: [0, 1.7, 0.66], at: [0, 1.0, -0.012], fov: 31 };

export class MarbleBoard {
  /** Fails when there is no WebGPU. Calls `onFull` when the graphics card runs out of memory, and is then dead. */
  static async open(canvas, onMove, { room, onProgress, onFull }) {
    const board = new MarbleBoard();
    // other apps fill the card too, and small textures are plenty here
    const stage = new Stage({ compact: true });
    const view = board.view = new View(stage);
    view.budget = 1.6e6;
    let full = false;
    const failed = new Promise((_, reject) => view.addEventListener('full', () => {
      if (full) return;
      full = true;
      view.destroy();
      reject(new Error('The graphics card is full.'));
      if (board.ready) onFull();
    }));
    failed.catch(() => {});
    const opening = (async () => {
      await view.init(canvas);
      await stage.load(onProgress);
      board.canvas = canvas;
      board.pieces = new Pieces(stage, view);
      board.marks = new Marks(view);
      board.table = new Table(canvas, view, board.pieces);
      board.hand = new Hand({
        changed: () => board.#changed(),
        play: onMove,
      });
      board.resize();
      board.table.fly(HOME, 0);
      await board.pieces.arrange([], { instant: true });
      view.setRoom(await stage.setRoom(ROOMS[room] ? room : 'sunset'));
      await view.rebuild();
    })();
    await Promise.race([opening, failed]);
    board.#listen();
    let before = performance.now();
    view.renderer.setAnimationLoop(() => {
      if (canvas.hidden) return;
      const now = performance.now();
      board.table.frame(now);
      board.pieces.frame(now, Math.min(0.05, (now - before) / 1000));
      before = now;
      view.frame();
    });
    board.ready = true;
    return board;
  }

  lesson = [];

  allow(moves) { this.hand.allow(moves); }
  point(marks) { this.lesson = marks; this.#mark(); }
  arrange(moves, options) { return this.pieces.arrange(moves, options); }
  resize() { this.view.resize(this.canvas.clientWidth, this.canvas.clientHeight, Math.min(devicePixelRatio, 2)); }

  home = HOME;
  /** Sits on this side of the table. */
  face(side, ms) {
    const turn = ([x, y, z]) => (side === 'b' ? [x, y, -z] : [x, y, z]), home = { eye: turn(HOME.eye), at: turn(HOME.at), fov: HOME.fov };
    if (home.eye[2] === this.home.eye[2]) return;
    this.home = home;
    if (!this.along) this.table.fly(home, ms);
  }

  /** Looks down the line from one square to another, such as "c4f7", or at the whole board. */
  look(along) {
    if (along === this.along) return;
    this.along = along;
    if (!along) { this.table.fly(this.home); return; }
    const from = squarePosition(along.slice(0, 2)), to = squarePosition(along.slice(2));
    const back = from.clone().sub(to).setY(0).normalize();
    const eye = from.clone().addScaledVector(back, 0.34).setY(BOARD_Y + 0.36);
    this.table.fly({ eye: eye.toArray(), at: new THREE.Vector3().lerpVectors(from, to, 0.62).toArray(), fov: 30 }, 1900);
  }

  #changed() {
    const { hand, pieces } = this;
    if (hand.selected !== this.held) {
      const id = this.held && pieces.at.get(this.held);
      if (id) pieces.settle(id, this.held);
      this.held = hand.selected;
      if (this.held) { pieces.hold(pieces.at.get(this.held)); sound.lift(); }
    }
    this.#mark();
  }

  #mark() { this.marks.show([...this.lesson, ...this.hand.marks]); }

  #listen() {
    const { canvas, table, hand, pieces } = this;
    const square = (seen) => table.square(seen, hand);
    let press = null;
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || !hand.moves.length) return;
      const s = square(table.look(e)), chosen = hand.selected;
      if (!hand.press(s)) { if (chosen) { press = {}; table.controls.enabled = false; } return; }
      press = { from: s, x: e.clientX, y: e.clientY };
      table.controls.enabled = false;
      canvas.setPointerCapture(e.pointerId);
    }, { capture: true });
    canvas.addEventListener('pointermove', (e) => {
      if (!press) { if (hand.selected && e.pointerType === 'mouse') hand.hover(square(table.look(e))); return; }
      if (!press.from || (!press.drag && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 7)) return;
      press.drag = true;
      const { point, ground } = table.look(e);
      if (!point) return;
      pieces.hold(pieces.at.get(press.from), point.clampLength(0, 1.2));
      hand.hover(ground);
    });
    const letGo = (e) => {
      const p = press;
      press = null;
      table.controls.enabled = true;
      if (p?.from) hand.release(e.type === 'pointerup' ? table.look(e).ground : null, p.drag);
    };
    canvas.addEventListener('pointerup', letGo);
    canvas.addEventListener('pointercancel', letGo);
  }
}
