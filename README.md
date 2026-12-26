# Stillmate

Chess on a marble board that looks like a photograph. Hold still and the picture sharpens.

**[Play it in your browser](https://seankennethdoherty.com/play/stillmate/)**

![A marble chess set in a sunlit room](docs/stillmate.webp)

The picture is path traced on your own graphics card: light is simulated bouncing around a photographed room, soaking
into the white marble and reflecting in the polish. Nothing is rendered ahead of time, so you can look from anywhere.

- Play Stockfish at six levels, from Beginner to Grandmaster, or a friend on the same screen
- Four rooms, one lit only by candles
- Photo mode: click to focus, set the blur and the light, save the picture
- Hints, take back, and a saved game

You need a computer with a graphics card and a browser with WebGPU, such as Chrome or Edge. It uses about 2 GB of
graphics memory, or less with smaller textures, which it switches to by itself. If even that does not fit, it draws the
board without tracing, so you can still play.

## Run it yourself

```bash
npm install
npm run build
npm start        # http://127.0.0.1:4390
```

`npm run dev` rebuilds as you edit. `npm test` checks piece placement against the rules engine.

## Controls

Click or drag a piece. Drag the table to look around, scroll to zoom. Arrow keys and Enter also play.
U take back, H hint, V view, R room, P photo mode, M sound, N or Esc menu.

## How the picture is made

- `src/stage.js` sets the table. Each object exists twice: once for the rasterizer, once with full-physics materials for the path tracer.
- `src/view.js` draws. A still scene is path traced and denoised at 8, 32, 128 and 512 samples per pixel. While something
  moves, the last traced picture is carried along with the surfaces, corrected by how the rasterized light changed.
- `src/room.js` unpacks the rooms. Each is a real photo with its full range of brightness, stored as two small pictures.
- `src/placement.js` works out where every physical piece belongs from the moves played. Undo and loading use the same code.
- `src/pieces.js` moves them. `src/engine.js` talks to Stockfish. `src/main.js` is the game and its controls.

`npm run scans` downloads the original scans again and packs them into `public/scans`.

## Credits

- Models and rooms: [Poly Haven](https://polyhaven.com), CC0
- Chess engine: [Stockfish.js](https://github.com/nmrugg/stockfish.js), GPL-3.0
- Path tracer: [three-gpu-pathtracer](https://github.com/gkjohnson/three-gpu-pathtracer), MIT, on [three.js](https://threejs.org), MIT
- Denoiser: [Intel Open Image Denoise](https://www.openimagedenoise.org) weights, Apache-2.0
- Rules: [chess.js](https://github.com/jhlywa/chess.js), BSD-2-Clause
- Typeface: Newsreader, OFL

Stillmate is released under the [GPL-3.0](LICENSE).
