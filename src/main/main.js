// Worktape main process.
// Two windows:
//   - the case window: floats on top; resizes between the case and case + shelf
//   - the editor window: a normal window (not on top) covering the work area, transparent,
//     with the editor panel centred. Kept alive while a draft exists so it can be minimised
//     into the case and restored exactly as it was.
// Plus storage, launching and OS integration.

const path = require('path');
const fs = require('fs');
const os = require('os');
const { app, BrowserWindow, screen, ipcMain, Menu, dialog, shell } = require('electron');
const { Store } = require('./store');
const { playItems, itemExists } = require('./launcher');
const { iconForPath, fetchFavicon } = require('./icons');
const { listApps } = require('./apps');
const { currentBrowserTab } = require('./browser');
const { openItems, ejectItems } = require('./tapedeck');
const { TapeTimer } = require('./timer');

// Keep in sync with tokens.css.
const SIZE = {
  caseW: 132,
  caseH: 80,
  hoverScale: 1.25,
  pad: 8, // transparent margin around content, for shadows and the hover scale
  shelfW: 236,
  shelfMaxH: 640,
  shelfGap: 18,
};

// Test hook: WORKTAPE_DATA_DIR points the app at a different worktape.json.
if (process.env.WORKTAPE_DATA_DIR) app.setPath('userData', path.resolve(process.env.WORKTAPE_DATA_DIR));

let win = null; // case + shelf
let editorWin = null;
let store = null;
let mode = 'case';
let session = null; // { tapeId, from, minimized } while the editor holds a draft
let timer = null;

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', showWindow);
  app.whenReady().then(start);
}

function start() {
  if (process.platform === 'darwin') app.dock.hide();
  store = new Store(app.getPath('userData'));
  applyLoginItem();
  createWindow();
  createEditorWindow();
  timer = new TapeTimer({
    store,
    onChange: () => broadcast(),
    onEvent: (type, data = {}) => send(win, 'timer:event', { type, ...data }),
    playTape: (id) => playTape(id),
  });
  timer.restore();

  // "Play at login": only when macOS launched us as a login item.
  const login = app.getLoginItemSettings();
  const loginTape = store.data.playAtLoginTapeId && store.getTape(store.data.playAtLoginTapeId);
  if (login.wasOpenedAtLogin && loginTape) playTape(loginTape.id);

  screen.on('display-metrics-changed', () => {
    setMode(mode, lastModeOpts);
    if (editorWin) editorWin.setBounds(workArea());
  });
}

function applyLoginItem() {
  // Registering the dev Electron binary as a login item would be wrong, so only when packaged.
  if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: !!store.data.settings.launchAtLogin });
}

const webPreferences = {
  preload: path.join(__dirname, '..', 'preload.js'),
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true,
};

function lockDown(w) {
  // Never navigate away from the app page (e.g. a file dropped outside a drop target).
  w.webContents.on('will-navigate', (e) => e.preventDefault());
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
}

function createWindow() {
  win = new BrowserWindow({
    ...caseBounds(),
    frame: false,
    transparent: true,
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    backgroundColor: '#00000000',
    show: false,
    webPreferences,
  });
  win.setAlwaysOnTop(true, 'floating');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  win.once('ready-to-show', () => win.showInactive());
  win.on('blur', () => send(win, 'window:blur'));
  lockDown(win);
}

// The editor is a normal window: other apps can cover it. It spans the work area so the panel
// can fly into the case; transparent parts pass clicks through to whatever is underneath.
function createEditorWindow() {
  editorWin = new BrowserWindow({
    ...workArea(),
    frame: false,
    transparent: true,
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    backgroundColor: '#00000000',
    show: false,
    webPreferences,
  });
  editorWin.setIgnoreMouseEvents(true, { forward: true });
  editorWin.loadFile(path.join(__dirname, '..', 'renderer', 'editor.html'));
  lockDown(editorWin);
}

function showWindow() {
  if (win) win.showInactive();
}

function send(w, channel, ...args) {
  if (w && !w.isDestroyed()) w.webContents.send(channel, ...args);
}

// State changes go to both windows.
function broadcast() {
  const s = snapshot();
  send(win, 'state', s);
  send(editorWin, 'state', s);
  return s;
}

// --- window geometry -------------------------------------------------------

function workArea() {
  return screen.getPrimaryDisplay().workArea;
}

// The case's bottom-right corner, in screen coordinates.
function anchor() {
  const wa = workArea();
  const pos = store.data.settings.position || {};
  return {
    right: wa.x + wa.width - (pos.offsetX ?? 20),
    bottom: wa.y + wa.height - (pos.offsetY ?? 20),
  };
}

// The case's rectangle on screen.
function caseRect() {
  const a = anchor();
  return { x: a.right - SIZE.caseW, y: a.bottom - SIZE.caseH, width: SIZE.caseW, height: SIZE.caseH };
}

function caseBounds() {
  const a = anchor();
  const width = Math.ceil(SIZE.caseW * SIZE.hoverScale) + SIZE.pad * 2;
  const height = Math.ceil(SIZE.caseH * SIZE.hoverScale) + SIZE.pad * 2;
  return { x: a.right + SIZE.pad - width, y: a.bottom + SIZE.pad - height, width, height };
}

function maxShelfHeight() {
  const a = anchor();
  const room = a.bottom - workArea().y - SIZE.caseH - SIZE.shelfGap - SIZE.pad * 2;
  return Math.max(200, Math.min(SIZE.shelfMaxH, room));
}

function shelfBounds(shelfHeight) {
  const a = anchor();
  const h = Math.min(Math.ceil(shelfHeight || SIZE.shelfMaxH), maxShelfHeight());
  const width = Math.max(SIZE.shelfW, Math.ceil(SIZE.caseW * SIZE.hoverScale)) + SIZE.pad * 2;
  const height = h + SIZE.shelfGap + SIZE.caseH + SIZE.pad * 2;
  return { x: a.right + SIZE.pad - width, y: a.bottom + SIZE.pad - height, width, height };
}

let lastModeOpts = {};
function setMode(next, opts = {}) {
  mode = next;
  lastModeOpts = opts;
  win.setBounds(next === 'shelf' ? shelfBounds(opts.shelfHeight) : caseBounds());
  win.setIgnoreMouseEvents(false);
  if (next !== 'case') {
    app.focus({ steal: true });
    win.focus();
  }
  return { maxShelfHeight: maxShelfHeight() };
}

// --- editor session ----------------------------------------------------------

// Where the case is, relative to the editor window (for the minimise/restore animation).
function caseInEditor() {
  const c = caseRect();
  const b = editorWin.getBounds();
  return { x: c.x - b.x, y: c.y - b.y, width: c.width, height: c.height };
}

function focusEditor() {
  editorWin.setIgnoreMouseEvents(false);
  editorWin.show();
  app.focus({ steal: true });
  editorWin.focus();
}

function openEditor(tapeId, from, opts = {}) {
  if (session) return restoreEditor();
  session = { tapeId, from, minimized: false };
  editorWin.setBounds(workArea());
  send(editorWin, 'editor:load', { tapeId, from, tab: opts.tab, state: snapshot(), caseRect: caseInEditor() });
  focusEditor();
  send(win, 'editor:session', { open: true });
}

function restoreEditor() {
  if (!session) return;
  const wasMinimized = session.minimized;
  session.minimized = false;
  if (wasMinimized) send(editorWin, 'editor:restore', { caseRect: caseInEditor() });
  focusEditor();
}

function closeEditor(returnTo) {
  const from = session?.from;
  session = null;
  editorWin.hide();
  editorWin.setIgnoreMouseEvents(true, { forward: true });
  send(win, 'editor:session', { open: false });
  if (returnTo === 'shelf' || (returnTo === 'from' && from === 'shelf')) send(win, 'shelf:open');
}

// --- state for the renderers -------------------------------------------------

function snapshot() {
  const missing = {};
  for (const t of store.data.tapes) {
    const ids = t.items.filter((it) => !itemExists(it)).map((it) => it.id);
    if (ids.length) missing[t.id] = ids;
  }
  return { data: store.data, missing };
}

async function playTape(id) {
  const tape = store.getTape(id);
  if (!tape || tape.items.length === 0) return { opened: 0, missing: [], failed: [] };
  const result = await playItems(tape.items, {
    openLinksIn: tape.openLinksIn,
    staggerMs: store.data.settings.staggerMs,
  });
  store.setNowPlaying(id);
  timer.startForTape(store.getTape(id));
  store.markPlayed(id);
  broadcast();
  return result;
}

// What Eject would close right now: every item of the now-playing tape that's open.
async function ejectInfo() {
  const np = store.data.nowPlaying;
  if (!np) return null;
  const tape = store.getTape(np.tapeId);
  if (!tape) return null;
  return { tapeId: tape.id, ...(await openItems(tape.items)) };
}

// Closes the chosen items, each independently; progress goes to the case window as each settles.
// Now playing is cleared straight away, whatever happens to individual items.
async function eject(keys = []) {
  const np = store.data.nowPlaying;
  const tape = np && store.getTape(np.tapeId);
  store.clearNowPlaying();
  if (timer.state) timer.stop(); // ejecting stops the tape's clock too
  broadcast();
  if (!tape) return [];
  return ejectItems(tape.items, keys, (key, res) => send(win, 'eject:progress', { key, ...res }));
}

const windowOf = (e) => BrowserWindow.fromWebContents(e.sender);

// --- IPC ------------------------------------------------------------------

ipcMain.handle('state:get', () => snapshot());
ipcMain.handle('window:mode', (_e, next, opts) => setMode(next, opts));
ipcMain.on('window:ignore-mouse', (e, ignore) => {
  const w = windowOf(e);
  if (w === win && mode === 'case') win.setIgnoreMouseEvents(!!ignore, { forward: true });
  if (w === editorWin) editorWin.setIgnoreMouseEvents(!!ignore, { forward: true });
});

ipcMain.handle('editor:open', (_e, tapeId, from, opts) => openEditor(tapeId, from, opts || {}));
ipcMain.handle('editor:restore', () => restoreEditor());
ipcMain.handle('editor:close', (_e, returnTo) => closeEditor(returnTo));
ipcMain.handle('editor:case-rect', () => caseInEditor());
// The panel has finished flying into the case: hide the window, keep the draft.
ipcMain.handle('editor:minimized', () => {
  if (!session) return;
  session.minimized = true;
  editorWin.hide();
  send(win, 'editor:session', { open: true, minimized: true });
});

ipcMain.handle('tape:play', (_e, id) => playTape(id));
ipcMain.handle('eject:info', () => ejectInfo());
ipcMain.handle('eject:run', (_e, keys) => eject(keys));
ipcMain.handle('timer:control', (_e, action) => {
  const act = { pause: 'pause', resume: 'resume', stop: 'stop', skip: 'skipToBreak', again: 'playSideAAgain' }[action];
  if (act) timer[act]();
});
ipcMain.handle('tape:play-draft', (_e, draft) =>
  playItems(draft.items || [], { openLinksIn: draft.openLinksIn, staggerMs: store.data.settings.staggerMs }),
);
ipcMain.handle('tape:save', (_e, draft, opts) => {
  const tape = store.saveTape(draft, opts);
  if (session) session.tapeId = tape.id;
  return { tape, state: broadcast() };
});
ipcMain.handle('tape:delete', (_e, id) => {
  store.deleteTape(id);
  return broadcast();
});
ipcMain.handle('tape:duplicate', (_e, id) => {
  const copy = store.duplicateTape(id);
  return { tape: copy, state: broadcast() };
});
ipcMain.handle('tapes:reorder', (_e, ids) => {
  store.reorder(ids);
  return broadcast();
});

ipcMain.handle('menu:tape', (e) =>
  popup(windowOf(e), [
    { label: 'Edit', value: 'edit' },
    { label: 'Duplicate', value: 'duplicate' },
    { type: 'separator' },
    { label: 'Delete', value: 'delete' },
  ]),
);

ipcMain.handle('menu:case', (e) => {
  const s = store.data.settings;
  return popup(windowOf(e), [
    {
      label: 'Settings',
      submenu: [
        { label: 'Launch at login', type: 'checkbox', checked: !!s.launchAtLogin, value: 'toggle-launch-at-login' },
        { label: 'Sounds', type: 'checkbox', checked: s.sounds !== false, value: 'toggle-sounds' },
      ],
    },
    ...timerMenu(),
    { label: 'Eject tape', value: 'eject', enabled: !!store.data.nowPlaying },
    { type: 'separator' },
    { label: 'Hide Worktape', value: 'hide' },
    { type: 'separator' },
    { label: 'Quit Worktape', value: 'quit' },
  ]).then((choice) => {
    if (choice === 'toggle-launch-at-login') {
      s.launchAtLogin = !s.launchAtLogin;
      store.write();
      applyLoginItem();
    } else if (choice?.startsWith('timer:')) {
      const act = {
        'timer:pause': 'pause',
        'timer:resume': 'resume',
        'timer:stop': 'stop',
        'timer:skip': 'skipToBreak',
        'timer:again': 'playSideAAgain',
      }[choice];
      if (act) timer[act]();
    } else if (choice === 'toggle-sounds') {
      s.sounds = s.sounds === false;
      store.write();
      broadcast();
    } else if (choice === 'hide') {
      // Relaunching Worktape (Spotlight, Finder) shows the case again.
      win.hide();
    } else if (choice === 'quit') {
      app.quit();
    }
    return choice;
  });
});

// Timer items for the case's right-click menu.
function timerMenu() {
  const t = timer?.state;
  if (!t) return [];
  if (t.side === 'over')
    return [
      { label: 'Play Side A again', value: 'timer:again' },
      { label: 'Stop timer', value: 'timer:stop' },
      { type: 'separator' },
    ];
  const breakMin = store.getTape(t.tapeId)?.breakMin;
  return [
    t.pausedAt ? { label: 'Resume timer', value: 'timer:resume' } : { label: 'Pause timer', value: 'timer:pause' },
    ...(t.side === 'A' && breakMin > 0 ? [{ label: 'Skip to break', value: 'timer:skip' }] : []),
    { label: 'Stop timer', value: 'timer:stop' },
    { type: 'separator' },
  ];
}

// Native context menu; resolves with the chosen item's value (or null).
function popup(window, template) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (v) => {
      if (!settled) {
        settled = true;
        resolve(v);
      }
    };
    const build = (items) =>
      items.map((it) => {
        const { value, submenu, ...rest } = it;
        if (submenu) return { ...rest, submenu: build(submenu) };
        return value ? { ...rest, click: () => finish(value) } : rest;
      });
    // On macOS the close callback can fire before the click, so give the click a moment to win.
    Menu.buildFromTemplate(build(template)).popup({ window, callback: () => setTimeout(() => finish(null), 150) });
  });
}

ipcMain.handle('apps:list', () => listApps());
ipcMain.handle('icon:get', (_e, p) => iconForPath(p));
ipcMain.handle('favicon:get', (_e, url) => fetchFavicon(url));
ipcMain.handle('browser:current-tab', () => currentBrowserTab());
ipcMain.handle('settings:open-automation', () =>
  shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_Automation'),
);

ipcMain.handle('dialog:folder', async (e) => {
  const res = await dialog.showOpenDialog(windowOf(e), {
    properties: ['openFile', 'openDirectory', 'multiSelections'],
    buttonLabel: 'Add to tape',
  });
  return res.canceled ? [] : res.filePaths;
});

// What kind of thing is at this path? "~" means the home folder.
ipcMain.handle('path:inspect', (_e, raw) => {
  try {
    const p = path.resolve(String(raw).replace(/^~(?=$|\/)/, os.homedir()));
    const st = fs.statSync(p);
    const base = path.basename(p) || p;
    if (st.isDirectory() && base.endsWith('.app')) return { type: 'app', name: base.slice(0, -4), path: p };
    if (st.isDirectory()) return { type: 'folder', name: base, path: p };
    return { type: 'file', name: base, path: p };
  } catch {
    return null;
  }
});

app.on('window-all-closed', () => app.quit());
