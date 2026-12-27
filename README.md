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
- A chess coach that teaches the Italian Game, on the marble board or a flat one that also works on phones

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

## Lessons

`learn.html` has four parts that share one board:

- **Lesson** is data in `src/lessons`: positions, a question, good answers, tempting mistakes with the moves that punish
  them, and practice positions. When you play something nobody wrote about, the coach works it out.
- **Play** is a game against moves real people play, counted from Lichess games in three strengths. The coach stops you when you slip.
- **Practice** brings back the lesson's positions and your own mistakes, 1, 3, 7, 16, 35 and then 90 days apart.
- **My games** reads your games from Lichess or a PGN file and finds the opening mistakes that cost you the most. Everything
  stays in your browser.

Where things are:

- `src/learn` has the four parts. `src/coach` has the coach, and none of it needs a browser. `judge.js` turns Stockfish's
  scores and lines into plain words. `src/boards` holds the marble board and the flat one, and `src/hand.js` picks up pieces on both.
- `npm test` checks the coach and that every lesson move is legal. `npm run check-lessons` checks the advice against Stockfish.
- `npm run read-coach` prints what the coach says about moves real people played, so you can read it over.
- `node scripts/make-book.mjs` counts those moves into `public/people.json`. The comment at the top says how.
- `node scripts/drive-lesson.mjs` and `node scripts/drive-coach.mjs` use the page in a real browser.

## Chesslop

Chesslop is a series of vertical shorts. A short is data in `films`: one short line of text per shot, and what the board
does with it. No voice, one idea, under 40 seconds, and the end leads back into the start. Drawing needs a graphics card and
ffmpeg.

```bash
node scripts/film/draw.mjs free-pawn shots/films/free-pawn            # draws every frame, and carries on if it stops
node scripts/film/cut.mjs free-pawn shots/films/free-pawn out.mp4     # adds the words and the sound of the pieces
```

`ONLY=held HELD=32` draws just the still pictures, and `cut.mjs` ending in `.jpg` puts them on one sheet, for a quick look.
`npm test` checks the moves and that every line can be read in time.

## Credits

- Models and rooms: [Poly Haven](https://polyhaven.com), CC0
- Chess engine: [Stockfish.js](https://github.com/nmrugg/stockfish.js), GPL-3.0
- Path tracer: [three-gpu-pathtracer](https://github.com/gkjohnson/three-gpu-pathtracer), MIT, on [three.js](https://threejs.org), MIT
- Denoiser: [Intel Open Image Denoise](https://www.openimagedenoise.org) weights, Apache-2.0
- Practice positions and what people play: [Lichess open database](https://database.lichess.org), CC0
- Flat pieces: [Colin M.L. Burnett](https://en.wikipedia.org/wiki/User:Cburnett), GPL-2.0 or later
- Rules: [chess.js](https://github.com/jhlywa/chess.js), BSD-2-Clause
- Typeface: Newsreader, OFL

Stillmate is released under the [GPL-3.0](LICENSE).
