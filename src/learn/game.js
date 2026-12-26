// A real game with a coach beside you. Black plays what real people play, as often as they play it.
import { Chess } from 'chess.js';
import { LEVELS } from '../engine.js';
import { BANDS, People, keyOf } from '../coach/people.js';
import { finished, jobs } from '../coach/jobs.js';
import { chance } from '../coach/judge.js';
import { nudge, ownCard } from '../coach/cards.js';
import { chess, coach, desk, memory, opponent, read, verbose, wait, write, REPLY_MS } from './desk.js';

const after = (line) => { const c = new Chess(); for (const m of line.split(' ').filter(Boolean)) c.move(m); return c.fen(); };
const OPENING = 15; // moves
const SLIP = 0.12;

export function gamePart(lesson, { go }) {
  const saved = { band: 0, moves: [], stops: 0, over: false, ...read('stillmate-lessons').play };
  const save = () => write('stillmate-lessons', { ...read('stillmate-lessons'), play: saved });
  const crowd = () => BANDS[saved.band].name.toLowerCase();
  const own = () => Math.ceil(chess.history().length / 2);
  let people = null, alone = false; // alone: past the moves people usually play

  async function start() {
    const id = desk.next();
    desk.face('w');
    desk.look();
    desk.allow(false);
    people ??= People.load().catch(() => null);
    if (!saved.moves.length) { offer(id); return; }
    header();
    desk.tell('Picking up where you left off.');
    if (!await desk.goTo(saved.moves, id)) return;
    if (chess.isGameOver()) report(id);
    else if (chess.turn() === 'b') reply(id);
    else mine('Your move.');
  }
  async function offer(id) {
    desk.part('Play the opening');
    desk.extra();
    desk.tell('You have White. Black answers with moves real people play, so no two games are the same. If you slip, the coach stops you and shows you why. Who do you want to play?', {
      buttons: BANDS.map((b, i) => [b.name, () => { Object.assign(saved, { band: i, moves: [], stops: 0, over: false }); save(); begin(); }]),
    });
    await desk.goTo('', id);
  }
  function begin() {
    desk.next();
    alone = false;
    coach();
    mine('Start with the move that takes space in the middle. In these games Black always answers e4 with e5, so you get to practise the Italian.');
  }
  function header() {
    const now = jobs(verbose(), 'w');
    const item = (text, done) => Object.assign(document.createElement('li'), { textContent: text, className: done ? 'done' : '' });
    const ul = Object.assign(document.createElement('ul'), { id: 'jobs' });
    ul.setAttribute('aria-label', 'The three jobs');
    ul.append(item('Take the middle', now.middle), item(`Bring out pieces, ${now.pieces} of 4`, now.pieces >= 3), item('King safe', now.king));
    desk.extra(ul);
    desk.part(`Move ${Math.floor(chess.history().length / 2) + 1}, against ${crowd()}`);
  }

  /** The learner's turn. */
  function mine(text, tone) {
    saved.moves = chess.history();
    save();
    header();
    coach().look(chess.fen()); // ready before the move comes
    desk.point();
    desk.tell(text, { tone, buttons: [['Hint', hint]] });
    desk.allow(true);
  }
  async function hint() {
    const id = desk.turn, san = await advice();
    if (desk.stale(id)) return;
    const { from, to } = desk.allowed.find((m) => m.san === san);
    desk.tell(nudge(san), { buttons: [['Show me', () => desk.point({ arrows: [from + to] })]] });
  }
  /** What the lesson plays here, when it's sound, or else what the engine likes best. */
  async function advice() {
    const fen = chess.fen(), taught = lesson.steps.find((s) => s.answer && keyOf(after(s.at)) === keyOf(fen))?.answer;
    if (taught) return taught;
    const { line } = await coach().look(fen);
    if (desk.allowed.some((m) => m.san === lesson.signature) && (await coach().move(fen, lesson.signature)).grade === 'good') return lesson.signature;
    return desk.allowed.find((m) => m.lan === line[0]).san;
  }

  async function attempt(move, dragged) {
    const id = desk.next(), before = chess.history(), fen = chess.fen(), { san } = move;
    const landed = desk.play(move, dragged);
    desk.tell('…');
    const [said] = await Promise.all([coach().move(fen, san), landed]);
    if (desk.stale(id)) return;
    header();
    if (said.grade !== 'mistake') { saved.moves = chess.history(); save(); reply(id, said.grade === 'good' ? said.news : said.say); return; }

    saved.stops++;
    save();
    memory.add(ownCard({ fen, before, san, side: 'w', said }));
    const back = ['Take it back', () => takeBack(before)], keep = ['Play on with it', () => playOn([...before, san])];
    if (said.show.from === 'before') {
      desk.tell('There’s something much better here. Take another look.', { tone: 'bad', buttons: [back, ['Show me', () => explain(before, san, said, [back, keep])], keep] });
      return;
    }
    desk.tell('Wait. Watch what Black can do…', { tone: 'bad' });
    await wait(REPLY_MS);
    explain(before, san, said, [back, keep]);
  }
  async function explain(before, san, said, buttons) {
    const id = desk.next();
    if (await desk.demonstrate(before, san, said, id)) desk.tell(said.say, { tone: 'bad', buttons });
  }
  async function takeBack(before) {
    const id = desk.next();
    if (await desk.goTo(before, id)) mine('What will you play instead?');
  }
  async function playOn(moves) {
    const id = desk.next();
    if (!await desk.goTo(moves, id)) return;
    saved.moves = moves;
    save();
    reply(id);
  }

  /** Black's turn. */
  async function reply(id, news) {
    if (chess.isGameOver()) { report(id); return; }
    const fen = chess.fen(), was = await coach().look(fen);
    const common = chess.history().join(' ') === 'e4' ? { san: 'e5', share: null } : (await people)?.pick(fen, saved.band);
    const san = common?.san ?? await invent(fen);
    await wait(REPLY_MS / 2);
    if (desk.stale(id) || !await desk.goTo([...chess.history(), san], id)) return;
    if (chess.isGameOver()) { report(id); return; }
    const now = await coach().look(chess.fen());
    if (desk.stale(id)) return;
    const gift = chance(now.score) - (1 - chance(was.score)) >= SLIP && chance(now.score) > 0.55;
    if (!saved.over && (own() >= OPENING || (own() >= 10 && finished(jobs(verbose(), 'w')) && !gift))) { report(id, now); return; }
    const said = gift ? 'Black just slipped. There’s something good here. Can you find it?' : usual(common, san);
    mine([news, said].filter(Boolean).join(' '), gift ? 'good' : '');
  }
  function usual(common, san) {
    if (!common) {
      const first = !alone;
      alone = true;
      return `Black plays ${san}.${first ? ' Few people get this far the same way, so now you think for yourself. Which job is left?' : ''}`;
    }
    if (common.share === null) return 'Black takes space too.';
    const tenth = Math.round(common.share * 10);
    if (common.share < 0.07) return `Black plays ${san}. That’s rare.`;
    return `Black plays ${san}. ${tenth >= 9 ? `Nearly all ${crowd()} do.` : `About ${Math.max(1, tenth)} in 10 ${crowd()} do here.`}`;
  }
  /** Past what people usually play, the engine plays at about the same strength. */
  async function invent(fen) {
    const level = LEVELS[BANDS[saved.band].level], legal = chess.moves({ verbose: true });
    const lan = Math.random() < level.slip ? null : await opponent().search(fen, level);
    return (legal.find((m) => m.lan === lan) ?? legal[Math.floor(Math.random() * legal.length)]).san;
  }

  async function report(id, now) {
    const stops = saved.stops ? ` The coach stopped you ${['once', 'twice'][saved.stops - 1] ?? `${saved.stops} times`}, and ${saved.stops === 1 ? 'that position is' : 'those positions are'} in Practice now.` : ' The coach never had to stop you.';
    const again = ['New game', restart], work = ['Practise', () => go('practice')];
    saved.moves = chess.history();
    header();
    desk.allow(false);
    if (chess.isGameOver()) {
      saved.moves = [];
      save();
      const won = chess.isCheckmate() && chess.turn() === 'b';
      desk.part('Game over');
      desk.tell(`${chess.isCheckmate() ? (won ? 'Checkmate. You won!' : 'Checkmate. Black won this one.') : 'A draw.'}${stops}`, { tone: won ? 'good' : '', buttons: saved.stops ? [work, again] : [again] });
      return;
    }
    saved.over = true;
    save();
    const mineNow = chance(now.score), stand = mineNow > 0.6 ? 'You came out ahead.' : mineNow > 0.42 ? 'The game is about even, which is a fine result.' : 'Black came out ahead.';
    desk.part('Opening finished');
    desk.tell(`Your opening is done. ${stand}${stops}`, { tone: 'good', buttons: [['Play on', () => mine('Your move.')], again, ...(saved.stops ? [work] : [])] });
  }
  function restart() { saved.moves = []; save(); start(); }

  return { start, restart, attempt };
}
