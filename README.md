# tangram-experiment-simulation

A browser version of the tangram assistance study ("When to Intervene: Trade-offs Between
Scheduled and Physiology-Triggered Robotic Assistance"). The Wizard-of-Oz parts of the
physical study are replaced by logic that runs in the page.

## Run

```bash
npm install
npm run dev      # http://localhost:5173  (#/study, #/play, #/results)
npm test         # geometry, puzzles, scoring, simulated play, hints, robot and sensing
```

Production build: `npm run build` (output in `dist/`, relative paths, works at any address).
`npm run preview` serves it locally.

## Running the study

The site is static: `npm run build` produces `dist/`, which any web host can serve.

- Best on a laptop or tablet. Phones held upright get a notice to turn sideways.
- The Bluetooth heart-rate option needs Chrome or Edge, on `localhost` or HTTPS.
- Answers stay in each participant's browser. Participants download a JSON file at the end and
  send it to the researcher, who combines the files at `#/results`. Exports record the round length
  and debug mode, and `#/results` flags test runs.

Debug URL options: `?debug` shows the hidden correct-piece score and active time;
`?debug&round=20` shortens rounds to 20 seconds. Debug mode also shows the round's event log and, in the adaptive condition, the detector's
reading with buttons to simulate a heart-rate rise or a signal dropout.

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

**Phase 3: assistance**
- Assistance selector: none, scheduled (every 30 s of active time, nine offers per
  five-minute round) or adaptive (Phase 4).
- Coach (`src/assist/hints.ts`): no model, just geometry and fixed rules. At each offer it compares
  the board with the stored solution: which pieces sit correctly relative to each other (or, with one
  piece out, whether it is turned to fit), the piece the player last touched, and what has already been
  offered. It picks the next step: a slot touching the build, preferring the piece the player is
  handling, then one the operator's hints cover, then big pieces; with nothing built yet, a large
  triangle to start from.
- Each offer is one kind of help, as in the lab. If the next step needs a significant piece (a large
  or medium triangle, or the parallelogram) that is still in the tray, the on-screen arm brings it to
  the delivery area without turning it, then a short note says "The robot brought you the … Use this
  piece next." and the piece is outlined until the player picks it up. The arm is drawn behind the
  target card and the pieces, faint while idle, so it never covers the puzzle. Otherwise a text hint (with a chime), chosen from the
  operator's hint reference (`src/assist/hintLibrary.ts`: 146 puzzle hints and 3 shared ones) the way
  the operator was told to:
  - mistakes first: a piece touching the build (or inside the shape) that doesn't fit it gets
    "One piece is in the wrong spot." (or "Try rotating that piece." when it is in its spot but turned
    wrong), then a hint naming the piece and where it belongs, taking turns between mistakes. The coach
    never moves on to a "next" piece while the build has a mistake, so a hint never implies that a wrong
    build is right;
  - "You are very close - keep going." with one piece left;
  - otherwise the first unused hint, in the reference's broad-to-specific order, that is about the
    next piece and names no other piece that isn't in place yet; a step that comes up again gets the
    next, more specific hint;
  - only when no preset fits (or the player swapped same-shape pieces, so the sheet's colours no longer
    apply) a hint generated from the geometry: where the piece goes relative to a placed one, and how
    to turn or flip it.
  The round clock pauses while the arm moves. Every hint is logged with its source and reference number.
- Help waits until the player has finished what they are doing (no drag, 1.5 s since their last
  move), or at most 8 s. Detection and delivery times are logged separately.
- Every round keeps an append-only event log: moves, rotations, flips, pauses, hints, robot
  fetches and the outcome.

**Phase 4: adaptive assistance**
- Detector (`src/sensing/arousal.ts`) ported from `live_arousal_assessment` in the control app's
  `watch_core.py`: flags a rise of ≥ 5 bpm in the 15 s median heart rate against the 60 s before,
  and reports a weak or poorly attached signal as unreliable. Its Python tests are ported too.
- Trigger rule: help when the flag goes up, and again if it is still up 15 s after the last
  delivery. Delivery uses the same hints and robot as the scheduled condition.
- Signal sources:
  - **Heart-rate strap (Bluetooth):** any standard Bluetooth heart-rate monitor, through Web
    Bluetooth (Chrome or Edge). The packet parser is ported from `watch_core.py`.
  - **Simulated heart rate:** a resting level with noise and a rise of about 10 bpm roughly once a minute.
  - **Play behaviour (no sensor):** flags when there has been no progress for 25 s and the player
    is either making rapid trial-and-error moves or idle. This is not physiology.
- Signal loss in an adaptive round pauses the round and logs it, with no fallback to another policy.
  The round resumes on its own once the detector trusts the signal again.
- On simulated heart rate, adaptive help fires about 5 times per five-minute round (2–8 across
  seeds), against 9 for scheduled.

**Phase 5: study flow** (`#/study`)
- Consent, then background questions (age, gender, expected efficacy), instructions and an optional
  heart-rate sensor (without one, the adaptive session uses the behaviour signal). Then a practice
  puzzle (which can be skipped; the participants file records `practice_result` as `skipped`), three sessions of three puzzles with a break between sessions, and the final questionnaire.
- Condition order: each participant gets one of the six orders of the three conditions at random
  (seeded by the participant code, so it is reproducible), and each condition stays a block of three
  puzzles. A seeded shuffle assigns the nine puzzles. (The lab cycled the orders by participant number.) A researcher can set the code with
  `?participant=P07`; otherwise a random `W####` code is used.
- Questionnaires use the lab app's wording (`subject.js`): NASA-TLX after every puzzle, plus
  helpfulness, timing, seamlessness and frustration relief after assisted puzzles, and the final
  trust and reliance items. Overall workload averages the six items with performance reversed, as in the paper.
- Progress is saved in this browser after every step. A reload mid-puzzle restarts that puzzle and
  records the extra attempt. "Stop the study" deletes the saved answers.

**Phase 6: data and results**
- At the end of the study, participants can download their data: a JSON export (the full record,
  re-loadable) and CSVs. The CSVs are rounds (outcome, help received, questionnaire answers, workload),
  events (the full log) and participants (background and final answers).
- The thank-you screen shows the participant's results next to the final paper's tables
  (`src/study/paperResults.ts`, from `paper/aamas2027/main.tex` in the control app, n = 24): completion,
  correct pieces, duration, workload items and 0–100 workload, assistance ratings, and end-of-study ratings.
- `#/results` (for researchers) loads several participants' JSON files, computes the same tables the
  paper's way (each participant's three puzzles averaged per condition, then mean and SD across
  participants), and downloads pooled CSVs. Files are read in the browser and never uploaded.
- The "scheduled" condition is labelled "Constant (every 30 s)", as in the final paper.

**Phase 7: polish**
- Touch: keyboard hints are hidden on touch screens, double-tap rotates, and controls get larger.
- Small screens: tighter layout, plus a notice on phones held upright.
- Page description, theme colour and a tangram icon.
- Relative build paths, so `dist/` works at any address.
- Each study records its round length and debug mode, so test runs can't pass as real data.

**Redesign**
- Double-click or double-tap a piece to rotate it 45°, with a short turn animation (detected on the board,
  since dragging captures the pointer); a click that doesn't move a piece is no longer logged as a move.
- A lighter look: bundled Figtree font, softer piece colours (same colour names as the hints), a white board
  sized to fit the window, a faint robot arm that becomes solid while it brings a piece.

## Units

The side of the square piece = 1, so the full set has area 8. Puzzles are stored as one solution
(a list of slots in puzzle coordinates). The tests check that every slot is a real piece, the slot
areas sum to 8, and slots don't overlap.
