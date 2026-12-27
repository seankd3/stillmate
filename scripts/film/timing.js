// When everything in a short happens. The renderer, the editor and the tests all read it from here.
import { Chess } from 'chess.js';

export const FPS = 30;
export const FADE = 0.3;

/** @returns {Array} the shots with their moves, how many frames they move for and hold for, and where they start */
export function plan(film) {
  let sans = [], view = 'board', start = 0;
  return film.shots.map((shot, i) => {
    const cut = shot.at !== undefined || (shot.view ?? view) !== view;
    if (cut && shot.play) throw new Error('Cut first, then play: a move is drawn from the finished picture before it.');
    const before = shot.at?.split(' ') ?? sans;
    sans = shot.play ? [...before, shot.play] : before;
    view = shot.view ?? view;
    const chess = new Chess();
    for (const m of sans) chess.move(m);
    const last = shot.play && chess.history({ verbose: true }).at(-1);
    // as Pieces does it: longer moves take longer
    const landed = last && 0.33 + Math.hypot(last.to.charCodeAt(0) - last.from.charCodeAt(0), last.to[1] - last.from[1]) * 0.05795 * 0.75;
    // a taken piece leaves a little later and has further to go
    const motion = last ? Math.ceil((landed + (last.captured ? 0.5 : 0.06)) * FPS) : 0, hold = Math.round(shot.hold * FPS);
    const out = { ...shot, i, before, sans, view, piece: last?.piece, took: Boolean(last?.captured), landed, motion, hold, start };
    start += motion + hold;
    return out;
  });
}
export const length = (shots) => shots.at(-1).start + shots.at(-1).motion + shots.at(-1).hold;
