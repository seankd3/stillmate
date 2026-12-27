// Positions that come back on later days: the lesson's puzzles, and the learner's own mistakes.
//   A 'puzzle' has one solution. An 'own' position takes any move the coach calls good.
import { chess, coach, desk, memory, wait, REPLY_MS } from './desk.js';

export function practicePart({ go }) {
  let queue = [], card = null, left = [], slipped = false, early = false, clean = 0, total = 0;
  const seen = new Set();

  function start() {
    queue = memory.due();
    begin(false);
  }
  function begin(isEarly) {
    early = isEarly;
    seen.clear();
    clean = 0;
    total = queue.length;
    next();
  }
  const days = (n) => (n === 1 ? 'tomorrow' : `in ${n} days`);

  async function next() {
    const id = desk.next();
    card = queue[0];
    desk.allow(false);
    desk.look();
    if (!card) { nothing(id); return; }
    desk.face(card.side);
    desk.part(`${queue.length} to go`, total - queue.length, total);
    slipped = false;
    left = card.kind === 'puzzle' ? card.solution.split(' ') : [];
    ask(card.say);
    const moves = card.at.split(' ').filter(Boolean);
    if (!await desk.goTo(moves.slice(0, -1), id)) return;
    await wait(REPLY_MS);
    if (desk.stale(id) || !await desk.goTo(moves, id)) return;
    if (card.kind === 'own') coach().look(chess.fen());
    desk.allow(true);
  }
  const ask = (text, tone) => desk.tell(text, { tone, buttons: [['Hint', hint]] });
  const hint = () => { slipped = true; desk.tell(card.hint, { buttons: [['Show me', reveal]] }); };

  async function nothing(id) {
    const cards = memory.cards, soon = Math.min(...cards.map((c) => c.due)) - memory.day();
    desk.part('Practice');
    await desk.goTo('', id);
    if (desk.stale(id)) return;
    if (!cards.length) { desk.tell('Nothing here yet. Finish the lesson or play a game, and the positions worth repeating will land here.', { buttons: [['Lesson', () => go('lesson')], ['Play', () => go('play')]] }); return; }
    const more = [['Play a game', () => go('play')], ['Practise anyway', () => { queue = [...cards].sort((a, b) => a.due - b.due).slice(0, 10); begin(true); }]];
    desk.tell(seen.size ? `Done. You solved ${clean} of ${total} with no help. The next ones come back ${days(soon)}.` : `Nothing to repeat today. The next ones come back ${days(soon)}. Waiting helps you remember.`, { tone: 'good', buttons: more });
  }

  async function attempt(move, dragged) {
    const id = desk.next(), before = chess.history(), fen = chess.fen();
    const landed = desk.play(move, dragged);
    if (card.kind === 'own') {
      desk.tell('Let’s see…');
      const [said] = await Promise.all([coach().move(fen, move.san), landed]);
      if (desk.stale(id)) return;
      if (move.san === card.solution || said.grade === 'good') { solved(move.san === card.solution ? said.say : `${said.say} ${card.right}`); return; }
      slipped = true;
      await wait(REPLY_MS / 2);
      const shown = said.show.from === 'after' ? desk.demonstrate(before, move.san, said, id) : true;
      if (desk.stale(id) || !await shown) return;
      desk.tell(said.show.from === 'after' ? said.say : 'There’s something better here.', { tone: 'bad', buttons: [['Try again', () => retry(before)], ['Show me', reveal]] });
      return;
    }
    if (move.san !== left[0] && !chess.isCheckmate()) {
      slipped = true;
      ask('There’s something better. Look at every check and every capture.', 'bad');
      await landed;
      await wait(REPLY_MS);
      if (!desk.stale(id) && await desk.goTo(before, id)) desk.allow(true);
      return;
    }
    left = chess.isCheckmate() ? [] : left.slice(1);
    if (!left.length) { solved(card.right); return; }
    await landed;
    await wait(REPLY_MS / 2);
    if (desk.stale(id) || !await desk.goTo([...chess.history(), left.shift()], id)) return;
    ask('Good. Keep going.', 'good');
    desk.allow(true);
  }
  async function retry(before) {
    const id = desk.next();
    ask(card.say);
    if (await desk.goTo(before, id)) desk.allow(true);
  }
  async function reveal() {
    const id = desk.next();
    slipped = true;
    desk.allow(false);
    if (await desk.goTo(card.at, id) && await desk.goTo(`${card.at} ${card.solution}`.trim(), id)) solved(card.right);
  }
  function solved(text) {
    const [done] = queue.splice(0, 1), first = !seen.has(done.id);
    seen.add(done.id);
    if (slipped) queue.push(done); else if (first) clean++;
    // the first try decides when it comes back. Extra practice before its day changes nothing, unless it went wrong
    let back = '';
    if (first && !(early && !slipped)) { const n = memory.answer(done.id, !slipped); if (!slipped) back = ` Back ${days(n)}.`; }
    desk.part(queue.length ? `${queue.length} to go` : 'Practice done', total - queue.length, total);
    desk.tell(slipped ? `${text} You’ll see this one again.` : `${text}${back}`, { tone: 'good', buttons: [[queue.length ? 'Next' : 'Finish', next]] });
  }
  return { start, restart: start, attempt, get current() { return card; } };
}
