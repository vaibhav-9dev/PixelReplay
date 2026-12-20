# PixelReplay — 16×16 Pixel Art Studio

A browser-based pixel art editor built with semantic HTML, CSS Grid, and vanilla JavaScript. No canvas, UI framework, or drawing library is used.

## Run locally

1. Download or clone this project.
2. Open `index.html` in a modern browser. (A local static server is also fine.)
3. Paint by clicking or dragging across the 16×16 grid. Choose a palette color or custom color, or switch to Eraser.

## Features

- 256 DOM cells rendered with CSS Grid and a single delegated set of pointer listeners on the parent grid.
- Click-and-drag painting with pointer capture, plus pointer-up/cancel/blur cleanup.
- Palette, custom color input, and eraser.
- Stroke-level Undo/Redo, `Ctrl+Z` / `Ctrl+Y`, and redo-branch invalidation after a new edit.
- Animated time-lapse replay at 1×, 2×, or 4×. Editing is disabled during playback; speed changes take effect on the next replay step.
- Automatic localStorage persistence of the board, undo/redo stacks, selected tool/color, and replay timeline.
- Clear Board is recorded as an undoable action and cancels an active replay.

## How Undo/Redo stores a drag stroke

`activeStroke` is a transaction with a `changes` array. For a drag across five previously untouched cells, one object is pushed to `undoStack`, not five separate history entries:

```js
{
  changes: [
    { index: 17, before: null, after: "#ff5c5c" },
    { index: 18, before: null, after: "#ff5c5c" },
    { index: 19, before: null, after: "#ff5c5c" },
    { index: 20, before: null, after: "#ff5c5c" },
    { index: 21, before: null, after: "#ff5c5c" }
  ]
}
```

`paintCell()` uses `visitedThisStroke`, a `Set` of cell indices. A cell is only recorded once during a stroke, so moving over the same cell again cannot replace its original `before` color. `finishStroke()` commits the transaction. `recordAction()` pushes it to `undoStack` and clears `redoStack`, which correctly discards the redo branch after a new edit.

Undo applies each change's `before` value and moves the transaction to `redoStack`. Redo applies `after` and moves it back to `undoStack`.

## Replay data structure and behavior

Replay does **not** read `undoStack`. `replayLog` is a separate chronological event log. It contains `stroke`, `undo`, and `redo` events, so replay can reproduce the actual visible result even if the user undid or redid edits. Clear Board is recorded as a normal stroke whose `after` values are `null`.

- `replay()` snapshots `replayLog`, clears the visible board, and starts the event sequence.
- `runNextReplayEvent()` applies one event, updates progress, and schedules the next step.
- The timeout delay is calculated from `currentSpeed` each step. Changing the speed selector during playback therefore changes the next delay.
- Clear Board calls `stopReplay()` first if playback is active, then records the clear as a new undoable action. The replay timer is cancelled and cannot continue painting over the cleared board.
- Stop Replay cancels the timer and re-enables editing.

## README questions

**Q1. When dragging across five cells, what is pushed to `undoStack`?**

One stroke transaction object with five `{ index, before, after }` records. `visitedThisStroke` prevents duplicate cell records, preserving each cell's original pre-stroke color.

**Q2. Does replay use `undoStack`? What if speed changes or Clear Board is clicked?**

No. Replay uses `replayLog`, which stores the timeline independently. The speed handler updates `currentSpeed`, which is read again before scheduling every next step. Clear Board cancels the active timeout via `stopReplay()`, then creates an undoable clear transaction. The user can undo that clear.

## Validation and evidence

The project uses no external JavaScript dependencies. To validate it, open DevTools and check the Console while painting, undoing, redoing, changing replay speed, refreshing, and clearing during playback. Add your own screenshots or a short screen recording here after running it:

```md
![PixelReplay screenshot](screenshots/pixelreplay.png)
```

## Deployment

This is a static site. Deploy the project folder using GitHub Pages, Netlify, or Vercel. For GitHub Pages, push the files to a repository, then choose **Settings → Pages → Deploy from a branch**, select the branch and root folder, and save.
