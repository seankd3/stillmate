import * as THREE from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Chess } from 'chess.js';
import { Stage, ROOMS, BOARD_Y, TABLE_Y, squareAt } from './stage.js';
import { View } from './view.js';
import { Pieces } from './pieces.js';
import { Marks } from './marks.js';
import { Engine, LEVELS } from './engine.js';
import * as sound from './sound.js';

const $ = (s) => document.querySelector(s);
const canvas = $('#view');
const { body } = document;
const NAMES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const params = new URLSearchParams(location.search);

const store = {
  read() { try { return JSON.parse(localStorage.getItem('stillmate')) ?? {}; } catch { return {}; } },
  write(value) { try { localStorage.setItem('stillmate', JSON.stringify(value)); } catch { /* private window */ } },
};
const saved = store.read();
const settings = { side: 'w', level: 1, room: 'sunset', sound: true, ...saved.settings };
if (!ROOMS[settings.room]) settings.room = 'sunset';

let chess = new Chess();
let started = false;
let selected = null, targets = [], hint = null, cursor = null, over = null;
let turnId = 0; // changes whenever the position does, so a late engine answer is dropped
let thinking = false;

const save = () => store.write({ settings, moves: chess.history(), started });
function fault(error) {
  console.error(error);
  $('#fault').textContent = error.message ?? String(error);
  $('#fault').hidden = false;
}

// Choices on the start screen
const choices = (name, options) => {
  $(`[data-name=${name}]`).innerHTML = options.map(([v, t]) => `<label><input type="radio" name="${name}" value="${v}"><span>${t}</span></label>`).join('');
};
choices('level', LEVELS.map((l, i) => [i, l.name]));
choices('room', Object.entries(ROOMS).map(([id, r]) => [id, r.label]));
const form = $('#setup');
const showSettings = () => {
  for (const k of ['side', 'level', 'room']) form.elements[k].value = String(settings[k]);
  $('#opponent').hidden = settings.side === 'both';
  $('[data-act=sound]').setAttribute('aria-pressed', settings.sound);
  sound.sound.on = settings.sound;
};
showSettings();
body.classList.add('setup');

// When other apps have filled the graphics card, start again with smaller textures and stay that way for a day. If even
// that does not fit, start again without tracing. That lasts until the next reload, so closing those apps brings it back.
const DAY = 864e5;
const memory = { get: (box, key) => { try { return box().getItem(key); } catch { return null; } }, set: (box, key, value) => { try { box().setItem(key, value); return true; } catch { return false; } } };
const local = () => localStorage, session = () => sessionStorage;
const quick = params.has('quick') || memory.get(session, 'quick') === '1';
memory.set(session, 'quick', '');
const compact = quick || params.has('compact') || matchMedia('(pointer: coarse)').matches || Date.now() - Number(memory.get(local, 'stillmate-tight')) < DAY;
const resuming = memory.get(session, 'resume') === '1';
memory.set(session, 'resume', '');
const stage = new Stage({ compact });
const view = new View(stage, { traced: !quick });
view.budget = quick ? 1.2e6 : compact ? 1.6e6 : 2.3e6;
body.classList.toggle('quick', quick);
$('#notice').hidden = !quick;
$('#notice button').onclick = () => { $('#notice').hidden = true; canvas.focus(); };
let full = false;
view.addEventListener('full', () => {
  if (full) return;
  full = true;
  view.destroy();
  if (compact ? !quick && memory.set(session, 'quick', '1') : memory.set(local, 'stillmate-tight', Date.now())) {
    if (started && !body.classList.contains('setup')) memory.set(session, 'resume', '1');
    setTimeout(() => location.reload(), 1200);
    return;
  }
  fault(new Error('The graphics card is out of memory. Close other apps that use it, then reload this page.'));
});
const { camera, focus } = view;
let pieces, marks, engine, controls;

// ---------- camera ----------
const facing = () => (settings.side === 'b' ? -1 : 1);
const VIEWS = [
  () => ({ eye: [0, 1.62, 0.8 * facing()], at: [0, 1.0, -0.025 * facing()], fov: 29.5 }),
  () => ({ eye: [0, 2.02, 0.14 * facing()], at: [0, 1.0, 0], fov: 32 }),
  () => ({ eye: [0.46 * facing(), 1.22, 0.62 * facing()], at: [0, 1.035, 0], fov: 28 }),
];
const MENU_VIEW = { eye: [0.34, 1.13, 0.58], at: [-0.085, 1.045, 0.1], fov: 28 };
let viewIndex = 0, flight = null;

function fly({ eye, at, fov }, ms = 1500) {
  // a tall window needs a wider lens to keep the whole board
  const wide = Math.max(1, 1.35 / camera.aspect);
  const to = { eye: new THREE.Vector3(...eye), at: new THREE.Vector3(...at), fov: 2 * Math.atan(Math.tan(fov * Math.PI / 360) * wide) * 180 / Math.PI };
  const polar = (e, a) => new THREE.Spherical().setFromVector3(e.clone().sub(a));
  if (!ms) { camera.position.copy(to.eye); focus.copy(to.at); camera.fov = to.fov; flight = null; aim(); return; }
  const a = polar(camera.position, focus), b = polar(to.eye, to.at);
  b.theta = a.theta + Math.atan2(Math.sin(b.theta - a.theta), Math.cos(b.theta - a.theta));
  flight = { from: { s: a, at: focus.clone(), fov: camera.fov }, to: { s: b, at: to.at, fov: to.fov }, start: performance.now(), ms };
}
function aim() {
  camera.lookAt(focus);
  camera.updateProjectionMatrix();
  controls?.update();
  view.touch();
}
function flyFrame(now) {
  if (!flight) return;
  const k = Math.min(1, (now - flight.start) / flight.ms);
  const e = k * k * k * (k * (6 * k - 15) + 10);
  const { from, to } = flight, mix = THREE.MathUtils.lerp;
  focus.lerpVectors(from.at, to.at, e);
  camera.position.setFromSpherical(new THREE.Spherical(mix(from.s.radius, to.s.radius, e), mix(from.s.phi, to.s.phi, e), mix(from.s.theta, to.s.theta, e))).add(focus);
  camera.fov = mix(from.fov, to.fov, e);
  if (k === 1) flight = null;
  aim();
}

function resize() {
  const ratio = Math.min(devicePixelRatio, 2);
  view.resize(innerWidth, innerHeight, ratio);
}

// ---------- the game ----------
const humanTurn = () => started && !chess.isGameOver() && !thinking && (settings.side === 'both' || chess.turn() === settings.side);
const pieceAt = (square) => chess.get(square) || null;

function describe() {
  const name = chess.turn() === 'w' ? 'White' : 'Black', other = chess.turn() === 'w' ? 'Black' : 'White';
  const mine = settings.side !== 'both';
  let turn, detail = '';
  if (chess.isCheckmate()) {
    turn = !mine ? `${other} wins` : chess.turn() === settings.side ? 'You lost' : 'You won';
    detail = 'Checkmate';
  } else if (chess.isGameOver()) {
    turn = 'Draw';
    detail = chess.isStalemate() ? 'Stalemate' : chess.isInsufficientMaterial() ? 'Not enough pieces to win' : chess.isThreefoldRepetition() ? 'Same position three times' : 'Fifty moves without progress';
  } else {
    turn = !mine ? `${name} to move` : chess.turn() === settings.side ? 'Your move' : `${LEVELS[settings.level].name} is thinking`;
    if (chess.inCheck()) detail = 'Check';
  }
  $('#turn').textContent = turn;
  $('#detail').textContent = detail;
  const h = chess.history();
  let html = '';
  for (let i = 0; i < h.length; i += 2) {
    const cell = (j) => (h[j] ? (j === h.length - 1 ? `<b>${h[j]}</b>` : `<span>${h[j]}</span>`) : '');
    html += `<li><i>${i / 2 + 1}</i>${cell(i)}${cell(i + 1)}</li>`;
  }
  $('#moves').innerHTML = html;
  $('#moves').scrollTop = 1e6;
  $('[data-act=undo]').disabled = !h.length;
}

function remark() {
  const list = [];
  if (!started) return marks.show(list);
  const last = chess.history({ verbose: true }).at(-1);
  if (last) list.push(['last', last.from], ['last', last.to]);
  if (chess.inCheck()) list.push(['check', chess.findPiece({ type: 'k', color: chess.turn() })[0]]);
  if (hint) list.push(['hint', hint.slice(0, 2)], ['hint', hint.slice(2, 4)]);
  if (selected) {
    list.push(['chosen', selected]);
    if (over && targets.some((t) => t.to === over)) list.push(['over', over]);
    for (const to of new Set(targets.map((t) => t.to))) list.push([targets.find((t) => t.to === to).captured ? 'capture' : 'move', to]);
  }
  if (cursor) list.push(['cursor', cursor]);
  marks.show(list);
}

function select(square) {
  if (selected && selected !== square) { const id = pieces.at.get(selected); if (id) pieces.settle(id, selected); }
  selected = square;
  targets = square ? chess.moves({ square, verbose: true }) : [];
  if (square) { pieces.hold(pieces.at.get(square)); sound.lift(); }
  remark();
}

const askPromotion = () => new Promise((resolve) => {
  const box = $('#promotion');
  box.hidden = false;
  box.querySelector('button').focus();
  const finish = (value) => { box.hidden = true; box.onclick = box.onkeydown = null; canvas.focus(); resolve(value); };
  box.onclick = (e) => { if (e.target.dataset.piece) finish(e.target.dataset.piece); };
  box.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Escape') finish(null); };
});

async function tryMove(from, to) {
  const options = targets.filter((t) => t.to === to);
  if (!options.length) return false;
  const id = turnId;
  let promotion;
  if (options[0].promotion) {
    promotion = await askPromotion();
    if (!promotion || id !== turnId) { select(null); return false; }
  }
  await play({ from, to, promotion });
  return true;
}

async function play(move) {
  chess.move(move);
  pieces.release();
  selected = null; targets = []; hint = null; over = null;
  await sync();
}

/** After any change to the moves played: move the pieces, tell the player, and let the engine answer. */
async function sync({ instant = false } = {}) {
  const id = ++turnId;
  thinking = started && settings.side !== 'both' && !chess.isGameOver() && chess.turn() !== settings.side;
  save();
  describe();
  remark();
  const landed = pieces.arrange(chess.history({ verbose: true }), { instant });
  if (!thinking) return landed;
  const level = LEVELS[settings.level];
  const legal = chess.moves({ verbose: true });
  const pause = new Promise((r) => setTimeout(r, 700));
  let answer = await engine.search(chess.fen(), level);
  await Promise.all([landed, pause]);
  if (id !== turnId) return;
  if (Math.random() < level.slip) answer = legal[Math.floor(Math.random() * legal.length)].lan;
  thinking = false;
  await play({ from: answer.slice(0, 2), to: answer.slice(2, 4), promotion: answer[4] });
}

function takeBack() {
  if (!started || !chess.history().length) return;
  engine.stop();
  select(null);
  hint = null;
  chess.undo();
  if (settings.side !== 'both' && chess.turn() !== settings.side) chess.undo();
  sync();
}

async function giveHint() {
  if (!humanTurn()) return;
  const id = turnId;
  $('#detail').textContent = 'Looking for a good move…';
  const answer = await engine.search(chess.fen(), { skill: 20, depth: 12 });
  if (id !== turnId) return;
  hint = answer;
  $('#detail').textContent = `Try the ${NAMES[pieceAt(hint.slice(0, 2)).type]} from ${hint.slice(0, 2)} to ${hint.slice(2, 4)}`;
  remark();
}

async function changeRoom(id) {
  settings.room = id;
  form.elements.room.value = id;
  view.setRoom(await stage.setRoom(id));
  $('#light').value = 0;
  save();
}

const actions = {
  undo: takeBack,
  hint: giveHint,
  turn() { viewIndex = (viewIndex + 1) % VIEWS.length; fly(VIEWS[viewIndex]()); },
  room() { const ids = Object.keys(ROOMS); changeRoom(ids[(ids.indexOf(settings.room) + 1) % ids.length]).catch(fault); },
  photo() { setPhoto(!body.classList.contains('photo')); },
  sound() { settings.sound = !settings.sound; showSettings(); save(); },
  menu() { openMenu(); },
};

const blurToStop = (v) => 16 * (1.6 / 16) ** v;
function setPhoto(on) {
  body.classList.toggle('photo', on);
  $('#photo').hidden = !on;
  saving = false;
  if (selected) select(null);
  if (on) { cursor = null; marks.show([]); } else remark();
  camera.fStop = on ? blurToStop(+$('#aperture').value) : 9;
  view.sharp = null;
  $('#light').value = 0;
  view.setBrightness(1);
  controls.minDistance = on ? 0.12 : 0.35;
  view.touch();
}
$('#aperture').oninput = (e) => { camera.fStop = blurToStop(+e.target.value); view.touch(); };
$('#light').oninput = (e) => view.setBrightness(2 ** +e.target.value);
$('#leave').onclick = () => setPhoto(false);
/** Samples in the picture on screen, or 0 while it is still a quick stand-in. */
const developed = () => (view.moved || view.traceDirty || view.fade < 1 ? 0 : view.developed);
const SHARP = 32; // clean enough to keep
let saving = false;
$('#save').onclick = () => { saving = !saving; };
async function savePicture() {
  saving = false;
  const url = URL.createObjectURL(await view.photograph());
  Object.assign(document.createElement('a'), { href: url, download: 'stillmate.png' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
const put = (element, text) => { if (element.textContent !== text) element.textContent = text; };
function photoFrame() {
  const samples = developed();
  if (quick) {
    put($('#quality'), 'Quick picture');
    if (saving && view.settled) savePicture().catch(fault);
    return;
  }
  put($('#quality'), samples === 512 ? 'Fully developed' : samples ? `Developing, ${samples} of 512` : 'Developing');
  put($('#save'), saving ? 'Saving when sharp' : 'Save picture');
  if (saving && samples >= SHARP) savePicture().catch(fault);
}
$('#tools').onclick = (e) => { const act = e.target.dataset.act; if (act) { actions[act](); canvas.focus(); } };

function openMenu() {
  if (selected) select(null);
  if (body.classList.contains('photo')) setPhoto(false);
  body.classList.add('setup');
  $('#resume').hidden = !started;
  marks.show([]);
  fly(MENU_VIEW);
}
function closeMenu() {
  body.classList.remove('setup');
  viewIndex = 0;
  fly(VIEWS[0]());
  remark();
  canvas.focus();
}
form.onchange = (e) => {
  $('#opponent').hidden = form.elements.side.value === 'both';
  if (e.target.name === 'room') changeRoom(e.target.value).catch(fault);
};
form.onsubmit = (e) => {
  e.preventDefault();
  settings.side = form.elements.side.value;
  settings.level = +form.elements.level.value;
  engine.stop();
  started = true;
  chess = new Chess();
  hint = null;
  closeMenu();
  sync().catch(fault);
};
$('#resume').onclick = closeMenu;

// ---------- pointer ----------
const ray = new THREE.Raycaster();
const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -BOARD_Y);
function look(e) {
  ray.setFromCamera(new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2), camera);
  const point = ray.ray.intersectPlane(plane, new THREE.Vector3());
  const meshes = [...pieces.at.values()].map((id) => pieces.meshes.get(id));
  const hit = ray.intersectObjects(meshes, false)[0]?.object;
  const onPiece = hit && [...pieces.at].find(([, id]) => pieces.meshes.get(id) === hit)[0];
  return { point, ground: point && squareAt(point), onPiece };
}
/** Tall pieces hide the squares behind them, so a legal target on the ground wins over a piece that cannot be taken. */
function aimedSquare({ ground, onPiece }) {
  const legal = (s) => targets.some((t) => t.to === s);
  if (selected && onPiece !== selected && legal(onPiece)) return onPiece;
  if (selected && legal(ground)) return ground;
  // likewise a piece that can move wins over one that only stands in front of it
  const movable = (s) => s && pieceAt(s)?.color === chess.turn() && chess.moves({ square: s }).length > 0;
  if (!movable(onPiece) && movable(ground)) return ground;
  return onPiece ?? ground;
}
let press = null;
// in photo mode a click, not a drag, chooses what is sharp
let shutter = null;
canvas.addEventListener('pointerdown', (e) => { shutter = [e.clientX, e.clientY]; });
canvas.addEventListener('pointerup', (e) => {
  if (!body.classList.contains('photo') || !shutter || Math.hypot(e.clientX - shutter[0], e.clientY - shutter[1]) > 5) return;
  look(e);
  const hit = ray.intersectObjects(stage.pairs.map(([mesh]) => mesh), false)[0];
  if (hit) { view.sharp = hit.point; view.touch(); }
});
canvas.addEventListener('pointerdown', (e) => {
  if (!pieces || e.button !== 0 || body.classList.contains('photo') || body.classList.contains('setup') || !humanTurn()) return;
  cursor = null;
  const seen = look(e), square = aimedSquare(seen);
  if (!square) return;
  const mine = pieceAt(square)?.color === chess.turn();
  if (selected && targets.some((t) => t.to === square)) { press = { to: square }; controls.enabled = false; return; }
  if (!mine) { if (selected) select(null); return; }
  const again = selected === square;
  if (!again) select(square);
  press = { from: square, again, x: e.clientX, y: e.clientY };
  controls.enabled = false;
  canvas.setPointerCapture(e.pointerId);
}, { capture: true });
canvas.addEventListener('pointermove', (e) => {
  if (!press?.from) {
    if (selected && !press && e.pointerType === 'mouse') { const s = aimedSquare(look(e)); if (s !== over) { over = s; remark(); } }
    return;
  }
  if (!press.drag && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 7) return;
  press.drag = true;
  const { point, ground } = look(e);
  if (!point) return;
  pieces.hold(pieces.at.get(press.from), point.clampLength(0, 1.2));
  if (ground !== over) { over = ground; remark(); }
});
const letGo = (e) => {
  const p = press;
  press = null;
  controls.enabled = true;
  if (!p) return;
  if (p.to) { tryMove(selected, p.to).catch(fault); return; }
  if (p.drag) {
    const { ground } = look(e);
    if (e.type === 'pointerup' && targets.some((t) => t.to === ground)) tryMove(p.from, ground).catch(fault);
    else select(null);
  } else if (p.again) select(null);
};
canvas.addEventListener('pointerup', letGo);
canvas.addEventListener('pointercancel', letGo);

// ---------- keyboard ----------
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || !pieces || body.classList.contains('loading') || !$('#promotion').hidden) return;
  const setup = body.classList.contains('setup'), photo = body.classList.contains('photo');
  if (e.key === 'Escape') { if (photo) setPhoto(false); else if (setup) { if (started) closeMenu(); } else if (selected) select(null); else openMenu(); return; }
  if (setup) return;
  const act = { u: 'undo', h: 'hint', v: 'turn', r: 'room', p: 'photo', m: 'sound', n: 'menu' }[e.key.toLowerCase()];
  if (act && (!photo || 'photo room turn sound'.includes(act))) { actions[act](); return; }
  if (photo || e.target.closest?.('button')) return;
  const step = { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
  if (step) {
    e.preventDefault();
    if (!cursor) cursor = selected ?? (facing() > 0 ? 'e2' : 'e7');
    else {
      const clampTo = (v) => Math.min(7, Math.max(0, v));
      cursor = 'abcdefgh'[clampTo(cursor.charCodeAt(0) - 97 + step[0] * facing())] + (clampTo(+cursor[1] - 1 + step[1] * facing()) + 1);
    }
    remark();
  } else if ((e.key === 'Enter' || e.key === ' ') && cursor && humanTurn()) {
    e.preventDefault();
    if (selected && targets.some((t) => t.to === cursor)) tryMove(selected, cursor).catch(fault);
    else select(selected !== cursor && pieceAt(cursor)?.color === chess.turn() ? cursor : null);
  }
});

// ---------- start ----------
async function main() {
  await view.init(canvas);
  engine = new Engine();
  await Promise.all([stage.load((part) => { $('#loading').textContent = `Setting the table… ${Math.round(part * 100)}%`; }), document.fonts.ready]);
  marks = new Marks(view);
  pieces = new Pieces(stage, view);
  resize();
  addEventListener('resize', resize);
  controls = new OrbitControls(camera, canvas);
  controls.target = focus;
  Object.assign(controls, { enableDamping: true, dampingFactor: 0.09, enablePan: false, minDistance: 0.35, maxDistance: 1.6, minPolarAngle: 0.05, maxPolarAngle: 1.5, rotateSpeed: 0.6, zoomSpeed: 0.7 });
  controls.addEventListener('change', () => view.touch());
  controls.addEventListener('start', () => { flight = null; });

  if (saved.moves?.length || saved.started) {
    try { for (const m of saved.moves) chess.move(m); started = saved.started && !chess.isGameOver(); } catch { chess = new Chess(); }
  }
  await pieces.arrange(chess.history({ verbose: true }), { instant: true });
  view.setRoom(await stage.setRoom(settings.room));
  await view.rebuild();
  describe();
  $('#resume').hidden = !started;
  if (params.has('play') || (resuming && started)) { body.classList.remove('setup'); fly(VIEWS[+params.get('view') || 0](), 0); if (started) sync({ instant: true }); }
  else fly(MENU_VIEW, 0);

  let before = performance.now(), shown = false;
  view.renderer.setAnimationLoop(() => {
    const now = performance.now(), dt = Math.min(0.05, (now - before) / 1000);
    before = now;
    flyFrame(now);
    if (!flight) controls.update();
    pieces.frame(now, dt);
    view.frame();
    if (body.classList.contains('photo')) photoFrame();
    if (!shown) { shown = true; body.classList.remove('loading'); }
  });
  if (import.meta.env.DEV) window.game = { view, stage, pieces, camera, controls, get chess() { return chess; }, setPhoto, fly, focus, settings };
}
// a saved game waits for the engine only after the player asks to go back to it
$('#resume').addEventListener('click', () => { if (settings.side !== 'both' && chess.turn() !== settings.side && !thinking) sync().catch(fault); });
main().catch((error) => {
  if (full) return; // already starting again, or already explained
  body.classList.toggle('unsupported', Boolean(error.unsupported));
  $('#loading').hidden = true;
  fault(error);
});
