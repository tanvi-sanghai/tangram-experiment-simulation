# tangram-experiment-simulation

A browser version of the tangram assistance study ("When to Intervene: Trade-offs Between
Scheduled and Physiology-Triggered Robotic Assistance"). The Wizard-of-Oz parts of the
physical study are replaced by logic that runs in the page.

## Run

```bash
npm install
npm run dev      # http://localhost:5173  (add ?debug to see the hidden correct-piece score)
npm test         # geometry, puzzle-definition and scoring tests
```

## Status

Phase 1 (playable board) is done:

- Seven pieces in the study's colours. Drag, rotate in 45° steps (Q / E or double-click), flip (F).
- Pieces snap to each other's corners or to a neutral half-unit grid, never to the silhouette.
- Solved when the pieces reproduce the target anywhere on the board, which also accepts alternative solutions.
- Correct-piece score: the best match against the stored solution, with identical pieces
  interchangeable. Not shown to players.
- Puzzles: study puzzle 2 (traced from `2s.pdf`) and a practice square.

## Units

The side of the square piece = 1, so the full set has area 8. Puzzles are stored as one solution
(a list of slots in puzzle coordinates). The tests check that every slot is a real piece, the slot
areas sum to 8, and slots don't overlap.
