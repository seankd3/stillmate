// Stockfish outside the browser, with the same `analyse` as src/engine.js.
import { spawn } from 'node:child_process';
import { readInfo } from '../src/engine.js';

export class NodeEngine {
  #out = '';
  #done = () => {};
  #queue = Promise.resolve();
  constructor() {
    this.process = spawn(process.execPath, ['node_modules/stockfish/bin/stockfish-19-lite-single.js']);
    this.process.stdout.on('data', (d) => { this.#out += d; if (/^bestmove.*\n/m.test(this.#out)) this.#done(); });
    this.process.stdin.write('uci\n');
  }
  analyse(fen, { depth }) {
    return this.#queue = this.#queue.then(async () => {
      this.#out = '';
      const finished = new Promise((r) => { this.#done = r; });
      this.process.stdin.write(`ucinewgame\nposition fen ${fen}\ngo depth ${depth}\n`);
      await finished;
      return readInfo(this.#out.split('\n').filter((l) => / score .* pv /.test(l) && !/bound/.test(l)).at(-1));
    });
  }
  stop() { this.process.kill(); }
}
