// Puts Stockfish where the browser can load it as a worker.
import { cp, mkdir } from 'node:fs/promises';
await mkdir('public/engine', { recursive: true });
for (const ext of ['js', 'wasm']) await cp(`node_modules/stockfish/bin/stockfish-19-lite-single.${ext}`, `public/engine/stockfish-19-lite-single.${ext}`);
