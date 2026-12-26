// Looking at the table: camera flights, orbiting, and which square or piece is under the pointer.
import * as THREE from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { BOARD_Y, squareAt } from './stage.js';

const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -BOARD_Y);

export class Table {
  #ray = new THREE.Raycaster();
  #flight = null;

  constructor(canvas, view, pieces) {
    Object.assign(this, { canvas, view, pieces });
    const controls = this.controls = new OrbitControls(view.camera, canvas);
    controls.target = view.focus;
    Object.assign(controls, { enableDamping: true, dampingFactor: 0.09, enablePan: false, minDistance: 0.35, maxDistance: 1.6, minPolarAngle: 0.05, maxPolarAngle: 1.5, rotateSpeed: 0.6, zoomSpeed: 0.7 });
    controls.addEventListener('change', () => view.touch());
    controls.addEventListener('start', () => { this.#flight = null; });
  }

  fly({ eye, at, fov }, ms = 1500) {
    const { camera, focus } = this.view;
    // a tall window needs a wider lens to keep the whole board
    const wide = Math.max(1, 1.35 / camera.aspect);
    const to = { eye: new THREE.Vector3(...eye), at: new THREE.Vector3(...at), fov: 2 * Math.atan(Math.tan(fov * Math.PI / 360) * wide) * 180 / Math.PI };
    const polar = (e, a) => new THREE.Spherical().setFromVector3(e.clone().sub(a));
    if (!ms) { camera.position.copy(to.eye); focus.copy(to.at); camera.fov = to.fov; this.#flight = null; this.#aim(); return; }
    const a = polar(camera.position, focus), b = polar(to.eye, to.at);
    b.theta = a.theta + Math.atan2(Math.sin(b.theta - a.theta), Math.cos(b.theta - a.theta));
    this.#flight = { from: { s: a, at: focus.clone(), fov: camera.fov }, to: { s: b, at: to.at, fov: to.fov }, start: performance.now(), ms };
  }

  #aim() {
    const { camera, focus } = this.view;
    camera.lookAt(focus);
    camera.updateProjectionMatrix();
    this.controls.update();
    this.view.touch();
  }

  frame(now) {
    if (!this.#flight) { this.controls.update(); return; }
    const { camera, focus } = this.view, { from, to, start, ms } = this.#flight, mix = THREE.MathUtils.lerp;
    const k = Math.min(1, (now - start) / ms);
    const e = k * k * k * (k * (6 * k - 15) + 10);
    focus.lerpVectors(from.at, to.at, e);
    camera.position.setFromSpherical(new THREE.Spherical(mix(from.s.radius, to.s.radius, e), mix(from.s.phi, to.s.phi, e), mix(from.s.theta, to.s.theta, e))).add(focus);
    camera.fov = mix(from.fov, to.fov, e);
    if (k === 1) this.#flight = null;
    this.#aim();
  }

  /** What is under the pointer: the point on the board, the square there, and the square of the piece there. */
  look(e) {
    const box = this.canvas.getBoundingClientRect();
    this.#ray.setFromCamera(new THREE.Vector2(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2), this.view.camera);
    const point = this.#ray.ray.intersectPlane(plane, new THREE.Vector3());
    const { at, meshes } = this.pieces;
    const hit = this.#ray.intersectObjects([...at.values()].map((id) => meshes.get(id)), false)[0]?.object;
    const onPiece = hit && [...at].find(([, id]) => meshes.get(id) === hit)[0];
    return { point, ground: point && squareAt(point), onPiece };
  }

  /** The nearest thing of any kind under the last point looked at. */
  hit(meshes) { return this.#ray.intersectObjects(meshes, false)[0]; }

  /** Tall pieces hide the squares behind them, so a legal target on the ground wins over a piece that cannot be taken. */
  square({ ground, onPiece }, { selected, legal, movable }) {
    if (selected && onPiece !== selected && legal(onPiece)) return onPiece;
    if (selected && legal(ground)) return ground;
    // likewise a piece that can move wins over one that only stands in front of it
    if (!movable(onPiece) && movable(ground)) return ground;
    return onPiece ?? ground;
  }
}
