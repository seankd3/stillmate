// Draws the frames of a short on the photoreal board. Every one is traced. When only a piece moves, the rest of the picture
// comes from the still ones (see cut.js), so those frames can be smaller and rougher.
import * as THREE from 'three/webgpu';
import { Chess } from 'chess.js';
import { Stage, ROOMS, squarePosition } from '../../src/stage.js';
import { View } from '../../src/view.js';
import { Pieces } from '../../src/pieces.js';
import { Marks } from '../../src/marks.js';
import { sound } from '../../src/sound.js';
import { plan, FPS } from './timing.js';

sound.on = false; // the clacks are mixed in afterwards
const films = import.meta.glob('../../films/*.js', { eager: true, import: 'default' });
const verbose = (sans) => { const c = new Chess(); for (const m of sans) c.move(m); return c.history({ verbose: true }); };

/** A tall picture. The board fills its width, a little below the middle, and the words go above it. */
function shotFrom(name) {
  const close = name !== 'board', at = close ? squarePosition(name) : new THREE.Vector3(0, 1.02, 0);
  // from high up, where every square can be told apart on a phone
  const far = close ? 1.02 : 1.72, tilt = (close ? 50 : 63) * Math.PI / 180;
  at.z -= far * 0.045;
  return { eye: at.clone().add(new THREE.Vector3(0, Math.sin(tilt) * far, Math.cos(tilt) * far)), at, fov: 35 };
}

async function print(view) {
  const blob = await view.photograph();
  return new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(blob); });
}

window.film = {
  async open(id, { compact, room = 'sunset' }) {
    this.shots = plan(films[`../../films/${id}.js`]);
    const canvas = document.querySelector('#view'), stage = new Stage({ compact }), view = this.view = new View(stage);
    view.budget = innerWidth * innerHeight;
    view.addEventListener('full', () => { this.full = true; });
    await view.init(canvas);
    await stage.load(() => {});
    this.pieces = new Pieces(stage, view);
    this.marks = new Marks(view);
    await this.pieces.arrange([], { instant: true });
    // the game cuts the work into thin slices so that play stays smooth. Here thicker ones save most of the waiting
    view.tracer.adaptiveFrameBudget = false;
    view.tracer.frameBudget = 4e6;
    view.setRoom(await stage.setRoom(ROOMS[room] ? room : 'sunset'));
    view.resize(innerWidth, innerHeight, 1);
    await view.rebuild();
  },

  look(name) {
    const { camera, focus } = this.view, { eye, at, fov } = shotFrom(name);
    camera.position.copy(eye);
    focus.copy(at);
    camera.fov = fov;
    camera.lookAt(focus);
    camera.updateProjectionMatrix();
    this.view.touch(true);
  },

  /** Draws until this many samples per pixel are in, then hands the picture over. `pixels` is how many are traced. */
  async shoot(samples, pixels = innerWidth * innerHeight) {
    const { view } = this, start = performance.now();
    if (view.budget !== pixels) { view.budget = pixels; view.resize(innerWidth, innerHeight, 1); }
    view.developed = 0; // the last picture is finished too, and it must not pass for this one
    view.hasPicture = false; // nothing of it may shine through either
    view.touch(true);
    while (view.developed < samples) {
      if (this.full) throw new Error('The graphics card is full.');
      if (performance.now() - start > 90000) throw new Error(`Stuck at ${view.developed} samples.`);
      view.slow = false; // never trade sharpness for speed here
      view.frame();
      if (!view.moved) view.steadyFrames = Infinity; // nobody is watching, so skip the stand-in picture
      await new Promise(requestAnimationFrame);
    }
    view.fadeNode.value = 1;
    return print(view);
  },

  /** Taken pieces would stand cut in half at the edge of a tall picture, so they leave it. */
  clear() {
    const { travels, meshes } = this.pieces;
    for (const [id, mesh] of meshes) if (!travels.has(id) && Math.abs(mesh.position.x) > 0.28) mesh.position.y = -40;
    for (const t of travels.values()) if (t.taken) t.to.x *= 1.7;
  },

  /** Sets up a frame: `n` counts through the moving part, and the frame after that is the held picture. */
  async frame(shot, n) {
    const { pieces, marks } = this, moves = verbose(shot.sans), key = shot.i;
    const last = moves.at(-1), check = shot.sans.at(-1).match(/[+#]/) && moves.at(-1);
    if (n === shot.motion) {
      await pieces.arrange(moves, { instant: true });
      this.clear();
      this.look(shot.view);
      const king = check && new Chess(last.after).findPiece({ type: 'k', color: last.color === 'w' ? 'b' : 'w' })[0];
      marks.show([...(shot.points ? [] : [['last', last.from], ['last', last.to]]), ...(shot.points ?? []).map((s) => ['point', s]), ...(king && !shot.points ? [['check', king]] : []), ...(shot.arrows ?? []).map((s) => ['arrow', s])]);
      this.moving = null;
      return;
    }
    if (this.moving !== key) {
      await pieces.arrange(verbose(shot.before), { instant: true });
      marks.show([]);
      if (shot.play) pieces.arrange(moves);
      this.clear();
      for (const t of pieces.travels.values()) t.start = t.taken ? 150 : 0;
      this.moving = key;
    }
    pieces.frame(((n + 1) / FPS) * 1000, 1 / FPS);
    this.look(shot.view);
  },
};
window.ready = true;
