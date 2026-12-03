// Editor window controller. The window is a transparent, normal-level window spanning the
// work area; the editor panel sits in the middle. Minimising flies the panel into the case
// and hides the window, keeping the draft (the DOM and Editor state) exactly as it was.

import { Editor } from './editor.js';
import { setSoundsEnabled } from './sounds.js';
import { wait, cssMs } from './ui.js';

const api = window.worktape;
const el = document.getElementById('editor');

const app = {
  state: { data: { tapes: [], settings: {} }, missing: {} },
  busy: false,

  get tapes() {
    return this.state.data.tapes;
  },

  setState(next) {
    this.state = next;
    setSoundsEnabled(next.data.settings?.sounds !== false);
  },

  // Save, cancel and delete end the draft.
  async closeEditor(returnTo) {
    el.classList.remove('is-in');
    await wait(cssMs('--dur-med'));
    await api.closeEditor(returnTo);
  },

  async minimize() {
    if (el.classList.contains('is-minimizing')) return;
    setFlight(await api.editorCaseRect());
    el.classList.add('is-minimizing');
    await wait(cssMs('--dur-minimize'));
    await api.editorMinimized();
  },
};

// Transform that puts the panel on top of the case, shrunk to the case's width.
function setFlight(c) {
  const r = el.getBoundingClientRect();
  const dx = c.x + c.width / 2 - (r.left + r.width / 2);
  const dy = c.y + c.height / 2 - (r.top + r.height / 2);
  el.style.setProperty('--fly', `translate(${dx}px, ${dy}px) scale(${c.width / r.width})`);
}

const editor = new Editor(app, api);

// Toasts and dialogs live inside the panel (the window around it is see-through).
const layer = document.createElement('div');
layer.id = 'layer';
el.appendChild(layer);

api.on('state', (next) => app.setState(next));

api.on('editor:load', async ({ tapeId, from, tab, state }) => {
  app.setState(state);
  el.classList.remove('is-minimizing', 'no-anim');
  editor.open(tapeId, from, { tab });
  ignoring = null;
});

// Grow back out of the case, exactly as it was left.
api.on('editor:restore', ({ caseRect }) => {
  el.classList.add('no-anim');
  setFlight(caseRect);
  el.classList.add('is-minimizing');
  void el.offsetWidth;
  el.classList.remove('no-anim');
  requestAnimationFrame(() => el.classList.remove('is-minimizing'));
  ignoring = null;
});

// Clicks on the see-through parts of the window go to whatever is underneath.
let ignoring = null;
window.addEventListener('mousemove', (e) => {
  const hit = !!e.target.closest?.('[data-hit]');
  if (hit !== !ignoring) {
    ignoring = !hit;
    api.setIgnoreMouse(ignoring);
  }
});

window.addEventListener('keydown', (e) => {
  if (document.querySelector('.dialog-backdrop')) return;
  if (e.key === 'Escape') editor.requestClose();
  if (e.key === 'm' && e.metaKey) {
    e.preventDefault();
    app.minimize();
  }
});

// A drop that misses the panel must never navigate the window to the dropped file.
for (const type of ['dragover', 'drop']) window.addEventListener(type, (e) => e.preventDefault());

document.fonts.ready.then(async () => app.setState(await api.getState()));
