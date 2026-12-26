// The physical pieces: which mesh is which, and how they travel.
import * as THREE from 'three/webgpu';
import { BOARD_Y, TABLE_Y, squarePosition } from './stage.js';
import { pieceSet, placePieces } from './placement.js';
import * as sound from './sound.js';

const STORE_Y = -40;
const ease = (t) => t * t * t * (t * (6 * t - 15) + 10);

export class Pieces {
  constructor(stage, view) {
    this.stage = stage;
    this.view = view;
    this.set = pieceSet();
    this.meshes = new Map();
    this.travels = new Map();
    for (const piece of this.set) this.#create(piece);
    this.at = new Map();
  }

  #create(piece) {
    const mesh = this.stage.createPiece(piece.color, piece.type);
    mesh.userData.piece = piece;
    mesh.position.y = STORE_Y;
    // nobody sets up a board with a ruler
    const seed = [...piece.id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 997, 7);
    piece.nudge = { x: ((seed % 13) / 12 - 0.5) * 0.0035, z: ((seed % 17) / 16 - 0.5) * 0.0035, yaw: ((seed % 23) / 22 - 0.5) * 0.22 };
    piece.yaw = mesh.rotation.y;
    mesh.rotation.y += piece.nudge.yaw;
    this.meshes.set(piece.id, mesh);
  }

  #spot(piece, place) {
    if (place.stored) return new THREE.Vector3(0, STORE_Y, 0);
    if (place.square) {
      const p = squarePosition(place.square);
      p.x += piece.nudge.x; p.z += piece.nudge.z;
      return p;
    }
    // taken pieces stand in two rows beside the board, on the right hand of whoever took them
    const side = piece.color === 'b' ? 1 : -1;
    const column = Math.floor(place.tray / 8), row = place.tray % 8;
    return new THREE.Vector3(side * (0.315 + column * 0.05) + piece.nudge.x * 1.5, TABLE_Y, side * (0.235 - row * 0.048) + piece.nudge.z * 1.5);
  }

  /** Sends every piece to where the moves played say it belongs. Resolves when they have all landed. */
  async arrange(moves, { instant = false } = {}) {
    const { places, at, extra } = placePieces(this.set, moves);
    if (extra.length) {
      const fresh = extra.filter((p) => !this.meshes.has(p.id));
      for (const p of fresh) this.#create(p);
      for (const p of extra) places.set(p.id, { square: [...at].find(([, id]) => id === p.id)[0] });
      if (fresh.length) await this.view.rebuild();
    }
    this.at = at;
    const landings = [];
    const last = moves.at(-1);
    for (const [id, mesh] of this.meshes) {
      const { piece } = mesh.userData;
      const place = places.get(id) ?? { stored: true };
      const to = this.#spot(piece, place);
      const from = this.travels.get(id)?.to ?? mesh.position;
      if (from.distanceTo(to) < 1e-5 && mesh.position.distanceTo(to) < 1e-5) continue;
      if (instant || place.stored || (mesh.position.y < 0 && !place.square)) {
        this.travels.get(id)?.done();
        this.travels.delete(id);
        mesh.position.copy(to);
        this.view.touch(true);
        continue;
      }
      if (mesh.position.y < 0) mesh.position.set(to.x, BOARD_Y + 0.12, to.z); // a promoted piece comes down from above
      const taken = place.tray !== undefined;
      landings.push(this.#travel(id, mesh, to, { taken, leap: piece.type === 'n' || last?.flags.match(/[kq]/) && piece.type === 'r' }));
    }
    await Promise.all(landings);
  }

  #travel(id, mesh, to, { taken, leap }) {
    this.travels.get(id)?.done();
    return new Promise((resolve) => {
      const from = mesh.position.clone();
      const length = Math.hypot(to.x - from.x, to.z - from.z);
      this.travels.set(id, {
        mesh, from, to, taken,
        start: performance.now() + (taken ? 150 : 0),
        duration: 330 + length * 750 + (taken ? 120 : 0),
        height: taken ? 0.13 : leap ? 0.1 : 0.016 + length * 0.05,
        done: () => { this.travels.delete(id); resolve(); },
      });
    });
  }

  /** Lifts a piece while it is chosen, or carries it under the pointer. */
  hold(id, point = null) {
    const mesh = this.meshes.get(id);
    if (!mesh) return;
    this.held = { id, mesh, point };
  }

  release() { this.held = null; }

  /** Puts a held piece back on its own square. */
  settle(id, square) {
    const mesh = this.meshes.get(id);
    this.release();
    const to = this.#spot(mesh.userData.piece, { square });
    if (mesh.position.distanceTo(to) > 1e-5) this.#travel(id, mesh, to, {});
  }

  frame(now, dt) {
    for (const [, t] of this.travels) {
      const k = (now - t.start) / t.duration;
      if (k < 0) continue;
      const { mesh, from, to } = t;
      const s = Math.min(1, k);
      const across = ease(Math.min(1, Math.max(0, (s - 0.08) / 0.84)));
      const rise = Math.sin(Math.PI * ease(s));
      mesh.position.lerpVectors(from, to, across);
      mesh.position.y = from.y + (to.y - from.y) * across + rise * t.height;
      const tilt = Math.sin(2 * Math.PI * across) * 0.1;
      mesh.rotation.x = tilt * Math.sign(to.z - from.z);
      mesh.rotation.z = -tilt * Math.sign(to.x - from.x) * Math.min(1, Math.abs(to.x - from.x) * 20);
      if (s === 1) {
        mesh.position.copy(to);
        mesh.rotation.x = mesh.rotation.z = 0;
        const { type } = mesh.userData.piece;
        if (t.taken) sound.capture(type); else sound.place(type);
        t.done();
      }
      this.view.touch(true);
    }
    if (this.held) {
      const { mesh, point, id } = this.held;
      const home = point ?? this.#spot(mesh.userData.piece, { square: [...this.at].find(([, v]) => v === id)?.[0] ?? 'a1' });
      const y = BOARD_Y + (point ? 0.03 : 0.012);
      const p = mesh.position;
      const goal = new THREE.Vector3(home.x, y, home.z);
      if (p.distanceTo(goal) > 1e-4) {
        const f = 1 - Math.exp(-dt * (point ? 28 : 16));
        const step = goal.clone().sub(p).multiplyScalar(f);
        p.add(step);
        mesh.rotation.z = THREE.MathUtils.clamp(-step.x * 6, -0.2, 0.2);
        mesh.rotation.x = THREE.MathUtils.clamp(step.z * 6, -0.2, 0.2);
        this.view.touch(true);
      }
    }
  }

  get moving() { return this.travels.size > 0; }
}
