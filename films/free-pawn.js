// A chesslop short, told as data. Each shot is one short line of text and what the board does with it.
//   `play` makes a move, `at` cuts to the position after these moves, and `view` cuts to 'board', or close on a square.
//   `hold` is how long the finished picture stays, in seconds. Leave time to read, and more after a question.
// The last line should lead back into the first, because shorts loop. `npm test` checks the moves and the reading time.
export default {
  id: 'free-pawn',
  title: 'The free pawn that loses the game',
  shots: [
    { at: 'e4 e5 Nf3 Nc6 Bc4 Nd4', view: 'e5', points: ['e5'], text: 'This pawn looks free.', hold: 2.2 },
    { view: 'board', points: ['e5'], text: 'Take it?', hold: 1.8 },
    { play: 'Nxe5', text: 'You take it.', hold: 1.2 },
    { play: 'Qg5', arrows: ['g5e5', 'g5g2'], text: 'The queen hits two things.', hold: 1.9 },
    { play: 'Nxf7', arrows: ['f7h8'], text: 'You get greedy.', hold: 1.4 },
    { play: 'Qxg2', arrows: ['g2h1'], text: 'So does Black.', hold: 1.3 },
    { play: 'Rf1', text: 'You save the rook.', hold: 1.7 },
    { play: 'Qxe4+', arrows: ['e4e1'], text: 'Check.', hold: 0.9 },
    { play: 'Be2', text: 'You block.', hold: 1 },
    { play: 'Nf3#', arrows: ['f3e1'], text: 'Checkmate.', hold: 1.5 },
    { view: 'e1', points: ['d1', 'd2', 'e2', 'f1', 'f2'], text: 'Trapped by your own pieces.', hold: 2.5 },
    { at: 'e4 e5 Nf3 Nc6 Bc4 Nd4', view: 'board', points: ['e5'], text: 'Take two. What’s better?', hold: 2.4 },
    { play: 'Nxd4', text: 'Trade the knights.', hold: 1.2 },
    { play: 'exd4', text: 'Now you’re ahead.', hold: 1.6 },
    { text: 'Looks free? Ask why.', big: true, hold: 2.4 },
  ],
};
