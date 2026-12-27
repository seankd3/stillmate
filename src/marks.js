// Marks on the board: chosen square, legal moves, last move, check, hint, and the squares and arrows a lesson points at.
// They tint the stone under the pieces.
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
  last: ['full', '#eec27c', 0.44], chosen: ['full', '#f2b544', 0.62], move: ['disc', '#f2b544', 0.85], capture: ['ring', '#ff7a45', 0.95],
  check: ['full', '#ff3b26', 0.62], hint: ['full', '#6cc7ba', 0.5], cursor: ['frame', '#ffffff', 0.95], over: ['full', '#ffd98a', 0.45],
  point: ['full', '#6cc7ba', 0.5], arrow: ['full', '#6cc7ba', 0.85],
};

/** A flat arrow from the middle of one square to the middle of another. */
function arrow(from, to) {
  const a = squarePosition(from), b = squarePosition(to);
  const length = a.distanceTo(b) - SQUARE * 0.12, body = SQUARE * 0.09, head = SQUARE * 0.24, neck = length - SQUARE * 0.42;
  const shape = new THREE.Shape([[SQUARE * 0.2, -body], [neck, -body], [neck, -head], [length, 0], [neck, head], [neck, body], [SQUARE * 0.2, body]].map(([x, y]) => new THREE.Vector2(x, y)));
  return new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2).rotateY(Math.atan2(a.z - b.z, b.x - a.x));
}

export class Marks {
  constructor(view) {
    this.view = view;
    const maps = { disc: disc(34), ring: ring(), full: full(), frame: frame() };
    this.geometry = new THREE.PlaneGeometry(SQUARE, SQUARE).rotateX(-Math.PI / 2);
    this.materials = Object.fromEntries(Object.entries(STYLES).map(([k, [shape, color, opacity]]) => [k,
      new THREE.MeshBasicMaterial({ map: maps[shape], color: new THREE.Color(color).convertLinearToSRGB(), opacity, transparent: true, depthWrite: false, premultipliedAlpha: false })]));
    this.arrows = new Map();
    this.pool = [];
    this.key = '';
  }

  /** @param {Array<[string, string]>} list style and square pairs, painted in order. An arrow has two squares, such as "c4f7" */
  show(list) {
    const key = list.join();
    if (key === this.key) return;
    this.key = key;
    list.forEach(([style, square], i) => {
      const mesh = this.pool[i] ??= this.#add();
      mesh.material = this.materials[style];
      if (square.length === 4 && !this.arrows.has(square)) this.arrows.set(square, arrow(square.slice(0, 2), square.slice(2)));
      mesh.geometry = this.arrows.get(square) ?? this.geometry;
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
