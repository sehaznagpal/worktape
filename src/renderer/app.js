// Case window controller: owns state for the case and the shelf. The editor lives in its own
// window (editor.html); this window only asks main to open, restore or close it.

import { shelfTapeSvg, fitShelfNames } from './tape.js';
import { icon } from './icons.js';
import { Shelf } from './shelf.js';
import { wait, cssMs, toast } from './ui.js';
import {
  setSoundsEnabled,
  soundOpen,
  soundClose,
  soundPlay,
  soundEject,
  soundSideDone,
  soundBreakDone,
} from './sounds.js';
import { esc } from './tape.js';

const api = window.worktape;
const $ = (sel) => document.querySelector(sel);

const root = $('#root');
const caseEl = $('#case');

export const app = {
  state: { data: { tapes: [] }, missing: {} },
  view: 'case', // 'case' | 'shelf' | 'eject'
  maxShelfHeight: 640,
  busy: false, // true while a native menu or dialog is open
  draft: false, // the editor holds an unsaved draft (open or minimised)

  get tapes() {
    return this.state.data.tapes;
  },

  setState(next) {
    this.state = next;
    setSoundsEnabled(next.data.settings?.sounds !== false);
    renderCase();
    shelf.render();
    renderTimer();
  },

  async openShelf() {
    if (this.view === 'shelf') return;
    shelf.render();
    shelf.list.scrollTop = 0;
    // Measure the content height while hidden, then grow the window, then animate in.
    const height = shelf.naturalHeight();
    const res = await api.setMode('shelf', { shelfHeight: height });
    this.maxShelfHeight = res.maxShelfHeight;
    document.documentElement.style.setProperty('--shelf-max-h', `${this.maxShelfHeight}px`);
    this.view = 'shelf';
    this.openedAt = Date.now();
    shelf.animateIn();
    setRootClass();
    soundOpen();
  },

  async closeShelf({ keepMode = false, silent = false } = {}) {
    if (this.view !== 'shelf') return;
    if (!keepMode) await shelf.done();
    this.view = 'case';
    setRootClass();
    if (!silent) soundClose();
    await wait(cssMs('--dur-slow'));
    if (this.view === 'case') await api.setMode('case');
  },

  // Eject: list everything from the now-playing tape that's open, let the user untick what to
  // keep, then close the rest. The panel stays up while items close, showing each result.
  async openEject() {
    if (this.view === 'eject' || !this.state.data.nowPlaying) return;
    const tape = this.tapes.find((t) => t.id === this.state.data.nowPlaying.tapeId);
    this.ejectFrom = this.view === 'shelf' ? 'shelf' : 'case';
    if (this.view === 'shelf') await this.closeShelf({ keepMode: true, silent: true });
    this.ejectBusy = true; // checking may sit behind a macOS permission prompt
    renderEject({ tape, phase: 'checking' });
    await this.sizeEject();
    this.view = 'eject';
    this.openedAt = Date.now();
    setRootClass();
    const info = await api.ejectInfo();
    this.ejectBusy = false;
    if (this.view !== 'eject') return;
    this.ejectEntries = info?.entries || [];
    renderEject({ tape, phase: 'choose', entries: this.ejectEntries, blocked: info?.blocked || [] });
    await this.sizeEject();
    $('#eject').querySelector('[data-act=eject-go]')?.focus();
  },

  async sizeEject() {
    const panel = $('#eject');
    await api.setMode('shelf', { shelfHeight: Math.ceil(panel.scrollHeight + 4) });
  },

  async closeEject({ back = true } = {}) {
    if (this.view !== 'eject') return;
    this.view = 'case';
    this.ejectBusy = false;
    setRootClass();
    await wait(cssMs('--dur-slow'));
    if (this.view !== 'case') return;
    if (back && this.ejectFrom === 'shelf') this.openShelf();
    else await api.setMode('case');
  },

  async runEject() {
    const panel = $('#eject');
    const keys = [...panel.querySelectorAll('input[type=checkbox]:checked')].map((c) => c.value);
    soundEject();
    root.classList.add('is-ejecting');
    setTimeout(() => root.classList.remove('is-ejecting'), 700);
    if (!keys.length) {
      await api.eject([]);
      await this.closeEject({ back: false });
      return toast('Ejected');
    }
    this.ejectBusy = true; // apps may show "Save changes?" and take focus
    const tape = this.tapes.find((t) => t.id === this.state.data.nowPlaying?.tapeId);
    renderEject({ tape, phase: 'running', entries: this.ejectEntries, chosen: new Set(keys) });
    await this.sizeEject();
    const results = await api.eject(keys);
    this.ejectBusy = false;
    if (this.view !== 'eject') return;
    const failed = results.filter((r) => !r.ok);
    if (!failed.length) {
      await wait(700);
      await this.closeEject({ back: false });
      return toast('Ejected');
    }
    panel.querySelector('.eject-actions').innerHTML =
      `<button class="btn btn-primary" data-act="eject-done">Done</button>`;
    panel.querySelector('.eject-text').textContent =
      `${failed.length} item${failed.length > 1 ? 's' : ''} couldn’t be closed. Everything else is closed.`;
    await this.sizeEject();
  },

  async resizeShelf() {
    if (this.view !== 'shelf') return;
    await api.setMode('shelf', { shelfHeight: shelf.naturalHeight() });
  },

  // The editor opens in its own window; the shelf steps aside (keeping edit mode) and
  // comes back when the editor closes, if that's where it was opened from.
  async openEditor(tapeId = null, { tab } = {}) {
    const from = this.view;
    if (from === 'shelf') this.closeShelf({ keepMode: true });
    await api.openEditor(tapeId, from, { tab });
  },

  async play(tapeId, { fromShelf = false } = {}) {
    const tape = this.tapes.find((t) => t.id === tapeId);
    if (!tape) return;
    if (tape.items.length === 0) {
      // Blank tapes can't play; open the editor instead.
      return this.openEditor(tapeId);
    }
    soundPlay(Math.min(2.4, 0.5 + (tape.items.length * (this.state.data.settings.staggerMs || 250)) / 1000));
    if (fromShelf) {
      await shelf.pressAnimation(tapeId);
      this.closeShelf();
    }
    // The tape slides into the case right away; the saved state catches up when play finishes.
    renderCase(tapeId);
    root.classList.add('is-playing');
    const result = await api.play(tapeId);
    setTimeout(() => root.classList.remove('is-playing'), 1200);
    if (result.missing.length || result.failed.length) {
      const n = result.missing.length + result.failed.length;
      toast(`${n} item${n > 1 ? 's' : ''} couldn't open`);
    }
    return result;
  },
};

const shelf = new Shelf(app, api);
app.shelf = shelf;

function setRootClass() {
  root.classList.toggle('is-case', app.view === 'case');
  root.classList.toggle('is-shelf', app.view === 'shelf');
  root.classList.toggle('is-eject', app.view === 'eject');
  ignoring = null; // main resets mouse passthrough on every mode change
}

// --- case -------------------------------------------------------------------

let caseTapeId;
function renderCase(insertId = null) {
  const { tapes, lastPlayedTapeId, nowPlaying } = app.state.data;
  // The now-playing tape shows clearly; otherwise the last-played one, blurred.
  const playingId =
    insertId || (nowPlaying && tapes.some((t) => t.id === nowPlaying.tapeId) ? nowPlaying.tapeId : null);
  caseEl.classList.toggle('is-now-playing', !!playingId);
  const index = tapes.findIndex((t) => t.id === (playingId || lastPlayedTapeId));
  // Last-played tape behind the glass; first tape if none played yet; blank grey if no tapes.
  const shown = index >= 0 ? index : tapes.length ? 0 : -1;
  const tape = shown >= 0 ? tapes[shown] : null;
  const el = $('#case-tape');
  el.innerHTML = shelfTapeSvg(tape, shown);
  fitShelfNames(el);
  // A different tape going in slides down into the case.
  const id = tape?.id ?? null;
  if (insertId && caseTapeId !== undefined && id !== caseTapeId) {
    el.classList.remove('is-inserting');
    void el.offsetWidth;
    el.classList.add('is-inserting');
  }
  caseTapeId = id;
}

function renderBarcode() {
  const bars = [
    [1.38, 0.59],
    [2.27, 0.59],
    [3.15, 0.295],
    [3.74, 0.59],
    [4.63, 0.59],
    [5.52, 0.295],
    [6.11, 0.236],
    [6.64, 0.59],
    [7.52, 0.236],
    [8.05, 0.59],
    [8.94, 0.236],
    [9.47, 0.236],
    [10, 0.59],
    [10.89, 0.59],
    [11.77, 0.295],
    [12.36, 0.59],
    [13.25, 0.59],
    [14.14, 0.236],
    [14.67, 0.59],
    [15.55, 0.59],
    [16.44, 0.236],
    [16.97, 0.295],
    [17.56, 0.59],
    [18.45, 0.59],
    [19.33, 0.59],
    [20.22, 0.59],
    [21.1, 0.295],
    [21.69, 0.59],
    [22.58, 0.59],
    [23.46, 0.236],
  ];
  $('#case-barcode').innerHTML = bars
    .map(([x, w]) => `<rect x="${(x - 1.38).toFixed(2)}" y="0" width="${w}" height="11.6" fill="#0E0E0E"/>`)
    .join('');
}

// Single click opens the shelf (or brings back a draft in the editor);
// double click replays the last tape.
function activateCase() {
  if (app.draft) return api.restoreEditor();
  if (app.view === 'shelf') app.closeShelf();
  else app.openShelf();
}
let clickTimer = null;
caseEl.addEventListener('click', () => {
  if (clickTimer) return;
  clickTimer = setTimeout(() => {
    clickTimer = null;
    activateCase();
  }, 230);
});
caseEl.addEventListener('dblclick', () => {
  clearTimeout(clickTimer);
  clickTimer = null;
  const id = app.state.data.lastPlayedTapeId;
  if (id && app.tapes.some((t) => t.id === id)) app.play(id);
  else app.openShelf();
});
caseEl.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    activateCase();
  }
});
caseEl.addEventListener('contextmenu', async (e) => {
  e.preventDefault();
  app.busy = true;
  const choice = await api.caseMenu();
  app.busy = false;
  if (choice === 'eject') app.openEject();
});

// The ⏏ that appears on the case while a tape is playing.
const caseEject = $('#case-eject');
caseEject.innerHTML = icon('eject', 11);
caseEject.addEventListener('click', (e) => {
  e.stopPropagation();
  clearTimeout(clickTimer);
  clickTimer = null;
  app.openEject();
});
caseEject.addEventListener('dblclick', (e) => e.stopPropagation());

// --- window behaviour -----------------------------------------------------

// Clicks on transparent parts of the window pass through to the desktop.
let ignoring = null;
window.addEventListener('mousemove', (e) => {
  const hit = !!e.target.closest?.('[data-hit]');
  if (hit !== !ignoring) {
    ignoring = !hit;
    api.setIgnoreMouse(ignoring);
  }
});

window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || document.querySelector('.dialog-backdrop')) return;
  if (app.view === 'shelf') {
    if (shelf.mode !== 'normal') shelf.done();
    else app.closeShelf();
  } else if (app.view === 'eject') {
    app.closeEject();
  }
});

api.on('window:blur', () => {
  if (app.busy || document.querySelector('.dialog-backdrop')) return;
  // Focus can bounce while the window is being resized and focused; ignore that first moment.
  if (Date.now() - (app.openedAt || 0) < 400) return;
  if (app.view === 'shelf' && shelf.mode === 'normal') app.closeShelf();
  if (app.view === 'eject' && !app.ejectBusy) app.closeEject({ back: false });
});
api.on('state', (next) => app.setState(next));

// The draft dot, and the little bump when the editor lands in the case.
api.on('editor:session', ({ open, minimized }) => {
  app.draft = open;
  root.classList.toggle('has-draft', open);
  if (minimized) {
    caseEl.classList.remove('is-receiving');
    void caseEl.offsetWidth;
    caseEl.classList.add('is-receiving');
  }
});
api.on('shelf:open', () => app.openShelf());

// Files dropped anywhere that isn't a drop target must not navigate the window.
for (const type of ['dragover', 'drop']) window.addEventListener(type, (e) => e.preventDefault());

$('#shelf-close').innerHTML = icon('close', 16);
$('#shelf-close').addEventListener('click', () => app.closeShelf());

// --- timer --------------------------------------------------------------------

// Same maths as main's timer.js: the state is shared through worktape.json.
function timerRemaining(t, now = Date.now()) {
  if (!t || t.side === 'over') return 0;
  return Math.max(0, t.durationMs - ((t.pausedAt ?? now) - t.startedAt - (t.pausedMs || 0)));
}

function fmtTime(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = String(total % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

const PACK_MIN = 5.4; // tape wound on a hub: from bare hub…
const PACK_MAX = 10.6; // …to a full reel (the reel window is ~21.8 units tall)

// Countdown on the sticker, and the tape moving from the left reel to the right one.
function renderTimer() {
  const t = app.state.data.timer;
  caseEl.classList.toggle('has-timer', !!t);
  caseEl.classList.toggle('is-paused', !!t?.pausedAt);
  caseEl.classList.toggle('is-side-b', t?.side === 'B' || t?.side === 'over');
  for (const slot of document.querySelectorAll('.shelf-slot'))
    slot.classList.toggle('has-timer', slot.dataset.id === t?.tapeId);
  $('#case-pause').hidden = !t || t.side === 'over';
  $('#case-stop').hidden = !t;
  if (!t) return;
  const rem = timerRemaining(t);
  $('#case-time-left').textContent = t.side === 'over' ? 'Break over' : fmtTime(rem);
  $('#case-time-side').textContent = t.pausedAt
    ? 'Paused'
    : t.side === 'A'
      ? 'Side A'
      : t.side === 'B'
        ? 'Side B · break'
        : 'Side B';
  const pauseBtn = $('#case-pause');
  const wantIcon = t.pausedAt ? 'play' : 'pause';
  if (pauseBtn.dataset.icon !== wantIcon) {
    pauseBtn.dataset.icon = wantIcon;
    pauseBtn.innerHTML = icon(wantIcon, 11);
    pauseBtn.setAttribute('aria-label', t.pausedAt ? 'Resume timer' : 'Pause timer');
  }
  // Side A winds left → right; Side B (the break) winds back.
  const left = t.side === 'over' ? 1 : t.durationMs ? rem / t.durationMs : 0;
  const leftShare = t.side === 'A' ? left : 1 - left;
  const rl = PACK_MIN + (PACK_MAX - PACK_MIN) * leftShare;
  const rr = PACK_MIN + (PACK_MAX - PACK_MIN) * (1 - leftShare);
  for (const svg of document.querySelectorAll(`#case-tape svg, .shelf-slot[data-id="${t.tapeId}"] svg`)) {
    svg.querySelector('.pack-l')?.setAttribute('r', rl.toFixed(2));
    svg.querySelector('.pack-r')?.setAttribute('r', rr.toFixed(2));
  }
}
setInterval(renderTimer, 500);

const pauseBtn = $('#case-pause');
pauseBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  clearTimeout(clickTimer);
  clickTimer = null;
  api.timerControl(app.state.data.timer?.pausedAt ? 'resume' : 'pause');
});
$('#case-stop').innerHTML = icon('stop', 10);
$('#case-stop').addEventListener('click', (e) => {
  e.stopPropagation();
  clearTimeout(clickTimer);
  clickTimer = null;
  api.timerControl('stop');
});
for (const b of document.querySelectorAll('.case-ctl')) b.addEventListener('dblclick', (e) => e.stopPropagation());

api.on('timer:event', ({ type }) => {
  if (type === 'side-a-done') soundSideDone();
  if (type === 'break-done') soundBreakDone();
  if (type === 'flip') {
    const el = $('#case-tape');
    el.classList.remove('is-flipping');
    void el.offsetWidth;
    el.classList.add('is-flipping');
  }
});

// --- eject panel -----------------------------------------------------------

const KIND_ICON = { app: 'app', link: 'link', folder: 'folder' };

function renderEject({ tape, phase, entries = [], blocked = [], chosen = new Set() }) {
  const name = esc(tape?.name || 'Untitled tape');
  const head = `<div class="eject-head">${icon('eject', 16)}<span>Eject “${name}”?</span></div>`;
  const row = (e) => {
    const keep = phase === 'running' && !chosen.has(e.key);
    const ico = `<span class="row-icon"${e.type !== 'link' ? ` data-icon="${esc(e.path)}"` : ''}>${
      e.type === 'link' && e.favicon
        ? `<img class="is-favicon" src="${esc(e.favicon)}" alt="">`
        : icon(KIND_ICON[e.type], 16)
    }</span>`;
    const lead =
      phase === 'running'
        ? `<span class="eject-status" data-status="${keep ? 'kept' : 'busy'}"></span>`
        : `<input type="checkbox" value="${esc(e.key)}" checked><span class="check-box">${icon('check', 12)}</span>`;
    return `<li data-key="${esc(e.key)}"${keep ? ' class="is-kept"' : ''}><label class="check">${lead}${ico}
      <span class="eject-item"><span class="eject-app">${esc(e.name)}</span><span class="eject-detail">${keep ? 'Kept open' : esc(e.detail)}</span></span></label></li>`;
  };
  let body;
  if (phase === 'checking') body = `<p class="eject-text">Checking what’s open…</p>`;
  else if (!entries.length) body = `<p class="eject-text">Nothing to eject: nothing from this tape is open.</p>`;
  else {
    body = `<p class="eject-text">${phase === 'running' ? 'Closing…' : 'Everything ticked will close. Untick what you want to keep open.'}</p>
      <ul class="eject-list">${entries.map(row).join('')}</ul>`;
  }
  const note = blocked.length
    ? `<p class="eject-note">To include ${blocked.join(' and ')}, allow Worktape in System Settings → Privacy &amp; Security → Automation.</p>`
    : '';
  const actions =
    phase === 'running'
      ? ''
      : `
      <button class="btn btn-ghost" data-act="eject-cancel">Cancel</button>
      <button class="btn btn-primary" data-act="eject-go" ${phase === 'checking' ? 'disabled' : ''}>${icon('eject', 14)}Eject</button>`;
  $('#eject').innerHTML = `${head}${body}${note}<div class="eject-actions">${actions}</div>`;
  for (const slot of $('#eject').querySelectorAll('[data-icon]')) {
    api.icon(slot.dataset.icon).then((url) => {
      if (url) slot.innerHTML = `<img src="${url}" alt="">`;
    });
  }
}

// Each item's result as it settles.
api.on('eject:progress', ({ key, ok, reason }) => {
  const li = $('#eject').querySelector(`li[data-key="${CSS.escape(key)}"]`);
  if (!li) return;
  li.querySelector('.eject-status').dataset.status = ok ? 'ok' : 'failed';
  li.classList.toggle('is-failed', !ok);
  if (!ok) li.querySelector('.eject-detail').textContent = reason || 'Couldn’t close';
  else li.querySelector('.eject-detail').textContent = 'Closed';
});

$('#eject').addEventListener('click', (e) => {
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (act === 'eject-cancel') app.closeEject();
  if (act === 'eject-go') app.runEject();
  if (act === 'eject-done') app.closeEject({ back: false });
});

// --- boot -------------------------------------------------------------------

async function boot() {
  renderBarcode();
  await document.fonts.ready;
  app.setState(await api.getState());
  setRootClass();
}
boot();
