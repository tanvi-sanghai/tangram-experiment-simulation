# tangram-experiment-simulation

A browser version of the tangram assistance study ("When to Intervene: Trade-offs Between
Scheduled and Physiology-Triggered Robotic Assistance"). The Wizard-of-Oz parts of the
physical study are replaced by logic that runs in the page.

## Run

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # geometry, puzzle-definition, scoring and simulated-play tests
```

Debug URL options: `?debug` shows the hidden correct-piece score and active time;
`?debug&round=20` shortens rounds to 20 seconds.

## Status

**Phase 1: playable board**
- Seven pieces in the study's colours. Drag, rotate in 45° steps (Q / E or double-click), flip (F).
- On drop, a piece snaps to the shift that lines up the most corners with other pieces; a neutral
  half-unit grid is the fallback. Pieces never snap to the silhouette.
- Solved when the pieces reproduce the target anywhere on the board, which also accepts alternative solutions.
- Correct-piece score: the best match against the reference solution, with identical pieces
  interchangeable and a lone piece scoring nothing. Not shown to players.

**Phase 2: study puzzles and rounds**
- The study's nine puzzles plus a practice square. Each puzzle is generated from its solution sheet
  in the control app's `tangram puzzles/*s.pdf`: every coloured piece is fitted to the scan, the
  pieces are snapped together, and the result is overlaid on the scan to check it. Each slot
  records which coloured piece the sheet puts there, for colour-based hints later.
- Five-minute rounds with a pause-adjusted clock (P to pause; the board is hidden while paused).
  A round ends as solved or time's up, recording active time and correct pieces.

## Units

The side of the square piece = 1, so the full set has area 8. Puzzles are stored as one solution
(a list of slots in puzzle coordinates). The tests check that every slot is a real piece, the slot
areas sum to 8, and slots don't overlap.
