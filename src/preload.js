// Bridge between the sandboxed renderer and the main process.

const { contextBridge, ipcRenderer, webUtils } = require('electron');

const invoke =
  (ch) =>
  (...args) =>
    ipcRenderer.invoke(ch, ...args);

contextBridge.exposeInMainWorld('worktape', {
  getState: invoke('state:get'),
  setMode: invoke('window:mode'),
  setIgnoreMouse: (ignore) => ipcRenderer.send('window:ignore-mouse', ignore),

  play: invoke('tape:play'),
  ejectInfo: invoke('eject:info'),
  eject: invoke('eject:run'),
  timerControl: invoke('timer:control'),
  playDraft: invoke('tape:play-draft'),
  saveTape: invoke('tape:save'),
  deleteTape: invoke('tape:delete'),
  duplicateTape: invoke('tape:duplicate'),
  reorder: invoke('tapes:reorder'),

  tapeMenu: invoke('menu:tape'),
  caseMenu: invoke('menu:case'),

  listApps: invoke('apps:list'),
  icon: invoke('icon:get'),
  favicon: invoke('favicon:get'),
  pickFolders: invoke('dialog:folder'),
  inspectPath: invoke('path:inspect'),
  pathForFile: (file) => webUtils.getPathForFile(file),
  currentBrowserTab: invoke('browser:current-tab'),
  openAutomationSettings: invoke('settings:open-automation'),

  openEditor: invoke('editor:open'),
  restoreEditor: invoke('editor:restore'),
  closeEditor: invoke('editor:close'),
  editorCaseRect: invoke('editor:case-rect'),
  editorMinimized: invoke('editor:minimized'),

  on: (channel, fn) => {
    const allowed = [
      'state',
      'window:blur',
      'editor:session',
      'editor:load',
      'editor:restore',
      'shelf:open',
      'eject:progress',
      'timer:event',
    ];
    if (!allowed.includes(channel)) return () => {};
    const handler = (_e, ...args) => fn(...args);
    ipcRenderer.on(channel, handler);
    return () => ipcRenderer.removeListener(channel, handler);
  },
});
