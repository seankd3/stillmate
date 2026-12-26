// The Italian Game, told as data. A step shows the position after the moves in `at`.
//   A step with an `answer` waits for the learner. `also` holds other good moves, `wrong` holds tempting mistakes with the
//   moves that punish them, and any other move gets `otherwise`.
//   `points` and `arrows` are drawn on the board. `along` flies the camera down a line between two squares.
// `npm test` checks every move is legal. `npm run check-lessons` checks the advice against Stockfish.
export default {
  id: 'italian',
  title: 'The Italian Game',
  signature: 'Bc4', // the move that makes it this opening, suggested whenever it's sound
  steps: [
    {
      at: '', points: ['d4', 'e4', 'd5', 'e5'],
      say: 'A good opening does three jobs. Take space in the middle. Bring out your pieces. Get your king safe. Learn the jobs and you won’t need to memorise much.',
    },
    {
      at: '', points: ['d4', 'e4', 'd5', 'e5'],
      say: 'You have the white pieces. Which move takes space in the middle and also makes room for your queen and a bishop?',
      hint: 'Move the pawn in front of your king two squares.',
      answer: 'e4', right: 'Your pawn stands in the middle, and your queen and bishop have a way out.', rightArrows: ['d1h5', 'f1a6'],
      also: {
        d4: 'Also a great first move. Champions play it all the time. This lesson follows the other one, so let’s start with the king’s pawn.',
        c4: 'A real opening, called the English. This lesson starts with the king’s pawn instead.',
        Nf3: 'A good, flexible move. This lesson starts with the king’s pawn instead.',
      },
      wrong: {
        f3: { line: 'e5 g4 Qh4#', arrows: ['h4e1'], say: 'This opens a path straight to your king. One more careless pawn move and the game is over.' },
        g4: { line: 'e5 f3 Qh4#', arrows: ['h4e1'], say: 'This opens a path straight to your king. One more careless pawn move and the game is over.' },
      },
      otherwise: 'You’re allowed to play that, but there’s a move that does more in the middle. Look at the four marked squares.',
    },
    {
      at: 'e4 e5', points: ['e5'],
      say: 'Black does the same. The pawn on e5 has no guard yet. Bring out a piece that attacks it.',
      hint: 'Your knight on the king’s side can jump toward the middle.',
      answer: 'Nf3', right: 'One move, two jobs. Your knight is out, and Black has to deal with the threat.', rightArrows: ['f3e5'],
      also: {
        d4: 'That does attack the pawn, and people play it. But after Black takes, your queen often comes out early and gets chased. The knight is smoother.',
      },
      wrong: {
        f4: { line: 'exf4', arrows: ['e5f4'], say: 'The King’s Gambit! It’s exciting, but Black just takes a pawn, and your king is less safe. Learn the calm move first.' },
        Qh5: { line: 'Nc6 Bc4 g6', arrows: ['g6h5'], say: 'It attacks the pawn, and it even threatens a quick checkmate. But Black blocks with a pawn, and now your queen has to run. Black gained time for free.' },
      },
      otherwise: 'That piece isn’t attacking the pawn on e5. Which one can?',
    },
    {
      at: 'e4 e5 Nf3 Nc6', points: ['f7'],
      say: 'Black guards the pawn. Now look at f7. Only the king protects it, so it’s the softest spot in Black’s camp. Which piece can take aim at it?',
      hint: 'Your bishop on the king’s side can see f7 from c4.',
      answer: 'Bc4', right: 'This is the Italian Game. People have played it for over 400 years, because every piece gets a good job.', rightArrows: ['c4f7'], along: 'c4f7',
      also: {
        Bb5: 'A great move. That’s the Ruy Lopez, and it deserves its own lesson. Today the bishop aims at f7 instead.',
        d4: 'A good move, called the Scotch. Today we aim at f7 instead.',
      },
      wrong: {
        Ng5: { line: 'Qxg5', arrows: ['d8g5'], say: 'The knight does aim at f7. But Black’s queen just takes it. Before you land on a square, check who is watching it.' },
        Nxe5: { line: 'Nxe5', arrows: ['c6e5'], say: 'The pawn has a guard now. You gave a knight and got one pawn back.' },
      },
      otherwise: 'That doesn’t aim at f7. Look along the diagonals.',
    },
    {
      at: 'e4 e5 Nf3 Nc6 Bc4 Bc5', arrows: ['c5f2'],
      say: 'Black copies you and aims at your soft spot, f2. Two jobs done. Now do the third one.',
      hint: 'Castle. Move your king two squares toward the rook.',
      answer: 'O-O', right: 'Castling moves two pieces in one turn. The king hides in the corner, and the rook helps guard f2.', rightArrows: ['f1f2'],
      also: {
        c3: 'A strong move, and the main choice of many experts. We’ll get to it soon. While you’re learning, castle as early as you can.',
        d3: 'A good move, and you’ll play it soon. Castle first, while it’s easy.',
      },
      wrong: {
        Ng5: { line: 'Qxg5', arrows: ['d8g5'], say: 'Two pieces aim at f7 now, but Black’s queen takes the knight for free. Check who is watching the square first.' },
        'Bxf7+': { line: 'Kxf7', arrows: ['e8f7'], say: 'You won a pawn and lost a bishop. One attacker isn’t enough. Bring more friends first.' },
        Nxe5: { line: 'Nxe5', arrows: ['c6e5'], say: 'Black’s knight guards that pawn. You gave a knight and got one pawn back.' },
      },
      otherwise: 'Your king is still standing in the middle. Which move tucks it away?',
    },
    {
      at: 'e4 e5 Nf3 Nc6 Bc4 Bc5 O-O Nf6', arrows: ['f6e4'],
      say: 'Black’s knight attacks your pawn on e4. Guard it with a move that also lets your other bishop out.',
      hint: 'A small step by the pawn in front of your queen.',
      answer: 'd3', right: 'One small move, two jobs. The pawn on e4 has a guard, and the bishop on c1 can come out.', rightArrows: ['d3e4', 'c1g5'],
      also: {
        Re1: 'That guards the pawn, and it’s a fine move. The other way also frees your bishop.',
        Nc3: 'That guards the pawn and brings out a piece. Good! The other way also frees your bishop.',
      },
      otherwise: 'There’s a move that guards e4 and opens a path for the bishop on c1. Look for a small one.',
    },
    {
      at: 'e4 e5 Nf3 Nc6 Bc4 Bc5 O-O Nf6 d3 d6 c3 O-O', arrows: ['c3d4', 'd3d4'],
      say: 'Black finishes the same jobs. The little move to c3 prepares a push to d4, so you can take more of the middle later. That’s it. Your opening is done, and your game is healthy.',
    },
    {
      at: 'e4 e5 Nf3 Nc6 Bc4 Nd4', points: ['e5'],
      say: 'Now a trap. We’re back at move three, and Black plays something odd. The pawn on e5 looks free. What would you play?',
      hint: 'You don’t have to take the pawn. Your knight can trade itself for the black one.',
      answer: 'Nxd4', right: 'Calm and strong. Black used two moves on that knight, and you just swapped it off. You’re ahead.',
      also: {
        'O-O': 'Calm and strong. You ignored the bait and got your king safe. Trading knights is just as good, so let’s see it.',
        Nc3: 'You ignored the bait. Good. Trading knights is a bit stronger.',
      },
      wrong: {
        Nxe5: { line: 'Qg5 Nxf7 Qxg2 Rf1 Qxe4+ Be2 Nf3#', arrows: ['f3e1'], say: 'That’s the bait. Black’s queen attacks your knight and your pawn on g2 at the same time. Grab more, and a knight checkmates you while your own pieces block your king in.' },
      },
      otherwise: 'You didn’t fall for it, but there’s something stronger. What can your knight on f3 do?',
    },
    {
      at: 'e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5 Qg5 Nxf7 Qxg2 Rf1 Qxe4+ Be2 Nf3#', unlessTried: 'Nxe5', arrows: ['f3e1'],
      say: 'This is what Black was hoping for. You take the pawn, the queen jumps out, you grab more, and a knight checkmates you.',
    },
    {
      at: 'e4 e5 Nf3 Nc6 Bc4 Nd4 Nxd4 exd4',
      say: 'Remember one thing from this. Before you take anything, ask: what does my opponent want me to do?',
    },
  ],
  // From the Lichess puzzle database (CC0). `at` ends with Black's mistake. `solution` starts with the learner's move.
  practice: [
    {
      id: 'P5eGb', rating: 1287, at: 'e4 e5 Nf3 Nc6 Bc4 d5 exd5 Nce7 Nc3 Nf6 Nxe5 Bg4 d6 Bxd1', solution: 'Bxf7#',
      say: 'Black just took your queen. Don’t panic. What can you do?',
      hint: 'Look at f7. Your knight on e5 is watching it too.',
      right: 'Checkmate. The knight protects the bishop, so the king can’t take it.',
    },
    {
      id: 'fHqvY', rating: 1158, at: 'e4 e5 Nf3 Nc6 Bc4 h6 d4 f6 dxe5 fxe5 Nxe5 Nxe5 Qh5+ Ke7', solution: 'Qxe5#',
      say: 'Black’s king walked out into the open. Finish the game.',
      hint: 'One capture gives check and leaves the king nowhere to go.',
      right: 'Checkmate. This is why we tuck our own king away early.',
    },
    {
      id: '2MZG9', rating: 1206, at: 'e4 e5 Nf3 Nc6 Bc4 d6 d4 Bg4 Nc3 Nxd4 Nxe5 Nh6 Bxh6 Bxd1', solution: 'Bxf7+ Ke7 Bg5#',
      say: 'Your queen is gone again. Find the forced win, two moves deep.',
      hint: 'Start with a check on f7. Then use your other bishop.',
      right: 'Checkmate without a queen. Pieces that are out beat pieces that are home.',
    },
    {
      id: 'CiA8U', rating: 1289, at: 'e4 e5 Bc4 Nf6 Nf3 Nc6 Ng5 d5 exd5 Nxd5 d4 Be7 Nxf7 Kxf7 Qf3+ Kg6 Bxd5 Nxd4', solution: 'Qf7#',
      say: 'Black took a pawn and attacks your queen. Is there something better than saving it?',
      hint: 'Your bishop on d5 already guards f7.',
      right: 'Checkmate. Always look for checks before you run away.',
    },
    {
      id: 'kAR5z', rating: 1305, at: 'e4 e5 Nf3 Nc6 Bc4 d6 O-O Bg4 Nc3 h5 Nxe5 Bxd1', solution: 'Bxf7+ Ke7 Nd5#',
      say: 'You’ve seen this idea. Black took the queen. What now?',
      hint: 'Check on f7 first. Then a knight finishes it.',
      right: 'Checkmate. This pattern is called Légal’s mate, after a French master from the 1700s.',
    },
    {
      id: 'gMkdK', rating: 1296, at: 'e4 e5 Bc4 Nf6 d4 exd4 Nf3 Nc6 O-O Nxe4 Re1 d5 Nc3 dxc3 Bxd5 Ne7', solution: 'Bxf7+ Kxf7 Qxd8',
      say: 'Only the king guards Black’s queen. How do you pull him away?',
      hint: 'Give up your bishop with check.',
      right: 'You gave a bishop and won a queen. A piece with two jobs can be pulled off one of them.',
    },
    {
      id: 'bxd2y', rating: 1310, at: 'e4 e5 Nf3 Nc6 Bc4 h6 d4 exd4 Nxd4 Qe7 O-O Nf6 Nf5 Qxe4', solution: 'Re1 Qxe1+ Qxe1+',
      say: 'Black’s queen grabbed a pawn. Look at where the king is standing.',
      hint: 'The queen and king are on the same line. Put a rook on it.',
      right: 'The queen can’t step aside, because the king is behind it. That’s called a pin.',
    },
    {
      id: 'MKzPv', rating: 1308, at: 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 b5 Bxb5 Qxd5 Qe2 Bd6 Nxf7 Kxf7', solution: 'Bc4 Nd4 Bxd5+',
      say: 'One more pin. Which line do Black’s queen and king share?',
      hint: 'They share a diagonal, and your bishop can get onto it.',
      right: 'The Italian bishop, back on its favourite square, wins the queen.',
    },
  ],
};
