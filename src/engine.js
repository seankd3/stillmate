// Stockfish in a worker, spoken to over UCI.
export const LEVELS = [
  { name: 'Beginner', depth: 1, skill: 0, slip: 0.35 },
  { name: 'Casual', depth: 2, skill: 1, slip: 0.12 },
  { name: 'Club', depth: 5, skill: 6, slip: 0 },
  { name: 'Expert', depth: 9, skill: 12, slip: 0 },
  { name: 'Master', depth: 14, skill: 18, slip: 0 },
  { name: 'Grandmaster', movetime: 2500, skill: 20, slip: 0 },
];

export class Engine {
  #waiting = null;
  #queue = Promise.resolve();

  constructor() {
    this.worker = new Worker('./engine/stockfish-19-lite-single.js');
    this.worker.onmessage = ({ data }) => this.#read(String(data));
    this.worker.onerror = (e) => console.error('Stockfish failed', e.message);
    this.#queue = this.#ask('uci', 'uciok');
  }

  #read(line) {
    const w = this.#waiting;
    if (!w || !line.startsWith(w.until)) return;
    this.#waiting = null;
    w.resolve(line);
  }

  #ask(command, until) {
    return new Promise((resolve) => {
      this.#waiting = { until, resolve };
      this.worker.postMessage(command);
    });
  }

  /** Best move for the position in UCI form, such as "e2e4" or "e7e8q". Searches run one at a time. */
  search(fen, { skill, depth, movetime }) {
    return this.#queue = this.#queue.then(async () => {
      this.worker.postMessage(`setoption name Skill Level value ${skill}`);
      await this.#ask('isready', 'readyok');
      this.worker.postMessage(`position fen ${fen}`);
      const line = await this.#ask(movetime ? `go movetime ${movetime}` : `go depth ${depth}`, 'bestmove');
      return line.split(' ')[1];
    });
  }

  stop() { this.worker.postMessage('stop'); }
}
