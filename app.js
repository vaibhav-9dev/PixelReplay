'use strict';

const SIZE = 16;
const STORAGE_KEY = 'pixelreplay-v1';
const EMPTY = null;
const grid = document.getElementById('pixelGrid');
const undoButton = document.getElementById('undoButton');
const redoButton = document.getElementById('redoButton');
const replayButton = document.getElementById('replayButton');
const stopReplayButton = document.getElementById('stopReplayButton');
const replaySpeed = document.getElementById('replaySpeed');
const progressFill = document.getElementById('progressFill');
const progressText = document.getElementById('progressText');
const replayStatus = document.getElementById('replayStatus');
const toast = document.getElementById('toast');

let board = Array(SIZE * SIZE).fill(EMPTY);
let undoStack = [];
let redoStack = [];
// replayLog is deliberately separate from undoStack. It records the timeline,
// including undo/redo operations, so replay reproduces the final visible state.
let replayLog = [];
let activeTool = 'paint';
let activeColor = '#f5f1e8';
let pointerDown = false;
let activeStroke = null;
let visitedThisStroke = new Set();
let replayTimer = null;
let replaying = false;
let replayStep = 0;
let replayEvents = [];
let currentSpeed = Number(replaySpeed.value);
let toastTimer = null;

function createGrid() {
  const fragment = document.createDocumentFragment();
  for (let i = 0; i < SIZE * SIZE; i++) {
    const cell = document.createElement('div');
    cell.className = 'pixel';
    cell.dataset.index = String(i);
    cell.setAttribute('role', 'gridcell');
    cell.setAttribute('aria-label', `Row ${Math.floor(i / SIZE) + 1}, column ${(i % SIZE) + 1}`);
    fragment.appendChild(cell);
  }
  grid.appendChild(fragment);
  renderBoard();
}

function renderCell(index) {
  const cell = grid.children[index];
  if (cell) cell.style.backgroundColor = board[index] || '';
}

function renderBoard() {
  for (let i = 0; i < board.length; i++) renderCell(i);
  updateStats();
}

function updateStats() {
  const count = board.filter(Boolean).length;
  document.getElementById('pixelCount').textContent = count;
  document.getElementById('historyCount').textContent = `${undoStack.length} ACTION${undoStack.length === 1 ? '' : 'S'}`;
  undoButton.disabled = undoStack.length === 0 || replaying;
  redoButton.disabled = redoStack.length === 0 || replaying;
  replayButton.disabled = replaying || replayLog.length === 0;
  document.getElementById('saveStatus').textContent = '● SAVED LOCALLY';
}

function saveState() {
  const payload = { board, undoStack, redoStack, replayLog, activeColor, activeTool };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    document.getElementById('saveStatus').textContent = '● SAVED LOCALLY';
  } catch (error) {
    document.getElementById('saveStatus').textContent = '● SAVE UNAVAILABLE';
    console.error('Could not save PixelReplay state:', error);
  }
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (Array.isArray(saved.board) && saved.board.length === SIZE * SIZE) board = saved.board;
    if (Array.isArray(saved.undoStack)) undoStack = saved.undoStack;
    if (Array.isArray(saved.redoStack)) redoStack = saved.redoStack;
    if (Array.isArray(saved.replayLog)) replayLog = saved.replayLog;
    if (typeof saved.activeColor === 'string' && /^#[0-9a-f]{6}$/i.test(saved.activeColor)) activeColor = saved.activeColor;
    if (saved.activeTool === 'paint' || saved.activeTool === 'eraser') activeTool = saved.activeTool;
  } catch (error) {
    console.warn('Saved PixelReplay data was invalid; starting with a blank board.', error);
  }
}

function recordAction(action) {
  if (action.changes.length === 0) return;
  undoStack.push(action);
  redoStack = []; // A new edit invalidates the redo branch.
  replayLog.push({ type: 'stroke', action: structuredClone(action) });
  updateStats();
  saveState();
}

function paintCell(index) {
  if (!activeStroke || visitedThisStroke.has(index)) return;
  visitedThisStroke.add(index);
  const before = board[index];
  const after = activeTool === 'eraser' ? EMPTY : activeColor;
  if (before === after) return;
  // Save the original value once per cell in this stroke. Revisiting it never
  // overwrites the before-value, so undo always restores the pre-stroke board.
  activeStroke.changes.push({ index, before, after });
  board[index] = after;
  renderCell(index);
}

function finishStroke() {
  if (!pointerDown) return;
  pointerDown = false;
  if (activeStroke && activeStroke.changes.length) recordAction(activeStroke);
  activeStroke = null;
  visitedThisStroke.clear();
  updateStats();
  saveState();
}

function cellFromTarget(target) {
  const cell = target.closest('.pixel');
  return cell && grid.contains(cell) ? cell : null;
}

function setCursorPosition(index) {
  document.getElementById('cursorPosition').textContent = `X: ${(index % SIZE) + 1}   Y: ${Math.floor(index / SIZE) + 1}`;
}

grid.addEventListener('pointerdown', (event) => {
  if (replaying || event.button !== 0) return;
  const cell = cellFromTarget(event.target);
  if (!cell) return;
  event.preventDefault();
  pointerDown = true;
  activeStroke = { changes: [] };
  visitedThisStroke = new Set();
  grid.setPointerCapture(event.pointerId);
  const index = Number(cell.dataset.index);
  setCursorPosition(index);
  paintCell(index);
});

grid.addEventListener('pointermove', (event) => {
  const cell = cellFromTarget(event.target);
  if (cell) setCursorPosition(Number(cell.dataset.index));
  if (!pointerDown || replaying) return;
  // Pointer capture keeps move events routed to the grid. elementFromPoint finds
  // the actual cell currently underneath the pointer, even while captured.
  const underPointer = document.elementFromPoint(event.clientX, event.clientY);
  const hit = cellFromTarget(underPointer);
  if (hit) paintCell(Number(hit.dataset.index));
});

grid.addEventListener('pointerup', finishStroke);
grid.addEventListener('pointercancel', finishStroke);
grid.addEventListener('lostpointercapture', finishStroke);
window.addEventListener('pointerup', finishStroke);
window.addEventListener('blur', finishStroke);

function applyChanges(changes, direction) {
  for (const change of changes) {
    board[change.index] = direction === 'undo' ? change.before : change.after;
    renderCell(change.index);
  }
}

function undo() {
  if (replaying || undoStack.length === 0) return;
  const action = undoStack.pop();
  applyChanges(action.changes, 'undo');
  redoStack.push(action);
  replayLog.push({ type: 'undo' });
  updateStats(); saveState();
}

function redo() {
  if (replaying || redoStack.length === 0) return;
  const action = redoStack.pop();
  applyChanges(action.changes, 'redo');
  undoStack.push(action);
  replayLog.push({ type: 'redo', action: structuredClone(action) });
  updateStats(); saveState();
}

function stopReplay(announce = false) {
  if (replayTimer !== null) clearTimeout(replayTimer);
  replayTimer = null;
  replaying = false;
  grid.classList.remove('is-disabled');
  stopReplayButton.hidden = true;
  replayButton.hidden = false;
  updateStats();
  if (announce) showToast('Replay stopped.');
}

function replay() {
  if (replaying || replayLog.length === 0) return;
  finishStroke();
  replayEvents = buildReplaySteps(replayLog);
  replaying = true;
  replayStep = 0;
  board = Array(SIZE * SIZE).fill(EMPTY);
  renderBoard();
  grid.classList.add('is-disabled');
  replayButton.hidden = true;
  stopReplayButton.hidden = false;
  undoButton.disabled = true;
  redoButton.disabled = true;
  replayStatus.textContent = 'REPLAYING';
  progressFill.style.width = '0%';
  progressText.textContent = '0%';
  runNextReplayEvent();
}

function buildReplaySteps(events) {
  const activeActions = [];
  const steps = [];
  for (const event of events) {
    if (event.type === 'stroke') {
      activeActions.push(event.action);
      for (const change of event.action.changes) steps.push({ change, direction: 'redo' });
    } else if (event.type === 'undo') {
      const action = activeActions.pop();
      if (action) for (const change of action.changes) steps.push({ change, direction: 'undo' });
    } else if (event.type === 'redo' && event.action) {
      activeActions.push(event.action);
      for (const change of event.action.changes) steps.push({ change, direction: 'redo' });
    }
  }
  return steps;
}

function applyReplayEvent(step) {
  const { change, direction } = step;
  board[change.index] = direction === 'undo' ? change.before : change.after;
  renderCell(change.index);
}

function runNextReplayEvent() {
  if (!replaying) return;
  if (replayStep >= replayEvents.length) {
    stopReplay();
    replayStatus.textContent = 'REPLAY COMPLETE';
    progressFill.style.width = '100%';
    progressText.textContent = '100%';
    showToast('Time-lapse complete.');
    return;
  }
  applyReplayEvent(replayEvents[replayStep]);
  replayStep++;
  const percent = Math.round((replayStep / replayEvents.length) * 100);
  progressFill.style.width = `${percent}%`;
  progressText.textContent = `${percent}%`;
  updateStats();
  // Read currentSpeed for every scheduled step, so changing the select while
  // replaying changes the next delay without restarting the replay.
  replayTimer = setTimeout(runNextReplayEvent, Math.max(20, 135 / currentSpeed));
}

function clearBoard() {
  if (replaying) stopReplay(); // Clear always cancels playback first.
  finishStroke();
  const changes = [];
  board.forEach((before, index) => {
    if (before !== EMPTY) changes.push({ index, before, after: EMPTY });
  });
  if (!changes.length) { showToast('The board is already empty.'); return; }
  const action = { changes };
  applyChanges(changes, 'redo');
  recordAction(action);
  replayStatus.textContent = 'READY TO REPLAY';
  progressFill.style.width = '0%';
  progressText.textContent = '0%';
  showToast('Board cleared. Undo to restore your art.');
}

function setTool(tool) {
  activeTool = tool;
  document.getElementById('paintTool').classList.toggle('active', tool === 'paint');
  document.getElementById('eraserTool').classList.toggle('active', tool === 'eraser');
  document.getElementById('paintTool').setAttribute('aria-pressed', String(tool === 'paint'));
  document.getElementById('eraserTool').setAttribute('aria-pressed', String(tool === 'eraser'));
  saveState();
}

function setColor(color) {
  activeColor = color.toLowerCase();
  document.getElementById('activeColorChip').style.backgroundColor = activeColor;
  document.getElementById('activeColorValue').textContent = activeColor.toUpperCase();
  document.getElementById('customColor').value = activeColor;
  document.querySelectorAll('.swatch').forEach((swatch) => swatch.classList.toggle('selected', swatch.dataset.color.toLowerCase() === activeColor));
  setTool('paint');
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2100);
}

document.getElementById('paintTool').addEventListener('click', () => !replaying && setTool('paint'));
document.getElementById('eraserTool').addEventListener('click', () => !replaying && setTool('eraser'));
document.getElementById('palette').addEventListener('click', (event) => {
  const swatch = event.target.closest('.swatch');
  if (swatch && !replaying) setColor(swatch.dataset.color);
});
document.getElementById('customColor').addEventListener('input', (event) => !replaying && setColor(event.target.value));
undoButton.addEventListener('click', undo);
redoButton.addEventListener('click', redo);
replayButton.addEventListener('click', replay);
stopReplayButton.addEventListener('click', () => stopReplay(true));
document.getElementById('clearButton').addEventListener('click', clearBoard);
replaySpeed.addEventListener('change', () => { currentSpeed = Number(replaySpeed.value); });

window.addEventListener('keydown', (event) => {
  const target = event.target;
  const typing = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement;
  if (typing) return;
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') { event.preventDefault(); undo(); }
  else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') { event.preventDefault(); redo(); }
  else if (!event.ctrlKey && !event.metaKey && event.key.toLowerCase() === 'b' && !replaying) setTool('paint');
  else if (!event.ctrlKey && !event.metaKey && event.key.toLowerCase() === 'e' && !replaying) setTool('eraser');
});

loadState();
createGrid();
setColor(activeColor);
setTool(activeTool);
updateStats();
