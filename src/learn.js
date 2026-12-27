// The lesson page: four parts that share one board. Learn it, play it, practise it, and find it in your own games.
import lesson from './lessons/italian.js';
import { FlatBoard } from './boards/flat.js';
import { sound } from './sound.js';
import { $, chess, desk, memory, read, write } from './learn/desk.js';
import { lessonPart } from './learn/lesson.js';
import { gamePart } from './learn/game.js';
import { practicePart } from './learn/practice.js';
import { minePart } from './learn/mine.js';

const game = read('stillmate').settings ?? {};
const prefs = { sound: game.sound ?? true, board: null, ...read('stillmate-lessons').prefs };
const save = () => write('stillmate-lessons', { ...read('stillmate-lessons'), prefs });
sound.on = prefs.sound;

// ---------- the parts ----------
let part = null, name = '';
const go = (to) => { if (location.hash.slice(1) === to) open(to); else location.hash = to; };
const parts = { lesson: lessonPart(lesson, { go }), play: gamePart(lesson, { go }), practice: practicePart({ go }), mine: minePart({ go }) };
const attempt = (move, dragged) => part.attempt(move, dragged);
const flat = new FlatBoard($('#flat'), attempt);
desk.board = flat;

function open(to) {
  part?.stop?.();
  name = to in parts ? to : memory.due().length ? 'practice' : parts.lesson.finished ? 'play' : 'lesson';
  part = parts[name];
  for (const a of document.querySelectorAll('nav a')) a.toggleAttribute('aria-current', a.hash === `#${name}`);
  $('#restart').hidden = !part.restart || name === 'practice';
  $('#restart').textContent = name === 'play' ? 'New game' : 'Start over';
  desk.extra();
  if (name === 'lesson') desk.face('w');
  part.start();
}
function count() {
  const n = memory.due().length;
  $('#due').textContent = n || '';
  $('#due').ariaLabel = n ? `${n} due` : '';
}
addEventListener('hashchange', () => open(location.hash.slice(1)));
addEventListener('cards', count);

// ---------- the room around it ----------
$('#sound').setAttribute('aria-pressed', prefs.sound);
$('#sound').onclick = () => { prefs.sound = sound.on = !prefs.sound; $('#sound').setAttribute('aria-pressed', prefs.sound); save(); };
$('#restart').onclick = () => part.restart();
addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || e.ctrlKey || e.metaKey || e.altKey || e.target.closest('button, a, input')) return;
  $('#buttons .main')?.click();
});

let marble = null, opening = null;
function use(next) {
  $('#flat').hidden = next !== flat;
  $('#view').hidden = next === flat;
  $('#swap').textContent = next === flat ? 'Marble board' : 'Flat board';
  desk.show(next);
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
  prefs.board = desk.board === flat ? 'marble' : 'flat';
  save();
  if (prefs.board === 'flat') use(flat); else if (marble) use(marble); else openMarble();
};
addEventListener('resize', () => desk.board.resize());

if (!navigator.gpu) $('#swap').hidden = true;
else if ((prefs.board ?? (matchMedia('(pointer: fine) and (min-width: 900px)').matches ? 'marble' : 'flat')) === 'marble') openMarble();
count();
open(location.hash.slice(1));
if (import.meta.env.DEV) window.learn = { chess, desk, get board() { return desk.board; }, get marble() { return marble; }, get part() { return name; }, get current() { return part.current; } };
