# PixelReplay — 16 × 16 Pixel Art Studio

PixelReplay is a small browser-based pixel editor. It uses a 16 × 16 grid of regular HTML elements, so every pixel is a DOM element styled with CSS. The project is written in plain HTML, CSS and JavaScript. It does not use Canvas, React or a drawing library.

# Live Link
https://pixelreplay-eight.vercel.app/
## 1. Run the project

No installation or build step is needed.

1. Download and extract the project folder.
2. Open `index.html` in a recent browser.
3. Select a colour and draw on the grid with the left mouse button.
4. Use **Undo**, **Redo** or **Replay artwork** to try the history features.

The project files are:

| File | Purpose |
| --- | --- |
| `index.html` | Page structure, toolbar, palette, grid container and controls |
| `styles.css` | Layout, CSS Grid, pixel appearance and responsive styling |
| `app.js` | Grid creation, pointer handling, drawing, history, replay and saving |
| `README.md` | Project notes and answers to the assignment questions |

## 2. Features

- A 16 × 16 grid containing 256 DOM-based pixels.
- Click once to colour a cell, or hold and drag to paint several cells.
- A preset colour palette, a custom colour input and an eraser.
- Undo and redo buttons, with `Ctrl + Z` and `Ctrl + Y` shortcuts. On macOS, the Command key is also supported.
- A new edit after Undo clears the redo branch.
- A time-lapse replay with 1×, 2× and 4× speeds.
- Editing is disabled while replay is running. Replay can also be stopped.
- The board, history, selected tool/colour and replay timeline are saved in `localStorage`.
- Clear Board is itself an undoable action.

## 3. How the grid and pointer handling work

`createGrid()` creates 256 `div.pixel` elements and appends them to the `#pixelGrid` container. Each cell receives a `data-index` value from `0` to `255`. CSS lays these elements out with 16 equal columns.

The pointer listeners are attached to the parent grid, not to every cell:

- `pointerdown` starts a stroke and paints the first cell.
- `pointermove` finds the cell currently under the pointer and paints it while a stroke is active.
- `pointerup`, `pointercancel` and `lostpointercapture` finish the stroke.
- A `window`-level `pointerup` and the window `blur` handler provide additional cleanup if the pointer is released outside the grid or the browser loses focus.

`setPointerCapture()` keeps pointer events associated with the grid during a drag. While capture is active, `document.elementFromPoint()` is used to identify the actual cell underneath the pointer.

## 4. Undo and redo data structure

The editor uses two arrays:

```js
const undoStack = [];
let redoStack = [];
```

A complete drag is treated as one action. During the drag, `activeStroke` collects the changed cells. When the pointer is released, `finishStroke()` sends that action to `recordAction()`.

Each changed cell is stored as:

```js
{
  index: 17,
  before: null,
  after: "#ff5c5c"
}
```

- `index` identifies the cell in the 256-element board array.
- `before` is the cell's colour before this stroke. `null` means it was empty.
- `after` is the colour applied by the stroke. `null` means the cell was erased.

### Question 1 — What exactly is pushed to `undoStack` when I drag across five cells?

If the five cells were empty and the selected colour was `#ff5c5c`, one action object is pushed, containing five cell changes. The five changes below are illustrative; the actual `index` values depend on where the drag takes place.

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

So it is **one history entry for the whole drag**, rather than five separate entries. If a cell already had a colour, its `before` field contains that original colour instead of `null`.

`paintCell()` uses a `Set` named `visitedThisStroke`:

```js
if (!activeStroke || visitedThisStroke.has(index)) return;
visitedThisStroke.add(index);

const before = board[index];
const after = activeTool === "eraser" ? null : activeColor;
```

The index is added to the set on its first visit. If the pointer passes over that same cell again during the same drag, the function returns before creating another change. This means the original `before` value cannot be overwritten by a later visit.

When the stroke ends, `recordAction(activeStroke)` commits it:

```js
function recordAction(action) {
  if (action.changes.length === 0) return;

  undoStack.push(action);
  redoStack = [];

  replayLog.push({
    type: "stroke",
    action: structuredClone(action)
  });
}
```

Clearing `redoStack` here is important. For example, if I draw A, draw B, undo B, and then draw C, B is no longer available to redo. The new edit creates a different history branch.

### How Undo and Redo work

`undo()` removes the most recent action from `undoStack`, applies every cell's `before` value, and moves the action to `redoStack`.

`redo()` takes the most recent action from `redoStack`, applies every cell's `after` value, and moves the action back to `undoStack`.

The `applyChanges()` function is shared by both operations, so the same recorded cell changes are used in both directions.

## 5. Replay data structure

### Question 2 — Does replay read from `undoStack` or a separate log?

Replay reads from **`replayLog`**, not from `undoStack`.

The two structures have different jobs:

- `undoStack` and `redoStack` represent the current undo/redo position.
- `replayLog` records the sequence of user-visible history operations in chronological order.

The replay log can contain three event types:

```js
{ type: "stroke", action: /* recorded stroke */ }
{ type: "undo" }
{ type: "redo", action: /* redone stroke */ }
```

A stroke event stores a copy of the action. An Undo event tells replay to reverse the most recently active stroke. A Redo event tells replay to apply the stored stroke again.

`buildReplaySteps()` reads these events and expands them into individual cell changes. `replay()` clears the displayed board and starts applying those steps in order. `applyReplayEvent()` changes one cell at a time, and `runNextReplayEvent()` schedules the next step.

This is why replay can show the editing sequence, including Undo and Redo, rather than merely drawing the final state from a snapshot.

### What happens if I change the replay speed?

The speed selector updates `currentSpeed`:

```js
replaySpeed.addEventListener("change", () => {
  currentSpeed = Number(replaySpeed.value);
});
```

At the end of each replay step, `runNextReplayEvent()` reads the current value when it schedules the next timeout:

```js
replayTimer = setTimeout(
  runNextReplayEvent,
  Math.max(20, 135 / currentSpeed)
);
```

Therefore, changing from 1× to 4× during playback changes the delay used for the next step. The replay does not need to restart.

### What happens if I click Clear Board during replay?

`clearBoard()` first checks whether replay is active. If it is, it calls `stopReplay()`. That function clears the pending timeout using `clearTimeout(replayTimer)`, resets the replaying state and re-enables the grid. Only after playback has stopped does `clearBoard()` create and record the clear action.

The clear is stored as a normal undoable action: each non-empty cell has its previous colour in `before` and `null` in `after`. As a result, I can use Undo to restore the artwork that was on the board when Clear Board was pressed.

## 6. Saving and restoring work

`saveState()` stores the following values under the `pixelreplay-v1` key:

- `board`
- `undoStack`
- `redoStack`
- `replayLog`
- `activeColor`
- `activeTool`

`loadState()` reads and parses that value when the page starts. It checks the board length and validates the saved colour before using the saved settings. The grid is then created and rendered from the restored board.

The data is stored in the browser's local storage. It stays in that browser on that device; it is not uploaded to a server or automatically shared with another device. Clearing browser site data can remove the saved drawing.

## 7. Keyboard controls

| Key | Action |
| --- | --- |
| `Ctrl + Z` / `Cmd + Z` | Undo |
| `Ctrl + Y` / `Cmd + Y` | Redo |
| `B` | Select Brush |
| `E` | Select Eraser |

Keyboard shortcuts are ignored while typing in an input, textarea or select element.

## 8. Testing checklist

Use this checklist before submission:

- [ ] Click one cell and confirm that it changes colour.
- [ ] Drag across several cells and confirm that the full stroke is one Undo action.
- [ ] Pass over the same cell more than once in one drag, then Undo and check that its original colour returns.
- [ ] Undo, then Redo, and check that the stroke is restored.
- [ ] Undo, make a different edit, and confirm that Redo is no longer available.
- [ ] Test the eraser and custom colour picker.
- [ ] Start replay and change its speed while it is running.
- [ ] Start replay and press Clear Board; confirm that replay stops and the board stays clear.
- [ ] Refresh the page and confirm that the board and history are restored.
- [ ] Check the browser developer console for errors.

For a quick JavaScript syntax check, run this from the project folder if Node.js is installed:

```bash
node --check app.js
```

This checks JavaScript syntax; it does not replace testing the app in a browser.

## 9. Screenshots / recording

Add your own screenshot or a short screen recording after running the project. For example, create a `screenshots` folder and save a screenshot as `pixelreplay.png`, then use:

```md
![PixelReplay running in the browser](screenshots/pixelreplay.png)
```

A useful submission screenshot should show the artwork on the grid and the tool/history controls. A short recording can demonstrate drawing a stroke, undoing it, redoing it and running replay.

## 10. Deployment

PixelReplay is a static website and does not need a backend.

One option is GitHub Pages:

1. Create a GitHub repository and push `index.html`, `styles.css`, `app.js` and `README.md`.
2. Open the repository's **Settings → Pages**.
3. Under the build and deployment section, choose **Deploy from a branch**.
4. Select the branch containing the project and choose the root (`/`) folder.
5. Save the settings and wait for GitHub Pages to publish the site.
6. Open the published URL and test the drawing, history and replay features there.

Add the actual deployed URL to this README once deployment is complete. Do not add a placeholder URL.
