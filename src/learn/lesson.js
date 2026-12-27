// Plays a lesson: shows each step, waits for the learner's move, and answers it.
import { chess, coach, desk, memory, read, wait, write, REPLY_MS } from './desk.js';
import { MISTAKE } from '../coach/judge.js';

export function lessonPart(lesson, { go }) {
  const saved = { step: 0, ...read('stillmate-lessons')[lesson.id] };
  const save = () => write('stillmate-lessons', { ...read('stillmate-lessons'), [lesson.id]: saved });
  const tried = new Set();
  let step = null;

  async function show(index) {
    const id = desk.next();
    saved.step = index;
    save();
    step = lesson.steps[index];
    if (!step) { finish(id); return; }
    if (step.unlessTried && tried.has(step.unlessTried)) { show(index + 1); return; }
    desk.part(`Step ${index + 1} of ${lesson.steps.length}`, index, lesson.steps.length);
    desk.allow(false);
    desk.look(step.along && !step.answer ? step.along : undefined);
    desk.tell(step.say, { buttons: step.answer ? ask() : [['Next', onward]] });
    if (!await desk.goTo(step.at, id)) return;
    desk.point(step);
    if (step.answer) desk.allow(true);
  }
  const onward = () => show(saved.step + 1);
  const ask = () => [['Hint', hint]];
  const hint = () => desk.tell(step.hint, { buttons: [['Show me', reveal]] });

  async function finish(id) {
    for (const p of lesson.practice) memory.add({ ...p, kind: 'puzzle', side: 'w' }, { again: false });
    desk.part('Lesson finished', 1, 1);
    desk.look();
    desk.allow(false);
    desk.tell('That’s the whole idea. Take the middle, bring out your pieces, tuck your king away. Now play it against moves real people make.', {
      tone: 'good', buttons: [['Play it', () => go('play')], ['Practise positions', () => go('practice')], ['Lesson again', () => { tried.clear(); show(0); }]],
    });
    await desk.goTo(lesson.steps[6].at, id);
  }
  async function reveal() {
    const id = desk.next();
    desk.allow(false);
    if (await desk.goTo(step.at, id) && await desk.goTo(`${step.at} ${step.answer}`.trim(), id)) praise();
  }
  function praise() {
    desk.point({ arrows: step.rightArrows });
    desk.look(step.along);
    desk.tell(step.right, { tone: 'good', buttons: [['Next', onward]] });
  }
  async function again() {
    const id = desk.next();
    desk.tell(step.say, { buttons: ask() });
    if (!await desk.goTo(step.at, id)) return;
    desk.point(step);
    desk.allow(true);
  }

  async function attempt(move, dragged) {
    const id = desk.next(), { san } = move, before = chess.history(), fen = chess.fen();
    tried.add(san);
    const landed = desk.play(move, dragged);
    if (san === step.answer) { praise(); return; }
    if (step.also?.[san]) { desk.tell(step.also[san], { tone: 'good', buttons: [[`Show me ${step.answer}`, reveal], ['Let me find it', again]] }); return; }
    const trap = step.wrong?.[san];
    if (trap) {
      desk.tell('Watch what happens…');
      await landed;
      await wait(REPLY_MS);
      if (desk.stale(id) || !await desk.goTo([...before, san, ...trap.line.split(' ')], id)) return;
      desk.point(trap);
      desk.tell(trap.say, { tone: 'bad', buttons: [['Try again', again]] });
      return;
    }
    // nobody wrote about this move, so the coach works it out
    const retry = [['Try again', again], ['Hint', () => { again(); hint(); }]];
    desk.tell('Let’s see…');
    const [said] = await Promise.all([coach().move(fen, san).catch(() => null), landed]);
    if (desk.stale(id)) return;
    if (!said || said.lost < MISTAKE || said.show.from === 'before') { desk.tell(step.otherwise, { buttons: retry }); return; }
    desk.tell('Watch what happens…');
    await wait(REPLY_MS);
    if (desk.stale(id) || !await desk.demonstrate(before, san, said, id)) return;
    desk.tell(said.say, { tone: 'bad', buttons: retry });
  }

  return { side: 'w', start: () => show(Math.min(saved.step, lesson.steps.length)), restart: () => { tried.clear(); show(0); }, attempt, get current() { return step; }, get finished() { return saved.step >= lesson.steps.length; } };
}
