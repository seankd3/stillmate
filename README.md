# Marble Chess

Chess on a real-looking marble board. The picture is path traced in the browser: light is simulated bouncing around a
photographed room, soaking into the marble and reflecting in the polish.

```bash
npm install
npm run assets   # about 200 MB of CC0 scans from Poly Haven
npm run build
npm start        # http://127.0.0.1:4390, or scripts/play.sh for its own window
```

Needs a browser with WebGPU and a graphics card with about 2 GB free. With less, it switches to smaller textures.

## Controls

Click or drag a piece. Drag the table to look around, scroll to zoom. Arrow keys and Enter also play.
U take back, H hint, V view, R room, P photo mode (click to focus), M sound, N or Esc menu.

## How the picture is made

- `src/stage.js` sets the table. Each object exists twice: once for the rasterizer, once with full-physics materials for the path tracer.
- `src/view.js` draws. A still scene is path traced and denoised at 8, 32, 128 and 512 samples per pixel. While something
  moves, the last traced picture is carried along with the surfaces, corrected by how the rasterized light changed.
- `src/placement.js` works out where every physical piece belongs from the moves played. Undo and loading use the same code.
- `src/pieces.js` moves them. `src/engine.js` talks to Stockfish. `src/main.js` is the game and its controls.

`npm test` checks piece placement against the rules engine. `scripts/shot.sh` drives the real game and takes pictures.

## Credits

Models and rooms: [Poly Haven](https://polyhaven.com), CC0. Chess engine: [Stockfish.js](https://github.com/nmrugg/stockfish.js), GPL-3.0.
Path tracer: [three-gpu-pathtracer](https://github.com/gkjohnson/three-gpu-pathtracer), MIT. Denoiser: Intel Open Image Denoise weights, Apache-2.0.
Typeface: Newsreader, OFL.
