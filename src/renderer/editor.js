// Level 3: the tape editor. The big tape is the hero (click regions to edit),
// with Tracklist / Name / Colour / Options tabs underneath.

import {
  detailedTapeSvg,
  fitDetailedName,
  placeLengthBadge,
  colourStripSvg,
  DETAILED_REGIONS,
  DETAILED_VIEWBOX,
  esc,
} from './tape.js';
import { PRESETS, getPreset } from '../presets.js';
import { icon } from './icons.js';
import { sortable } from './sortable.js';
import { toast, confirmDialog } from './ui.js';
import { soundPlay, soundSave } from './sounds.js';
import { classify } from './addbar.js';

const NAME_FIT = 14; // characters that fit on the shelf band
const NAME_MAX = 40;
const TYPE_LABEL = { app: 'App', link: 'Link', folder: 'Folder', file: 'File' };
const PRESET_LENGTHS = [25, 45, 60, 90];
const LENGTHS = [
  [null, 'None'],
  [25, 'C25'],
  [45, 'C45'],
  [60, 'C60'],
  [90, 'C90'],
  ['custom', 'Custom'],
];
const BREAKS = [
  [0, 'None'],
  [5, '5 min'],
  [10, '10 min'],
  [15, '15 min'],
];
const TABS = [
  ['tracklist', 'Tracklist'],
  ['name', 'Name'],
  ['colour', 'Colour'],
  ['timer', 'Timer'],
  ['options', 'Options'],
];

export class Editor {
  constructor(app, api) {
    this.app = app;
    this.api = api;
    this.el = document.getElementById('editor');
    this.tab = 'tracklist';
    this.icons = {}; // itemId -> data URL
    this.apps = null; // installed apps, scanned when the editor opens
    this.build();
  }

  // --- structure ---------------------------------------------------------

  build() {
    this.el.innerHTML = `
      <header class="editor-header">
        <h1 class="editor-title" id="ed-title">Edit tape</h1>
        <div class="editor-actions">
          <button class="close-btn" data-act="minimize" data-tip="Minimise to the case" data-tip-pos="below" aria-label="Minimise to the case">${icon('minimize', 16)}</button>
          <button class="close-btn" data-act="close" aria-label="Close editor">${icon('close', 16)}</button>
        </div>
      </header>
      <div class="editor-stage">
        <div class="editor-tape" id="ed-tape">
          <div class="editor-tape-svg" id="ed-tape-svg"></div>
          ${Object.entries({ name: 'Rename', colour: 'Change colour', reels: 'Set timer', slots: 'Edit tracklist' })
            .map(
              ([k, label]) =>
                `<button class="tape-region" data-region="${k}" style="${regionStyle(k)}" aria-label="${label}"><span class="tape-region-label">${label}</span></button>`,
            )
            .join('')}
          <input class="tape-rename" id="ed-rename" maxlength="${NAME_MAX}" placeholder="Untitled tape" spellcheck="false" hidden>
        </div>
      </div>
      <nav class="editor-tabs" role="tablist">
        ${TABS.map(([id, label]) => `<button class="editor-tab" role="tab" data-tab="${id}">${label}</button>`).join('')}
      </nav>
      <div class="editor-panel" id="ed-panel"></div>
      <footer class="editor-footer">
        <div class="editor-footer-left">
          <button class="btn btn-danger" data-act="delete">${icon('trash', 15)}Delete tape</button>
          <button class="btn" data-act="duplicate">${icon('copy', 15)}Duplicate</button>
        </div>
        <div class="editor-footer-right">
          <button class="btn" data-act="play">${icon('play', 14)}Play now</button>
          <button class="btn" data-act="cancel">Cancel</button>
          <button class="btn btn-primary" data-act="save">Save tape</button>
        </div>
      </footer>
      <div class="drop-hint" id="ed-drop"><div>${icon('plus', 26)}<span>Drop to add to this tape</span><small>Apps, files, folders or links</small></div></div>`;

    this.tapeSvg = this.el.querySelector('#ed-tape-svg');
    this.panel = this.el.querySelector('#ed-panel');
    this.rename = this.el.querySelector('#ed-rename');

    this.el.addEventListener('click', (e) => this.onClick(e));
    this.rename.addEventListener('input', () => {
      this.draft.name = this.rename.value;
      this.renderTape();
      this.syncNameField();
    });
    this.rename.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.endRename(true);
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        this.endRename(false);
      }
    });
    this.rename.addEventListener('blur', () => this.endRename(true));

    // Drag and drop from Finder (and links from a browser).
    let depth = 0;
    this.el.addEventListener('dragenter', (e) => {
      if (!isExternalDrag(e)) return;
      e.preventDefault();
      depth++;
      this.el.classList.add('is-dropping');
    });
    this.el.addEventListener('dragover', (e) => {
      if (!isExternalDrag(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    });
    this.el.addEventListener('dragleave', () => {
      depth = Math.max(0, depth - 1);
      if (!depth) this.el.classList.remove('is-dropping');
    });
    this.el.addEventListener('drop', (e) => {
      e.preventDefault();
      depth = 0;
      this.el.classList.remove('is-dropping');
      this.onDrop(e.dataTransfer);
    });
  }

  // --- open / close --------------------------------------------------------

  open(tapeId, from, { tab = 'tracklist' } = {}) {
    this.from = from;
    // The window is reused: don't bring back the focus ring of whatever was clicked last time.
    document.activeElement?.blur?.();
    const { tapes } = this.app;
    const tape = tapeId ? tapes.find((t) => t.id === tapeId) : null;
    this.isNew = !tape;
    this.draft = tape
      ? JSON.parse(
          JSON.stringify({
            id: tape.id,
            name: tape.name,
            preset: tape.preset,
            items: tape.items,
            openLinksIn: tape.openLinksIn || 'default',
            lengthMin: tape.lengthMin || null,
            breakMin: tape.breakMin || 0,
          }),
        )
      : {
          id: null,
          name: '',
          preset: nextPreset(tapes),
          items: [],
          openLinksIn: 'default',
          lengthMin: null,
          breakMin: 0,
        };
    this.draft.playAtLogin = !!tape && this.app.state.data.playAtLoginTapeId === tape.id;
    this.original = JSON.stringify(this.draft);
    this.index = tape ? tapes.indexOf(tape) : tapes.length;
    this.missing = new Set((tape && this.app.state.missing[tape.id]) || []);
    this.tab = TABS.some(([id]) => id === tab) ? tab : 'tracklist';
    this.customLength = false;

    this.el.querySelector('#ed-title').textContent = this.isNew ? 'New tape' : 'Edit tape';
    this.el.querySelector('[data-act=delete]').hidden = this.isNew;
    this.el.querySelector('[data-act=duplicate]').hidden = this.isNew;

    this.renderTape();
    this.renderTabs();
    this.renderPanel();
    this.loadIcons();
    this.scanApps();

    this.el.classList.remove('is-in');
    requestAnimationFrame(() => requestAnimationFrame(() => this.el.classList.add('is-in')));
  }

  get dirty() {
    return JSON.stringify(this.draft) !== this.original;
  }

  async requestClose() {
    if (!this.rename.hidden) return this.endRename(false);
    if (this.dirty) {
      const ok = await confirmDialog({
        title: 'Discard changes?',
        message: 'Your edits to this tape will be lost.',
        ok: 'Discard',
        danger: true,
      });
      if (!ok) return;
    }
    this.close();
  }

  close() {
    this.el.classList.remove('is-in');
    this.app.closeEditor(this.from === 'shelf' ? 'shelf' : 'case');
  }

  // --- rendering -----------------------------------------------------------

  renderTape() {
    const items = this.draft.items;
    this.tapeSvg.innerHTML = detailedTapeSvg(this.draft, this.index, this.icons, {
      placeholder: 'Untitled tape',
      missing: this.missing,
    });
    fitDetailedName(this.tapeSvg.querySelector('svg'));
    placeLengthBadge(this.tapeSvg.querySelector('svg'));
    this.el.querySelector('.tape-region[data-region=slots]').classList.toggle('is-empty', items.length === 0);
    this.el.querySelector('[data-act=play]').disabled = items.length === 0;
  }

  renderTabs() {
    for (const b of this.el.querySelectorAll('.editor-tab')) {
      const on = b.dataset.tab === this.tab;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on);
    }
  }

  setTab(tab) {
    if (tab === this.tab) return;
    this.tab = tab;
    this.renderTabs();
    this.renderPanel();
    this.panel.classList.remove('is-switching');
    void this.panel.offsetWidth;
    this.panel.classList.add('is-switching');
  }

  renderPanel() {
    const fn = {
      tracklist: this.tracklistHtml,
      name: this.nameHtml,
      colour: this.colourHtml,
      timer: this.timerHtml,
      options: this.optionsHtml,
    }[this.tab];
    this.panel.innerHTML = fn.call(this);
    this.panel.dataset.panel = this.tab;
    if (this.tab === 'tracklist') this.wireTracklist();
    if (this.tab === 'name') this.wireName();
    if (this.tab === 'timer') {
      const mins = this.panel.querySelector('#ed-minutes');
      mins?.addEventListener('input', () => {
        const n = Math.round(Number(mins.value));
        this.draft.lengthMin = n >= 1 ? Math.min(600, n) : null;
        this.renderTape();
      });
    }
  }

  // Tracklist ---------------------------------------------------------------

  tracklistHtml() {
    const add = `<div class="add-bar">
        <div class="search">
          ${icon('plus', 15)}
          <input class="field" id="ed-add" placeholder="Add an app, link or folder…" spellcheck="false" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="ed-results">
          <div class="search-results" id="ed-results" role="listbox" hidden></div>
        </div>
        <button class="icon-btn icon-btn-sm" data-act="add-folder" data-tip="Choose files or folders" aria-label="Choose files or folders">${icon('folder', 16)}</button>
        <button class="btn" data-act="grab-tab" data-tip="Add the tab open in Safari, Chrome or Brave">${icon('tab', 15)}Current tab</button>
      </div>`;
    const rows = this.draft.items.length
      ? this.draft.items.map((it) => this.rowHtml(it)).join('')
      : `<div class="tracklist-empty">This tape is blank. Add an app, link, file or folder.<br><span>Drag apps from Finder, or a link from your browser's address bar.</span></div>`;
    return `${add}<div class="tracklist" id="ed-tracklist">${rows}</div>`;
  }

  rowHtml(it) {
    const missing = this.missing.has(it.id);
    const sub = it.type === 'link' ? it.url : it.path;
    const ico = this.icons[it.id]
      ? `<img class="${it.type === 'link' ? 'is-favicon' : ''}" src="${esc(this.icons[it.id])}" alt="">`
      : icon({ link: 'link', folder: 'folder', file: 'file' }[it.type] || 'app', 16);
    return `<div class="track-row${missing ? ' is-missing' : ''}" data-id="${it.id}">
      <span class="row-grip" aria-label="Drag to reorder">${icon('grip', 14)}</span>
      <span class="row-icon">${ico}</span>
      <span class="row-text"><span class="row-name">${esc(it.name)}</span><span class="row-sub">${esc(sub)}</span></span>
      ${missing ? `<span class="row-warn" data-tip="${{ app: 'App not found', folder: 'Folder not found', file: 'File not found' }[it.type] || 'Invalid link'}">${icon('warning', 15)}</span>` : ''}
      <span class="tag tag-${it.type}">${TYPE_LABEL[it.type]}</span>
      <button class="row-remove" data-act="remove" aria-label="Remove ${esc(it.name)}">${icon('close', 13)}</button>
    </div>`;
  }

  wireTracklist() {
    const list = this.panel.querySelector('#ed-tracklist');
    sortable(list, {
      items: '.track-row',
      handle: '.row-grip',
      onEnd: (ids) => {
        const byId = new Map(this.draft.items.map((i) => [i.id, i]));
        this.draft.items = ids.map((id) => byId.get(id));
        this.renderTape();
      },
    });
    this.wireAddBar();
  }

  // One input that works out what was typed: a link, a path, or an app name.
  // The dropdown lists the best match first and always ends with "Choose a folder…".
  wireAddBar() {
    const input = this.panel.querySelector('#ed-add');
    const box = this.panel.querySelector('#ed-results');
    let results = [];
    let active = 0;
    let seq = 0;
    const selectable = (r) => r.kind !== 'none';
    const close = () => {
      box.hidden = true;
      input.setAttribute('aria-expanded', 'false');
    };

    const matchApps = (q, limit) => {
      const needle = q.toLowerCase();
      if (!needle) return [];
      return (this.apps || [])
        .map((a) => ({ a, i: a.name.toLowerCase().indexOf(needle) }))
        .filter((m) => m.i >= 0)
        .sort((x, y) => (x.i === 0 ? 0 : 1) - (y.i === 0 ? 0 : 1) || x.a.name.localeCompare(y.a.name))
        .slice(0, limit)
        .map((m) => ({ kind: 'app', app: m.a }));
    };

    const compute = async () => {
      const c = classify(input.value);
      if (c.kind === 'empty') {
        results = [];
        return close();
      }
      const my = ++seq;
      const list = [];
      if (c.kind === 'link') {
        list.push({ kind: 'link', url: c.url, display: c.display });
        // figma.com -> Figma, mail.google.com -> Google …: match on the site name, not the subdomain.
        const labels = c.host.split('.');
        list.push(...matchApps(labels[labels.length - 2] || '', 3));
      } else if (c.kind === 'path') {
        const info = await this.api.inspectPath(c.value);
        if (my !== seq) return;
        list.push(info ? { kind: 'path', info } : { kind: 'none', text: `Nothing found at ${c.value}` });
      } else {
        const apps = matchApps(c.query, 7);
        list.push(
          ...(apps.length
            ? apps
            : [{ kind: 'none', text: this.apps ? `No apps match “${c.value}”` : 'Looking for apps…' }]),
        );
      }
      list.push({ kind: 'choose' });
      results = list;
      // Enter takes the best real match; "Choose a folder…" is only reached with the arrow keys or a click.
      active = results.findIndex((x) => selectable(x) && x.kind !== 'choose');
      draw();
    };

    const rowFor = (r, i) => {
      const cls = `result${i === active ? ' is-active' : ''}${r.kind === 'none' ? ' is-disabled' : ''}${r.kind === 'choose' ? ' is-choose' : ''}`;
      const row = (ico, name, sub, iconPath = '') =>
        `<div class="${cls}" role="option" data-i="${i}" aria-selected="${i === active}">
          <span class="row-icon"${iconPath ? ` data-icon="${esc(iconPath)}"` : ''}>${ico}</span>
          <span class="row-text"><span class="row-name">${name}</span>${sub ? `<span class="row-sub">${esc(sub)}</span>` : ''}</span></div>`;
      if (r.kind === 'link') return row(icon('link', 16), `<b>Add link:</b> ${esc(r.display)}`, r.url);
      if (r.kind === 'path') {
        const { type, name, path } = r.info;
        return row(
          icon(type === 'app' ? 'app' : type, 16),
          `<b>Add ${TYPE_LABEL[type].toLowerCase()}:</b> ${esc(name)}`,
          path,
          path,
        );
      }
      if (r.kind === 'app') return row(icon('app', 16), esc(r.app.name), r.app.path, r.app.path);
      if (r.kind === 'choose') return row(icon('folder', 16), 'Choose a folder…', 'Pick files or folders in Finder');
      return row(icon('search', 16), esc(r.text), '');
    };

    const draw = () => {
      box.innerHTML = results.map(rowFor).join('');
      box.hidden = false;
      input.setAttribute('aria-expanded', 'true');
      box.querySelector('.is-active')?.scrollIntoView({ block: 'nearest' });
      for (const slot of box.querySelectorAll('[data-icon]')) {
        this.api.icon(slot.dataset.icon).then((url) => {
          if (url) slot.innerHTML = `<img src="${url}" alt="">`;
        });
      }
    };

    const move = (dir) => {
      if (!results.length || !results.some(selectable)) return;
      let i = active < 0 ? (dir > 0 ? -1 : 0) : active;
      do {
        i = (i + dir + results.length) % results.length;
      } while (!selectable(results[i]));
      active = i;
      draw();
    };

    const pick = async (i) => {
      const r = results[i];
      if (!r || !selectable(r)) return;
      input.value = '';
      results = [];
      close();
      if (r.kind === 'link') await this.addLink(r.url, '');
      else if (r.kind === 'path') this.addItem({ type: r.info.type, name: r.info.name, path: r.info.path });
      else if (r.kind === 'app') this.addItem({ type: 'app', name: r.app.name, path: r.app.path });
      else if (r.kind === 'choose') await this.addFolders();
      this.panel.querySelector('#ed-add')?.focus();
    };

    input.addEventListener('input', () => compute());
    input.addEventListener('focus', () => {
      if (input.value.trim()) compute();
    });
    input.addEventListener('blur', () => setTimeout(close, 150));
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (box.hidden) compute();
        else move(1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        move(-1);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        pick(active);
      } else if (e.key === 'Escape' && (!box.hidden || input.value)) {
        e.stopPropagation();
        input.value = '';
        close();
      }
    });
    box.addEventListener('mousedown', (e) => {
      const row = e.target.closest('.result');
      if (row) {
        e.preventDefault();
        pick(+row.dataset.i);
      }
    });
    this.refreshSearch = () => {
      if (document.activeElement === input) compute();
    };
  }

  // Name -------------------------------------------------------------------

  nameHtml() {
    return `<label class="field-label" for="ed-name">Name</label>
      <div class="name-row">
        <input class="field field-name" id="ed-name" maxlength="${NAME_MAX}" placeholder="Untitled tape" spellcheck="false" value="${esc(this.draft.name)}">
        <span class="counter" id="ed-counter"></span>
      </div>
      <p class="hint" id="ed-name-hint"></p>`;
  }

  wireName() {
    const input = this.panel.querySelector('#ed-name');
    input.addEventListener('input', () => {
      this.draft.name = input.value;
      this.renderTape();
      this.syncNameField(false);
    });
    this.syncNameField(false);
    input.focus();
    input.select();
  }

  syncNameField(updateValue = true) {
    const input = this.panel.querySelector('#ed-name');
    if (!input) return;
    if (updateValue) input.value = this.draft.name;
    const n = this.draft.name.length;
    const counter = this.panel.querySelector('#ed-counter');
    counter.textContent = `${n} / ${NAME_FIT}`;
    counter.classList.toggle('is-over', n > NAME_FIT);
    this.panel.querySelector('#ed-name-hint').textContent =
      n > NAME_FIT ? 'Longer names are shortened with “…” on the shelf.' : 'About 14 characters fit on the shelf.';
  }

  // Colour -----------------------------------------------------------------

  colourHtml() {
    const sel = getPreset(this.draft.preset).id;
    const swatch = (p) => {
      const on = p.id === sel;
      return `<button class="swatch${on ? ' is-selected' : ''}" data-preset="${p.id}" role="radio" aria-checked="${on}" aria-label="${p.name}">
        <span class="swatch-strip">${colourStripSvg(p.id)}</span>
        <span class="swatch-name">${p.name}</span>
      </button>`;
    };
    return `<div class="swatches" role="radiogroup" aria-label="Colour">${PRESETS.map(swatch).join('')}</div>`;
  }

  // Timer -------------------------------------------------------------------

  timerHtml() {
    const d = this.draft;
    const isCustom = (!!d.lengthMin && !PRESET_LENGTHS.includes(d.lengthMin)) || this.customLength === true;
    const lengthChips = LENGTHS.map(([v, label]) => {
      const on = v === 'custom' ? isCustom : !isCustom && (d.lengthMin === v || (v === null && !d.lengthMin));
      const tip = typeof v === 'number' ? ` data-tip="${v} minutes"` : '';
      return `<button class="chip${on ? ' is-on' : ''}" data-act="length" data-value="${v}" role="radio" aria-checked="${on}"${tip}>${label}</button>`;
    }).join('');
    const breakChips = BREAKS.map(([v, label]) => {
      const on = d.breakMin === v;
      return `<button class="chip${on ? ' is-on' : ''}" data-act="break" data-value="${v}" role="radio" aria-checked="${on}" ${d.lengthMin ? '' : 'disabled'}>${label}</button>`;
    }).join('');
    return `<p class="timer-intro">Give this tape a running time. When it ends, take a break on Side B.</p>
      <div class="timer-group">
        <div class="field-label">Tape length</div>
        <div class="chips" role="radiogroup" aria-label="Tape length">${lengthChips}
          ${isCustom ? `<label class="minutes"><input class="field field-minutes" id="ed-minutes" type="number" min="1" max="600" step="1" value="${d.lengthMin}"> min</label>` : ''}
        </div>
      </div>
      <div class="timer-group${d.lengthMin ? '' : ' is-disabled'}">
        <div class="field-label">Side B (break)</div>
        <div class="chips" role="radiogroup" aria-label="Side B break">${breakChips}</div>
        ${d.lengthMin ? '' : '<p class="hint">Pick a tape length first.</p>'}
      </div>`;
  }

  // Options -------------------------------------------------------------------

  optionsHtml() {
    const d = this.draft;
    const n = this.index + 1;
    const shortcut = n <= 9 ? `⌥${n}` : 'None';
    const shortcutHint =
      n <= 9
        ? `${this.isNew ? 'After saving, this' : 'This'} follows the tape’s position on the shelf.`
        : 'Only the first nine tapes on the shelf get a shortcut.';
    return `<div class="option">
        <div class="option-text"><div class="option-title">Play at login</div><div class="hint">Plays this tape when your Mac starts. Only one tape can have this.</div></div>
        <button class="switch${d.playAtLogin ? ' is-on' : ''}" data-act="toggle-login" role="switch" aria-checked="${d.playAtLogin}" aria-label="Play at login"><span></span></button>
      </div>
      <div class="option">
        <div class="option-text"><div class="option-title">Open links in</div></div>
        <div class="segmented" role="radiogroup">
          <button data-act="links" data-value="default" role="radio" aria-checked="${d.openLinksIn !== 'safari'}" class="${d.openLinksIn !== 'safari' ? 'is-on' : ''}">Default browser</button>
          <button data-act="links" data-value="safari" role="radio" aria-checked="${d.openLinksIn === 'safari'}" class="${d.openLinksIn === 'safari' ? 'is-on' : ''}">Safari</button>
        </div>
      </div>
      <div class="option">
        <div class="option-text"><div class="option-title">Shortcut</div><div class="hint">${shortcutHint}</div></div>
        <span class="kbd">${shortcut}</span>
      </div>`;
  }

  // --- interactions --------------------------------------------------------

  async onClick(e) {
    const t = e.target.closest('[data-act],.editor-tab,[data-region],[data-preset]');
    if (!t) return;
    if (t.dataset.tab) return this.setTab(t.dataset.tab);
    if (t.dataset.region) return this.onRegion(t.dataset.region);
    if (t.dataset.preset) {
      this.draft.preset = t.dataset.preset;
      this.renderTape();
      this.renderPanel();
      this.pop();
      return;
    }
    switch (t.dataset.act) {
      case 'close':
      case 'cancel':
        return this.requestClose();
      case 'save':
        return this.save();
      case 'play':
        return this.playNow();
      case 'delete':
        return this.remove();
      case 'duplicate':
        return this.duplicate();
      case 'remove': {
        const id = t.closest('.track-row').dataset.id;
        this.draft.items = this.draft.items.filter((i) => i.id !== id);
        this.renderTape();
        this.renderPanel();
        return;
      }
      case 'add-folder':
        return this.addFolders();
      case 'grab-tab':
        return this.grabTab(t);
      case 'minimize':
        return this.app.minimize();
      case 'toggle-login':
        this.draft.playAtLogin = !this.draft.playAtLogin;
        return this.renderPanel();
      case 'length': {
        const v = t.dataset.value;
        this.customLength = v === 'custom';
        if (v === 'custom') this.draft.lengthMin = this.draft.lengthMin || 30;
        else this.draft.lengthMin = v === 'null' ? null : Number(v);
        if (!this.draft.lengthMin) this.draft.breakMin = 0;
        this.renderTape(); // the length badge on the big tape
        this.renderPanel();
        if (v === 'custom') this.panel.querySelector('#ed-minutes')?.select();
        return;
      }
      case 'break':
        this.draft.breakMin = Number(t.dataset.value);
        return this.renderPanel();
      case 'links':
        this.draft.openLinksIn = t.dataset.value;
        return this.renderPanel();
    }
  }

  // A small bounce on the big tape when its colour changes.
  pop() {
    const el = this.el.querySelector('#ed-tape');
    el.classList.remove('is-pop');
    void el.offsetWidth;
    el.classList.add('is-pop');
  }

  onRegion(region) {
    if (region === 'name') return this.startRename();
    if (region === 'colour') return this.setTab('colour');
    if (region === 'slots') return this.setTab('tracklist');
    if (region === 'reels') return this.setTab('timer');
  }

  startRename() {
    this.rename.value = this.draft.name;
    this.renameBefore = this.draft.name;
    this.rename.hidden = false;
    this.el.classList.add('is-renaming');
    this.rename.focus();
    this.rename.select();
  }

  endRename(commit) {
    if (this.rename.hidden) return;
    if (!commit) {
      this.draft.name = this.renameBefore;
      this.renderTape();
    }
    this.rename.hidden = true;
    this.el.classList.remove('is-renaming');
    this.syncNameField();
  }

  async save() {
    if (!this.rename.hidden) this.endRename(true);
    const { playAtLogin, ...tape } = this.draft;
    tape.name = tape.name.trim();
    const res = await this.api.saveTape(tape, { playAtLogin });
    this.app.setState(res.state);
    this.original = JSON.stringify(this.draft);
    soundSave();
    toast(this.isNew ? 'Tape saved to the shelf' : 'Tape saved');
    this.close();
  }

  async playNow() {
    if (!this.draft.items.length) return;
    this.el.classList.add('is-playing');
    soundPlay(Math.min(2.4, 0.5 + this.draft.items.length * 0.25));
    const res = await this.api.playDraft(this.draft);
    setTimeout(() => this.el.classList.remove('is-playing'), 1200);
    const n = res.missing.length + res.failed.length;
    if (n) toast(`${n} item${n > 1 ? 's' : ''} couldn't open`);
  }

  async remove() {
    const ok = await confirmDialog({
      title: `Delete “${this.draft.name || 'Untitled tape'}”?`,
      message: 'The tape is removed from the shelf. The apps, links and folders on it are not touched.',
      ok: 'Delete',
      danger: true,
    });
    if (!ok) return;
    this.app.setState(await this.api.deleteTape(this.draft.id));
    toast('Tape deleted');
    this.close();
  }

  async duplicate() {
    if (this.dirty) {
      const ok = await confirmDialog({
        title: 'Discard changes?',
        message: 'Duplicate copies the saved tape. Your unsaved edits will be lost.',
        ok: 'Discard and duplicate',
        danger: true,
      });
      if (!ok) return;
    }
    const res = await this.api.duplicateTape(this.draft.id);
    this.app.setState(res.state);
    toast('Tape duplicated');
    this.open(res.tape.id, this.from);
  }

  // --- adding items --------------------------------------------------------

  addItem(item) {
    const dup = this.draft.items.find((i) => (item.type === 'link' ? i.url === item.url : i.path === item.path));
    if (dup) {
      toast(`${item.name} is already on this tape`);
      return null;
    }
    const added = { id: 'i_' + Math.random().toString(16).slice(2, 12), ...item };
    this.draft.items.push(added);
    this.renderTape();
    if (this.tab === 'tracklist') {
      this.renderPanel();
      const list = this.panel.querySelector('#ed-tracklist');
      if (list) list.scrollTop = list.scrollHeight;
      this.panel.querySelector(`.track-row[data-id="${added.id}"]`)?.classList.add('is-new');
    }
    this.loadIcon(added);
    return added;
  }

  async addLink(rawUrl, label) {
    let url = rawUrl.trim();
    if (!url) return;
    if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) url = 'https://' + url;
    let parsed;
    try {
      parsed = new URL(url);
      if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.hostname.includes('.')) throw new Error();
    } catch {
      toast('That doesn’t look like a web address');
      return;
    }
    const name = label.trim() || parsed.hostname.replace(/^www\./, '');
    const item = this.addItem({ type: 'link', name, url: parsed.href });
    if (item) this.fetchFavicon(item);
    return item;
  }

  async fetchFavicon(item) {
    const fav = await this.api.favicon(item.url);
    if (!fav) return;
    item.favicon = fav;
    this.icons[item.id] = fav;
    this.renderTape();
    if (this.tab === 'tracklist') this.updateRowIcon(item);
  }

  // Adds the frontmost tab of the most recently used browser (Safari, Chrome or Brave).
  async grabTab(btn) {
    btn.disabled = true;
    btn.classList.add('is-busy');
    try {
      const res = await this.api.currentBrowserTab();
      if (res.url) {
        if (this.tab !== 'tracklist') this.setTab('tracklist');
        const added = await this.addLink(res.url, res.title || '');
        if (added) toast(`Added from ${res.browser}`);
      } else if (res.error === 'denied') {
        const ok = await confirmDialog({
          title: `Worktape can’t read ${res.browser}`,
          message: `Allow it in System Settings → Privacy & Security → Automation: find Worktape and turn on ${res.browser}. Then try again.`,
          ok: 'Open System Settings',
          cancel: 'Not now',
        });
        if (ok) this.api.openAutomationSettings();
      } else {
        toast('No browser tab found');
      }
    } finally {
      btn.disabled = false;
      btn.classList.remove('is-busy');
    }
  }

  async addFolders() {
    this.app.busy = true;
    const paths = await this.api.pickFolders();
    this.app.busy = false;
    for (const p of paths) await this.addPath(p);
  }

  async addPath(p) {
    const info = await this.api.inspectPath(p);
    if (!info) return toast('Couldn’t read that item');
    this.addItem({ type: info.type, name: info.name, path: info.path });
  }

  // Finder gives files (apps, folders, files); a browser gives text/uri-list and text/plain.
  async onDrop(dt) {
    const files = [...(dt.files || [])];
    if (this.tab !== 'tracklist') this.setTab('tracklist');
    if (files.length) {
      for (const f of files) {
        const p = this.api.pathForFile(f);
        if (p) await this.addPath(p);
      }
      return;
    }
    const uri = (dt.getData('text/uri-list') || '').split(/\r?\n/).find((l) => l && !l.startsWith('#'));
    const text = uri || (dt.getData('text/plain') || '').trim().split(/\r?\n/)[0];
    const c = classify(text);
    if (c.kind === 'link') return this.addLink(c.url, '');
    if (c.kind === 'path') return this.addPath(c.value);
    toast('Drop an app, file, folder or link');
  }

  // --- icons ---------------------------------------------------------------

  loadIcons() {
    for (const it of this.draft.items) this.loadIcon(it);
  }

  async loadIcon(it) {
    if (it.type === 'link') {
      if (it.favicon) this.icons[it.id] = it.favicon;
      else return;
    } else {
      if (this.icons[it.id]) return;
      const url = await this.api.icon(it.path);
      if (!url) return;
      this.icons[it.id] = url;
    }
    this.renderTape();
    this.updateRowIcon(it);
  }

  updateRowIcon(it) {
    const slot = this.panel.querySelector(`.track-row[data-id="${it.id}"] .row-icon`);
    if (slot && this.icons[it.id])
      slot.innerHTML = `<img class="${it.type === 'link' ? 'is-favicon' : ''}" src="${esc(this.icons[it.id])}" alt="">`;
  }

  async scanApps() {
    this.apps = await this.api.listApps();
    this.refreshSearch?.();
  }
}

// --- helpers -----------------------------------------------------------------

// Position a click region over the big tape, as percentages of the SVG.
function regionStyle(key) {
  const r = DETAILED_REGIONS[key];
  const v = DETAILED_VIEWBOX;
  const pct = (n, d) => `${((n / d) * 100).toFixed(3)}%`;
  return `left:${pct(r.x - v.x, v.w)};top:${pct(r.y - v.y, v.h)};width:${pct(r.w, v.w)};height:${pct(r.h, v.h)}`;
}

// New tapes start on the first preset not used yet, so the shelf stays colourful.
function nextPreset(tapes) {
  const used = new Set(tapes.map((t) => t.preset));
  return (PRESETS.find((p) => !used.has(p.id)) || PRESETS[tapes.length % PRESETS.length]).id;
}

function isExternalDrag(e) {
  const types = [...(e.dataTransfer?.types || [])];
  return types.includes('Files') || types.includes('text/uri-list') || types.includes('text/plain');
}
