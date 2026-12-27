// Turns a mistake into a position to practise.
import { NAMES } from './judge.js';
import { keyOf } from './people.js';

export const nudge = (san) => (/^O-O/.test(san) ? 'Think about your king.' : `Look at what your ${NAMES[/^[KQRBN]/.test(san) ? san[0].toLowerCase() : 'p']} can do.`);

export function ownCard({ fen, before, san, side, said }) {
  // naming the better move would give the answer away
  const why = said.show.from === 'after' ? ` ${said.say}` : '';
  return {
    id: `own:${keyOf(fen)}`, kind: 'own', side, at: before.join(' '), solution: said.better,
    say: `In your game you played ${san} here.${why} Find something better.`,
    hint: nudge(said.better),
    right: `The coach’s first choice is ${said.better}.`,
  };
}
