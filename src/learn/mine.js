// Reads the learner's own games and shows the opening mistakes they keep making.
import { Engine } from '../engine.js';
import { Judge } from '../coach/judge.js';
import { ownCard } from '../coach/cards.js';
import { People } from '../coach/people.js';
import { habits, leaks, owner, readLichess, readPgn } from '../coach/leaks.js';
import { coach, desk, memory, read, wait, write, REPLY_MS } from './desk.js';

const GAMES = 60;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const make = (tag, props = {}, ...children) => { const n = Object.assign(document.createElement(tag), props); n.append(...children); return n; };

export function minePart({ go }) {
  let open = false, busy = '', found = read('stillmate-mine');

  function start() {
    const id = desk.next();
    open = true;
    desk.look();
    desk.allow(false);
    desk.goTo('', id);
    draw();
  }
  function draw(problem) {
    if (!open) return;
    desk.part('Your games');
    if (busy) { desk.extra(); desk.tell(busy); return; }
    if (found.leaks && !problem) { results(); return; }
    desk.tell(problem ?? 'The coach can read your own games and find the opening mistakes you keep making. They stay in this browser.', { tone: problem ? 'bad' : '' });
    const name = make('input', { name: 'user', autocomplete: 'off', spellcheck: false, required: true });
    const file = make('input', { type: 'file', accept: '.pgn,text/plain', hidden: true, onchange: async () => { if (file.files[0]) study(async () => readPgn(await file.files[0].text())); } });
    const form = make('form', { id: 'account', onsubmit: (e) => { e.preventDefault(); const user = name.value.trim(); if (user) study(() => fromLichess(user), user); } },
      make('label', {}, 'Your Lichess name', name), make('button', { className: 'main', textContent: 'Read my games' }),
      make('p', { textContent: 'From Chess.com or anywhere else, use a PGN file of your games.' }), make('button', { type: 'button', textContent: 'Open a PGN file', onclick: () => file.click() }), file);
    desk.extra(form);
  }

  async function fromLichess(user) {
    const answer = await fetch(`https://lichess.org/api/games/user/${encodeURIComponent(user)}?max=${GAMES}&rated=true&perfType=blitz,rapid,classical`, { headers: { Accept: 'application/x-ndjson' } });
    if (answer.status === 404) throw new Error(`Lichess has no player called ${user}. Check the spelling.`);
    if (answer.status === 429) throw new Error('Lichess is asking us to slow down. Try again in a minute.');
    if (!answer.ok) throw new Error('Lichess isn’t answering right now. Try again later.');
    return readLichess(await answer.text());
  }

  async function study(load, user) {
    const status = (text) => { busy = text; if (open) desk.tell(text); };
    busy = 'Getting your games…';
    draw();
    let engines = [];
    try {
      const games = (await load()).slice(0, GAMES), name = user ?? owner(games);
      const { read: count, castled, moves } = name ? habits(games, name) : { read: 0 };
      if (!count) throw new Error(user ? `${user} has no rated blitz, rapid or classical games to read.` : 'There are no full games in that file.');
      // what strong players often play is no mistake, so there's no need to check it
      const people = await People.load().catch(() => null);
      const odd = moves.filter((m) => !people?.moves(m.fen, 2).some((p) => p.san === m.san && p.share >= 0.1));
      engines = Array.from({ length: Math.max(1, Math.min(3, Math.floor((navigator.hardwareConcurrency || 2) / 2))) }, () => new Engine());
      let turn = 0;
      const quick = new Judge({ analyse: (fen, limits) => engines[turn++ % engines.length].analyse(fen, limits) }, { depth: 8, movetime: 300 });
      const worst = await leaks(odd, quick, coach(), { hands: engines.length, onProgress: (k) => status(`Reading ${plural(count, 'game')}… ${Math.round(k * 100)}%`) });
      for (const m of worst) memory.add(ownCard(m));
      found = { name, count, castled, leaks: worst };
      write('stillmate-mine', found);
      busy = '';
      if (open) draw();
    } catch (error) {
      busy = '';
      // a failed fetch says "Failed to fetch", which helps nobody
      draw(error instanceof TypeError ? 'Couldn’t reach Lichess. Check your connection and try again.' : error.message);
    }
    for (const e of engines) e.worker.terminate();
  }

  function summary() {
    const { yes, no } = found.castled, rate = (p) => Math.round(p.won / p.games * 100);
    // a handful of games says nothing
    if (yes.games < 10 || no.games < 10 || rate(yes) <= rate(no)) return '';
    return ` You won ${rate(yes)}% of the games where you castled by move 12, and ${rate(no)}% where you didn’t.`;
  }
  function results() {
    const n = found.leaks.length;
    desk.tell(n ? `The coach read ${plural(found.count, 'game')}. ${n === 1 ? 'Start with this mistake. It’s' : `Start with these ${n} mistakes. They’re`} in Practice now.${summary()}` : `The coach read ${plural(found.count, 'game')} and found no big opening mistakes. Nice work.${summary()}`, {
      buttons: [...(n ? [['Practise them', () => go('practice')]] : []), ['Read other games', () => { found = {}; draw(); }]],
    });
    desk.extra(make('ol', { id: 'leaks' }, ...found.leaks.map((m) => make('li', {}, make('button', { onclick: () => explain(m) },
      make('b', { textContent: `${Math.floor(m.before.length / 2) + 1}${m.side === 'w' ? '.' : '…'} ${m.san}` }), ` in ${plural(m.count, 'game')}`, make('span', { textContent: m.said.say.match(/^.*?[.!](?= |$)/)[0] }))))));
  }
  async function explain(m) {
    const id = desk.next();
    desk.face(m.side);
    desk.tell(`You played ${m.san} here…`);
    if (!await desk.goTo(m.before, id)) return;
    await wait(REPLY_MS);
    if (desk.stale(id) || !await desk.goTo([...m.before, m.san], id)) return;
    await wait(REPLY_MS);
    if (desk.stale(id) || !await desk.demonstrate(m.before, m.san, m.said, id)) return;
    desk.tell(m.said.say, { tone: 'bad', buttons: [['Practise them', () => go('practice')], ['Back to the list', results]] });
  }
  return { start, stop() { open = false; }, attempt() {} };
}
