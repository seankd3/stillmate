// Prints the lesson as a script for the person who reads it aloud, with what the board shows beside each part.
import lesson from '../src/lessons/italian.js';
const board = (s) => (s ? s.replace(/(\S+) ?(\S+)? ?/g, (_, a, b, i) => `${s.slice(0, i).split(' ').filter(Boolean).length / 2 + 1}. ${a}${b ? ` ${b}` : ''} `).trim() : 'Starting position');
console.log(`# ${lesson.title}\n`);
for (const [i, s] of lesson.steps.entries()) {
  console.log(`## ${i + 1}\n\n*Board: ${board(s.at)}*\n\n${s.say}\n`);
  if (!s.answer) continue;
  console.log('*Pause. Let the viewer think.*\n');
  for (const [san, w] of Object.entries(s.wrong ?? {})) console.log(`*Tempting mistake: ${san}, then ${w.line}*\n\n${w.say}\n`);
  console.log(`*Answer: ${s.answer}*\n\n${s.right}\n`);
}
