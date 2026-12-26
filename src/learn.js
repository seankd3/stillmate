// Plays a lesson: shows each step, waits for the learner's move, and answers it. Then real positions to practise.
import { Chess } from 'chess.js';
import lesson from './lessons/italian.js';
import { FlatBoard } from './boards/flat.js';
import { sound } from './sound.js';

const $ = (s) => document.querySelector(s);
const REPLY_MS = 750;
const read = (key) => { try { return JSON.parse(localStorage.getItem(key)) ?? {}; } catch { return {}; } };
const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private window */ } };

const game = read('stillmate').settings ?? {};
const saved = { step: 0, missed: [], ...read('stillmate-lessons')[lesson.id] };
const prefs = { sound: game.sound ?? true, board: null, ...read('stillmate-lessons').prefs };
const save = () => write('stillmate-lessons', { ...read('stillmate-lessons'), prefs, [lesson.id]: saved });
sound.on = prefs.sound;

// ---------- the board ----------
const chess = new Chess();
let board, allowed = [], marks = [], along;
let turn = 0; // changes whenever the learner moves on, so an older animation stops
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const verbose = () => chess.history({ verbose: true });
const flat = new FlatBoard($('#flat'), attempt);
board = flat;

function allow(on) { allowed = on ? chess.moves({ verbose: true }) : []; board.allow(allowed); }
function point({ points = [], arrows = [] } = {}) {
  const last = verbose().at(-1);
  marks = [...(last ? [['last', last.from], ['last', last.to]] : []), ...points.map((s) => ['point', s]), ...arrows.map((s) => ['arrow', s])];
  if (chess.inCheck()) marks.push(['check', chess.findPiece({ type: 'k', color: chess.turn() })[0]]);
  board.point(marks);
}
function look(line) { along = line; board.look(line); }

/** Goes to the position after these moves. When it carries on from the one shown, plays them one at a time. */
async function goTo(sans, id) {
  const now = chess.history(), next = sans.split(' ').filter(Boolean);
  const onward = now.length < next.length && now.every((m, i) => m === next[i]) && next.length - now.length < 9;
  if (!onward) {
    chess.reset();
    for (const m of next) chess.move(m);
    point();
    await board.arrange(verbose());
    return id === turn;
  }
  for (const m of next.slice(now.length)) {
    chess.move(m);
    point();
    await board.arrange(verbose());
    if (m !== next.at(-1)) await wait(REPLY_MS - 350);
    if (id !== turn) return false;
  }
  return true;
}

// ---------- the words ----------
function tell(text, { tone = '', buttons = [] } = {}) {
  const say = $('#say');
  say.textContent = text;
  say.className = tone;
  $('#buttons').replaceChildren(...buttons.map(([label, act], i) => {
    const b = Object.assign(document.createElement('button'), { textContent: label, onclick: act });
    if (i === 0) b.className = 'main';
    return b;
  }));
}
function progress() {
  const total = lesson.steps.length + lesson.practice.length;
  const done = part === 'steps' ? saved.step : part === 'practice' ? lesson.steps.length + solved.size : total;
  $('#progress').max = total;
  $('#progress').value = done;
  $('#part').textContent = part === 'practice' ? `Practice. ${lesson.practice.length - solved.size} to go` : part === 'steps' ? `Step ${saved.step + 1} of ${lesson.steps.length}` : 'Finished';
}

// ---------- the lesson ----------
let part = 'steps', current = null;
const tried = new Set();

async function showStep(index) {
  const id = ++turn;
  part = 'steps';
  saved.step = index;
  save();
  const step = current = lesson.steps[index];
  if (!step) { startPractice(); return; }
  if (step.unlessTried && tried.has(step.unlessTried)) { showStep(index + 1); return; }
  progress();
  allow(false);
  look(step.along && !step.answer ? step.along : undefined);
  tell(step.say, { buttons: step.answer ? ask(step) : [['Next', () => showStep(index + 1)]] });
  if (!await goTo(step.at, id)) return;
  point(step);
  if (step.answer) allow(true);
}
const ask = (step) => [['Hint', () => tell(step.hint, { buttons: [['Show me', () => reveal(step)]] })]];
const onward = () => showStep(saved.step + 1);

async function reveal(step) {
  const id = ++turn;
  allow(false);
  if (await goTo(`${step.at} ${step.answer}`.trim(), id)) praise(step);
}
function praise(step) {
  point({ arrows: step.rightArrows });
  look(step.along);
  tell(step.right, { tone: 'good', buttons: [['Next', onward]] });
}
async function again(step) {
  const id = ++turn;
  tell(step.say, { buttons: ask(step) });
  if (!await goTo(step.at, id)) return;
  point(step);
  allow(true);
}

/** The learner moved a piece. */
async function attempt(move, dragged) {
  if (part === 'practice') { solve(move, dragged); return; }
  const id = ++turn, step = current, { san } = move;
  tried.add(san);
  allow(false);
  chess.move(san);
  point();
  const landed = board.arrange(verbose(), { instant: dragged && board === flat });
  if (san === step.answer) { praise(step); return; }
  if (step.also?.[san]) { tell(step.also[san], { tone: 'good', buttons: [[`Show me ${step.answer}`, () => reveal(step)], ['Let me find it', () => again(step)]] }); return; }
  const trap = step.wrong?.[san];
  if (!trap) { tell(step.otherwise, { buttons: [['Try again', () => again(step)], ['Hint', () => { again(step); tell(step.hint, { buttons: [['Show me', () => reveal(step)]] }); }]] }); return; }
  tell('Watch what happens…');
  await landed;
  await wait(REPLY_MS);
  if (id !== turn) return;
  if (!await goTo([...chess.history(), trap.line].join(' '), id)) return;
  point(trap);
  tell(trap.say, { tone: 'bad', buttons: [['Try again', () => again(step)]] });
}

// ---------- practice ----------
let queue = [], solved = new Set(), clean = 0, slipped = false, left = [];

function startPractice() {
  part = 'practice';
  solved = new Set();
  clean = 0;
  const missed = (p) => saved.missed.includes(p.id);
  // what was missed last time comes first
  queue = [...lesson.practice.filter(missed), ...lesson.practice.filter((p) => !missed(p))];
  nextPuzzle();
}
async function nextPuzzle() {
  const id = ++turn, puzzle = current = queue[0];
  if (!puzzle) { finish(); return; }
  progress();
  slipped = false;
  left = puzzle.solution.split(' ');
  allow(false);
  look();
  tell(puzzle.say, { buttons: [['Hint', () => { slip(); tell(puzzle.hint, { buttons: [['Show me', () => showSolution()]] }); }]] });
  const moves = puzzle.at.split(' ');
  if (!await goTo(moves.slice(0, -1).join(' '), id)) return;
  await wait(REPLY_MS);
  if (id !== turn || !await goTo(puzzle.at, id)) return;
  allow(true);
}
/** Needed help, so it comes back at the end. */
function slip() {
  slipped = true;
  if (!saved.missed.includes(current.id)) { saved.missed.push(current.id); save(); }
}
async function solve(move, dragged) {
  const id = ++turn, before = chess.history().join(' ');
  allow(false);
  chess.move(move.san);
  point();
  const landed = board.arrange(verbose(), { instant: dragged && board === flat });
  if (move.san !== left[0] && !chess.isCheckmate()) {
    slip();
    tell('There’s something better. Look at every check and every capture.', { buttons: [['Hint', () => tell(current.hint, { buttons: [['Show me', () => showSolution()]] })]] });
    await landed;
    await wait(REPLY_MS);
    if (id === turn && await goTo(before, id)) allow(true);
    return;
  }
  left = chess.isCheckmate() ? [] : left.slice(1);
  if (!left.length) { solvedIt(); return; }
  await landed;
  await wait(REPLY_MS / 2);
  if (id !== turn || !await goTo([...chess.history(), left.shift()].join(' '), id)) return;
  tell('Good. Keep going.', { tone: 'good', buttons: [['Hint', () => { slip(); tell(current.hint, { buttons: [['Show me', () => showSolution()]] }); }]] });
  allow(true);
}
async function showSolution() {
  const id = ++turn;
  allow(false);
  if (await goTo(`${current.at} ${current.solution}`, id)) solvedIt();
}
function solvedIt() {
  const [puzzle] = queue.splice(0, 1);
  if (slipped) queue.push(puzzle);
  else { if (!solvedBefore.has(puzzle.id)) clean++; solved.add(puzzle.id); saved.missed = saved.missed.filter((m) => m !== puzzle.id); save(); }
  solvedBefore.add(puzzle.id);
  progress();
  tell(slipped ? `${puzzle.right} This one will come back.` : puzzle.right, { tone: 'good', buttons: [[queue.length ? 'Next' : 'Finish', nextPuzzle]] });
}
const solvedBefore = new Set();

function finish() {
  part = 'done';
  saved.step = lesson.steps.length;
  save();
  progress();
  tell(`Done. You solved ${clean} of ${lesson.practice.length} on the first try. Take the middle, bring out your pieces, tuck your king away. Now try it in a real game.`, {
    tone: 'good',
    buttons: [['Practise again', () => { solvedBefore.clear(); startPractice(); }], ['Start the lesson over', () => { tried.clear(); solvedBefore.clear(); showStep(0); }], ['Play a game', () => { location.href = './'; }]],
  });
}

// ---------- the room around it ----------
$('#sound').setAttribute('aria-pressed', prefs.sound);
$('#sound').onclick = () => { prefs.sound = sound.on = !prefs.sound; $('#sound').setAttribute('aria-pressed', prefs.sound); save(); };
$('#restart').onclick = () => { tried.clear(); showStep(0); };
addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || e.ctrlKey || e.metaKey || e.altKey || e.target.closest('button, a')) return;
  $('#buttons .main')?.click();
});

let marble = null, opening = null;
function use(next) {
  if (board !== next) { board.allow([]); board = next; }
  $('#flat').hidden = board !== flat;
  $('#view').hidden = board === flat;
  $('#swap').textContent = board === flat ? 'Marble board' : 'Flat board';
  board.resize();
  board.arrange(verbose(), { instant: true });
  board.point(marks);
  board.look(along);
  board.allow(allowed);
}
async function openMarble() {
  $('#swap').disabled = true;
  $('#view').hidden = false; // it needs its size while it loads behind the flat board
  try {
    const { MarbleBoard } = await import('./boards/marble.js');
    marble = await (opening ??= MarbleBoard.open($('#view'), attempt, {
      room: game.room,
      onProgress: (k) => { $('#swap').textContent = `Setting the table… ${Math.round(k * 100)}%`; },
      onFull: noMarble,
    }));
    use(marble);
  } catch (error) {
    console.error(error);
    noMarble();
  }
  $('#swap').disabled = false;
}
/** No graphics card, or no room left on it. The lesson carries on where it was. */
function noMarble() {
  marble = null;
  use(flat);
  $('#swap').hidden = true;
}
$('#swap').onclick = () => {
  prefs.board = board === flat ? 'marble' : 'flat';
  save();
  if (prefs.board === 'flat') use(flat); else if (marble) use(marble); else openMarble();
};
addEventListener('resize', () => board.resize());

$('#title').textContent = lesson.title;
if (!navigator.gpu) $('#swap').hidden = true;
else if ((prefs.board ?? (matchMedia('(pointer: fine) and (min-width: 900px)').matches ? 'marble' : 'flat')) === 'marble') openMarble();
showStep(Math.min(saved.step, lesson.steps.length));
if (import.meta.env.DEV) window.learn = { chess, get board() { return board; }, get marble() { return marble; }, get part() { return part; }, get current() { return current; } };
