// Tape timer: a tape with a running time (C25, C45, C60, C90 or custom) counts down while
// it plays. Side A ends with a clunk + bell and a notification; if the tape has a Side B
// break, it flips and counts the break down, then offers "Play Side A again" or "Stop".
//
// State lives in store.data.timer so it survives a restart:
//   { tapeId, side: 'A' | 'B' | 'over', startedAt, durationMs, pausedAt, pausedMs }
// Remaining = durationMs - (now or pausedAt - startedAt - pausedMs).

const { Tray, Menu, Notification, nativeImage } = require('electron');

const TICK_MS = 1000;

function fmt(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

// A small cassette outline for the menu bar, drawn into a template bitmap (adapts to light/dark).
function trayIcon() {
  const W = 36,
    H = 36; // 18pt @2x
  const buf = Buffer.alloc(W * H * 4);
  const dot = (x, y) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const i = (y * W + x) * 4;
    buf[i] = 0;
    buf[i + 1] = 0;
    buf[i + 2] = 0;
    buf[i + 3] = 255; // BGRA black (template)
  };
  const rect = (x0, y0, x1, y1, t) => {
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        if (x - x0 < t || x1 - x < t || y - y0 < t || y1 - y < t) dot(x, y);
      }
  };
  const ring = (cx, cy, r, t) => {
    for (let y = -r - 1; y <= r + 1; y++)
      for (let x = -r - 1; x <= r + 1; x++) {
        const d = Math.hypot(x, y);
        if (d <= r && d > r - t) dot(cx + x, cy + y);
      }
  };
  rect(3, 8, 32, 28, 2); // shell
  rect(9, 14, 26, 21, 2); // reel window
  ring(13, 17, 3, 2); // left reel
  ring(22, 17, 3, 2); // right reel
  rect(11, 24, 24, 28, 2); // bottom trapezoid (simplified)
  const img = nativeImage.createFromBitmap(buf, { width: W, height: H, scaleFactor: 2 });
  img.setTemplateImage(true);
  return img;
}

class TapeTimer {
  // hooks: { store, onChange(), onEvent(type, data), playTape(id) }
  constructor(hooks) {
    this.hooks = hooks;
    this.store = hooks.store;
    this.tray = null;
    this.interval = null;
    this.notes = new Set(); // keep notifications alive until they're dealt with
  }

  get state() {
    return this.store.data.timer || null;
  }

  tapeOf(state = this.state) {
    return state && this.store.getTape(state.tapeId);
  }

  remaining(now = Date.now()) {
    const t = this.state;
    if (!t || t.side === 'over') return 0;
    const elapsed = (t.pausedAt ?? now) - t.startedAt - (t.pausedMs || 0);
    return Math.max(0, t.durationMs - elapsed);
  }

  // Call once at startup: picks up a timer saved before quitting.
  restore() {
    if (!this.state) return;
    if (!this.tapeOf()) return this.stop();
    this.run();
  }

  // Playing a tape: start Side A if it has a length, otherwise no timer.
  startForTape(tape) {
    if (tape && tape.lengthMin > 0) this.startSide(tape.id, 'A', tape.lengthMin);
    else if (this.state) this.stop();
  }

  startSide(tapeId, side, minutes) {
    this.store.data.timer = {
      tapeId,
      side,
      startedAt: Date.now(),
      durationMs: Math.round(minutes * 60000),
      pausedAt: null,
      pausedMs: 0,
    };
    this.save();
    this.run();
  }

  pause() {
    const t = this.state;
    if (!t || t.pausedAt || t.side === 'over') return;
    t.pausedAt = Date.now();
    this.save();
    this.update();
  }

  resume() {
    const t = this.state;
    if (!t || !t.pausedAt) return;
    t.pausedMs = (t.pausedMs || 0) + (Date.now() - t.pausedAt);
    t.pausedAt = null;
    this.save();
    this.update();
  }

  skipToBreak() {
    const t = this.state;
    if (t?.side === 'A' && this.tapeOf()?.breakMin > 0) this.finishSide({ skipped: true });
  }

  playSideAAgain() {
    const tape = this.tapeOf();
    this.clearNotes();
    if (tape)
      this.hooks.playTape(tape.id); // replays the tape, which restarts Side A
    else this.stop();
  }

  stop() {
    this.store.data.timer = null;
    this.save();
    clearInterval(this.interval);
    this.interval = null;
    this.clearNotes();
    if (this.tray) {
      this.tray.destroy();
      this.tray = null;
      this.menuKey = null;
    }
    this.hooks.onChange();
  }

  // --- internals -----------------------------------------------------------

  save() {
    this.store.write();
    this.hooks.onChange();
  }

  run() {
    clearInterval(this.interval);
    this.interval = setInterval(() => this.tick(), TICK_MS);
    this.tick();
  }

  tick() {
    const t = this.state;
    if (!t) return this.stop();
    if (t.side !== 'over' && !t.pausedAt && this.remaining() <= 0) return this.finishSide();
    this.update();
  }

  finishSide({ skipped = false } = {}) {
    const t = this.state;
    const tape = this.tapeOf();
    if (!t || !tape) return this.stop();
    if (t.side === 'A') {
      this.hooks.onEvent('side-a-done', { skipped });
      this.notify(
        'Side A done — time for a break',
        tape.breakMin > 0
          ? `Side B: a ${tape.breakMin}-minute break starts now.`
          : `“${tape.name || 'Untitled tape'}” has run out.`,
      );
      if (tape.breakMin > 0) {
        this.hooks.onEvent('flip');
        this.startSide(tape.id, 'B', tape.breakMin);
      } else {
        this.stop();
      }
    } else if (t.side === 'B') {
      // Break over: wait for the user to choose (notification buttons, menu bar or case menu).
      this.store.data.timer = { ...t, side: 'over', pausedAt: null };
      this.save();
      clearInterval(this.interval);
      this.interval = null;
      this.hooks.onEvent('break-done');
      this.notify('Break’s over', `Play Side A of “${tape.name || 'Untitled tape'}” again?`, {
        actions: [{ type: 'button', text: 'Play Side A again' }],
        closeButtonText: 'Stop',
        onAction: () => this.playSideAAgain(),
        onClose: () => {
          if (this.state?.side === 'over') this.stop();
        },
      });
      this.update();
    }
  }

  notify(title, body, { actions, closeButtonText, onAction, onClose } = {}) {
    if (!Notification.isSupported()) return;
    // Silent: Worktape plays its own clunk and bell (and respects the Sounds setting).
    const n = new Notification({ title, body, silent: true, actions: actions || [], closeButtonText });
    this.notes.add(n);
    n.on('action', () => {
      this.notes.delete(n);
      onAction?.();
    });
    n.on('close', () => {
      this.notes.delete(n);
      onClose?.();
    });
    n.on('click', () => {
      this.notes.delete(n);
      this.hooks.onEvent('notification-click');
    });
    n.show();
  }

  clearNotes() {
    for (const n of this.notes) {
      try {
        n.close();
      } catch {}
    }
    this.notes.clear();
  }

  // Menu bar item and its menu, kept in step with the state.
  update() {
    const t = this.state;
    if (!t) return;
    if (!this.tray) {
      this.tray = new Tray(trayIcon());
      this.tray.setToolTip('Worktape timer');
    }
    const icon = t.side === 'over' ? '☕' : t.pausedAt ? '❚❚' : '▶';
    const label = t.side === 'over' ? 'Break over' : `${t.side === 'B' ? 'Break ' : ''}${fmt(this.remaining())}`;
    this.tray.setTitle(` ${icon} ${label}`, { fontType: 'monospacedDigit' });
    const key = `${t.side}|${!!t.pausedAt}|${this.tapeOf()?.breakMin > 0}`;
    if (key !== this.menuKey) {
      this.menuKey = key;
      this.tray.setContextMenu(Menu.buildFromTemplate(this.menuTemplate()));
    }
  }

  menuTemplate() {
    const t = this.state;
    const tape = this.tapeOf();
    const title = {
      label: `${tape?.name || 'Untitled tape'} · ${t.side === 'B' ? 'Side B (break)' : t.side === 'over' ? 'Break over' : 'Side A'}`,
      enabled: false,
    };
    if (t.side === 'over') {
      return [
        title,
        { type: 'separator' },
        { label: 'Play Side A again', click: () => this.playSideAAgain() },
        { label: 'Stop', click: () => this.stop() },
      ];
    }
    return [
      title,
      { type: 'separator' },
      t.pausedAt ? { label: 'Resume', click: () => this.resume() } : { label: 'Pause', click: () => this.pause() },
      { label: 'Skip to break', enabled: t.side === 'A' && tape?.breakMin > 0, click: () => this.skipToBreak() },
      { label: 'Stop', click: () => this.stop() },
    ];
  }
}

module.exports = { TapeTimer, fmt };
