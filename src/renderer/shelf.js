// Level 2: the shelf of tapes, with normal / edit / reorder modes.

import { shelfTapeSvg, fitShelfNames, esc } from './tape.js';
import { icon } from './icons.js';
import { wait, toast, confirmDialog } from './ui.js';
import { sortable } from './sortable.js';

export class Shelf {
  constructor(app, api) {
    this.app = app;
    this.api = api;
    this.el = document.getElementById('shelf');
    this.list = document.getElementById('shelf-list');
    this.toolbar = document.getElementById('shelf-toolbar');
    this.mode = 'normal'; // 'normal' | 'edit' | 'reorder' | 'timer'

    this.list.addEventListener('click', (e) => this.onClick(e));
    this.list.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('shelf-item')) {
        e.preventDefault();
        this.activate(e.target.dataset.id);
      }
    });
    this.list.addEventListener('contextmenu', (e) => this.onContextMenu(e));
    this.toolbar.addEventListener('click', (e) => this.onToolbar(e));

    // Reorder mode: drag tapes; the new order is kept locally and saved on Done.
    sortable(this.list, {
      items: '.shelf-slot',
      enabled: () => this.mode === 'reorder',
      onEnd: (ids) => {
        this.order = ids;
        this.render();
      },
    });
  }

  // Tapes in display order (a pending reorder wins over the saved order).
  get tapes() {
    const { tapes } = this.app;
    if (!this.order) return tapes;
    const byId = new Map(tapes.map((t) => [t.id, t]));
    return this.order.map((id) => byId.get(id)).filter(Boolean);
  }

  render() {
    const { tapes } = this;
    const missing = this.app.state.missing || {};
    this.el.classList.toggle('shelf-mode-normal', this.mode === 'normal');
    this.el.classList.toggle('shelf-mode-edit', this.mode === 'edit');
    this.el.classList.toggle('shelf-mode-timer', this.mode === 'timer');
    this.el.classList.toggle('shelf-mode-reorder', this.mode === 'reorder');

    if (tapes.length === 0) {
      this.list.innerHTML = `<div class="shelf-empty">No tapes yet.<br>Press + to make one.</div>`;
    } else {
      this.list.innerHTML = tapes
        .map((t, i) => {
          const miss = (missing[t.id] || []).length;
          const label = t.items.length === 0 ? 'Blank tape, click to edit' : `Play ${t.name || 'Untitled tape'}`;
          return `<div class="shelf-slot" data-id="${t.id}">
            <div class="shelf-item" data-id="${t.id}" role="button" tabindex="0" aria-label="${esc(label)}">
              ${shelfTapeSvg(t, i)}
              ${this.app.state.data.nowPlaying?.tapeId === t.id ? `<span class="playing-badge"><span class="eq" aria-hidden="true"><i></i><i></i><i></i></span>Playing<button class="playing-eject" data-act="eject" aria-label="Eject tape" title="Eject">${icon('eject', 11)}</button></span>` : ''}
              ${miss ? `<span class="missing-badge" title="${miss} item${miss > 1 ? 's' : ''} missing">${icon('warning', 11)}${miss} missing</span>` : ''}
              <span class="edit-overlay">${icon(this.mode === 'timer' ? 'clock' : 'pencil', 18)}${this.mode === 'timer' ? `<span class="overlay-label">${t.lengthMin ? `C${t.lengthMin}` : 'Set timer'}</span>` : ''}</span>
            </div>
            <span class="drag-handle" aria-hidden="true">${icon('grip', 16)}</span>
          </div>`;
        })
        .join('');
      fitShelfNames(this.list);
    }
    this.renderToolbar();
  }

  renderToolbar() {
    if (this.mode === 'normal') {
      this.toolbar.innerHTML = `
        <button class="icon-btn" data-act="add" data-tip="New tape" aria-label="New tape">${icon('plus', 18)}</button>
        <button class="icon-btn" data-act="reorder" data-tip="Reorder tapes" aria-label="Reorder tapes" ${this.app.tapes.length < 2 ? 'disabled' : ''}>${icon('reorder', 18)}</button>
        <button class="icon-btn" data-act="edit" data-tip="Edit tapes" aria-label="Edit tapes" ${this.app.tapes.length < 1 ? 'disabled' : ''}>${icon('pencil', 18)}</button>
        <button class="icon-btn" data-act="timer" data-tip="Set a timer" aria-label="Set a timer" ${this.app.tapes.length < 1 ? 'disabled' : ''}>${icon('clock', 18)}</button>`;
    } else if (this.mode === 'timer') {
      // Timer mode: like edit mode, but the clock button stays visible and lit.
      this.toolbar.innerHTML = `
        <div class="toolbar-mode">
          <span class="toolbar-hint">Click a tape to set its timer</span>
          <div class="toolbar-row">
            <button class="icon-btn is-active" data-act="done" data-tip="Done" aria-label="Leave timer mode" aria-pressed="true">${icon('clock', 18)}</button>
            <button class="btn btn-primary" data-act="done">Done</button>
          </div>
        </div>`;
    } else {
      const hint = this.mode === 'edit' ? 'Click a tape to edit it' : 'Drag tapes to reorder';
      this.toolbar.innerHTML = `
        <div class="toolbar-mode">
          <span class="toolbar-hint">${hint}</span>
          <button class="btn btn-primary" data-act="done">Done</button>
        </div>`;
    }
  }

  // Tapes drop onto the shelf one after another when it opens.
  animateIn() {
    this.list.querySelectorAll('.shelf-slot').forEach((el, i) => el.style.setProperty('--i', Math.min(i, 6)));
    this.el.classList.remove('is-entering');
    void this.el.offsetWidth;
    this.el.classList.add('is-entering');
    clearTimeout(this.enterTimer);
    this.enterTimer = setTimeout(() => this.el.classList.remove('is-entering'), 900);
  }

  // Full height the shelf wants for its content (before the max-height cap).
  naturalHeight() {
    const border = 2 * parseFloat(getComputedStyle(this.el).borderTopWidth);
    const listTop = parseFloat(getComputedStyle(this.list).marginTop);
    return Math.ceil(border + listTop + this.list.scrollHeight + this.toolbar.offsetHeight);
  }

  setMode(mode) {
    if (this.mode === mode) return;
    this.mode = mode;
    this.order = null;
    this.render();
  }

  // Leave edit/reorder mode; reorder saves the new order.
  async done() {
    if (this.mode === 'reorder' && this.order) {
      const ids = this.order;
      const changed = ids.join(',') !== this.app.tapes.map((t) => t.id).join(',');
      this.order = null;
      if (changed) {
        this.app.setState(await this.api.reorder(ids));
        toast('New order saved');
      }
    }
    this.setMode('normal');
  }

  activate(id) {
    if (this.mode === 'edit') return this.app.openEditor(id);
    if (this.mode === 'timer') return this.app.openEditor(id, { tab: 'timer' });
    if (this.mode === 'normal') return this.app.play(id, { fromShelf: true });
  }

  onClick(e) {
    if (e.target.closest('[data-act=eject]')) return this.app.openEject();
    const item = e.target.closest('.shelf-item');
    if (!item || this.mode === 'reorder') return;
    this.activate(item.dataset.id);
  }

  async onToolbar(e) {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (!act) return;
    if (act === 'add') this.app.openEditor(null);
    if (act === 'edit') this.setMode('edit');
    if (act === 'timer') this.setMode('timer');
    if (act === 'reorder') this.setMode('reorder');
    if (act === 'done') this.done();
  }

  async onContextMenu(e) {
    const item = e.target.closest('.shelf-item');
    if (!item) return;
    e.preventDefault();
    const id = item.dataset.id;
    this.app.busy = true;
    const choice = await this.api.tapeMenu(id);
    this.app.busy = false;
    if (choice === 'edit') this.app.openEditor(id);
    if (choice === 'duplicate') {
      const res = await this.api.duplicateTape(id);
      this.app.setState(res.state);
      this.app.resizeShelf();
    }
    if (choice === 'delete') this.confirmDelete(id);
  }

  async confirmDelete(id) {
    const tape = this.app.tapes.find((t) => t.id === id);
    if (!tape) return;
    const ok = await confirmDialog({
      title: `Delete “${tape.name || 'Untitled tape'}”?`,
      message: 'The tape is removed from the shelf. The apps, links and folders on it are not touched.',
      ok: 'Delete',
      danger: true,
    });
    if (!ok) return;
    this.app.setState(await this.api.deleteTape(id));
    if (this.app.tapes.length < 2 && this.mode === 'reorder') this.setMode('normal');
    if (this.app.tapes.length === 0 && (this.mode === 'edit' || this.mode === 'timer')) this.setMode('normal');
    this.app.resizeShelf();
    toast('Tape deleted');
  }

  async pressAnimation(id) {
    const el = this.list.querySelector(`.shelf-item[data-id="${id}"]`);
    if (!el) return;
    el.classList.add('is-pressed');
    this.el.classList.add('is-playing');
    await wait(260);
    el.classList.remove('is-pressed');
    setTimeout(() => this.el.classList.remove('is-playing'), 600);
  }
}
