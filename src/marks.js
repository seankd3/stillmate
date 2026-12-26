// Marks on the board: chosen square, legal moves, last move, check and hint. They tint the stone under the pieces.
import * as THREE from 'three/webgpu';
import { BOARD_Y, SQUARE, squarePosition } from './stage.js';

function drawn(paint) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  paint(g);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}
const disc = (r) => drawn((g) => {
  const f = g.createRadialGradient(128, 128, r - 5, 128, 128, r + 2);
  f.addColorStop(0, '#fff'); f.addColorStop(1, '#fff0');
  g.fillStyle = f; g.fillRect(0, 0, 256, 256);
});
const ring = () => drawn((g) => { g.strokeStyle = '#fff'; g.lineWidth = 15; g.beginPath(); g.arc(128, 128, 109, 0, 7); g.stroke(); });
const full = () => drawn((g) => { g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 256); });
const frame = () => drawn((g) => { g.strokeStyle = '#fff'; g.lineWidth = 22; g.strokeRect(11, 11, 234, 234); });

const STYLES = {
  last: ['full', '#e9c07a', 0.34], chosen: ['full', '#f2b544', 0.62], move: ['disc', '#f2b544', 0.85], capture: ['ring', '#ff7a45', 0.95],
  check: ['full', '#ff3b26', 0.62], hint: ['full', '#5fd0c0', 0.6], cursor: ['frame', '#ffffff', 0.95], over: ['full', '#ffd98a', 0.45],
};

export class Marks {
  constructor(view) {
    this.view = view;
    const maps = { disc: disc(34), ring: ring(), full: full(), frame: frame() };
    this.geometry = new THREE.PlaneGeometry(SQUARE, SQUARE).rotateX(-Math.PI / 2);
    this.materials = Object.fromEntries(Object.entries(STYLES).map(([k, [shape, color, opacity]]) => [k,
      new THREE.MeshBasicMaterial({ map: maps[shape], color: new THREE.Color(color).convertLinearToSRGB(), opacity, transparent: true, depthWrite: false, premultipliedAlpha: false })]));
    this.pool = [];
    this.key = '';
  }

  /** @param {Array<[string, string]>} list style and square pairs, painted in order */
  show(list) {
    const key = list.join();
    if (key === this.key) return;
    this.key = key;
    list.forEach(([style, square], i) => {
      const mesh = this.pool[i] ??= this.#add();
      mesh.material = this.materials[style];
      squarePosition(square, mesh.position).y = BOARD_Y + 0.0006;
      mesh.renderOrder = i;
      mesh.visible = true;
    });
    for (let i = list.length; i < this.pool.length; i++) this.pool[i].visible = false;
    this.view.touchOverlay();
  }

  #add() {
    const mesh = new THREE.Mesh(this.geometry, this.materials.last);
    this.view.overlay.add(mesh);
    return mesh;
  }
}
