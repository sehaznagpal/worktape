// worktape.json in userData: load, save, and tape operations.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// Presets renamed to match Figma (see src/presets.js RENAMED).
const RENAMED_PRESETS = { butter: 'mustard', chalk: 'silver', cherry: 'coral' };

const newId = (prefix) => `${prefix}_${crypto.randomBytes(5).toString('hex')}`;

function defaults() {
  return {
    version: 1,
    tapes: [
      {
        id: newId('t'),
        name: 'Starter tape',
        preset: 'bloom',
        items: [
          { id: newId('i'), type: 'app', name: 'Safari', path: '/Applications/Safari.app' },
          { id: newId('i'), type: 'app', name: 'Notes', path: '/System/Applications/Notes.app' },
        ],
        openLinksIn: 'default',
        createdAt: new Date().toISOString(),
        lastPlayedAt: null,
        playCount: 0,
      },
    ],
    playAtLoginTapeId: null,
    lastPlayedTapeId: null,
    // { tapeId, startedAt } until ejected or another tape is played
    nowPlaying: null,
    // Running tape timer, see timer.js: { tapeId, side, startedAt, durationMs, pausedAt, pausedMs }
    timer: null,
    settings: {
      position: { edge: 'bottom-right', offsetX: 20, offsetY: 20 },
      launchAtLogin: true,
      staggerMs: 250,
      sounds: true,
    },
  };
}

class Store {
  constructor(dir) {
    this.file = path.join(dir, 'worktape.json');
    this.data = this.load();
  }

  load() {
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      const base = defaults();
      const tapes = (raw.tapes || []).map((t) =>
        RENAMED_PRESETS[t.preset] ? { ...t, preset: RENAMED_PRESETS[t.preset] } : t,
      );
      return { ...base, ...raw, settings: { ...base.settings, ...(raw.settings || {}) }, tapes };
    } catch (err) {
      if (err.code !== 'ENOENT') {
        // Keep a copy of an unreadable file instead of silently overwriting it.
        try {
          fs.copyFileSync(this.file, this.file + '.broken-' + Date.now());
        } catch {}
      }
      const data = defaults();
      this.write(data);
      return data;
    }
  }

  write(data = this.data) {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
    fs.renameSync(tmp, this.file);
  }

  getTape(id) {
    return this.data.tapes.find((t) => t.id === id);
  }

  // Insert or update a tape from the editor. Returns the saved tape.
  saveTape(input, { playAtLogin } = {}) {
    const clean = {
      id: input.id || newId('t'),
      name: String(input.name || '').trim(),
      preset: input.preset,
      items: (input.items || []).map((it) => ({ ...it, id: it.id || newId('i') })),
      openLinksIn: input.openLinksIn === 'safari' ? 'safari' : 'default',
      // Running time in minutes (C25/C45/C60/C90 or custom), and the Side B break in minutes.
      lengthMin: Number(input.lengthMin) > 0 ? Math.min(600, Math.round(Number(input.lengthMin))) : null,
      breakMin: [5, 10, 15].includes(Number(input.breakMin)) ? Number(input.breakMin) : 0,
    };
    const existing = this.getTape(clean.id);
    if (existing) {
      Object.assign(existing, clean);
    } else {
      this.data.tapes.push({ ...clean, createdAt: new Date().toISOString(), lastPlayedAt: null, playCount: 0 });
    }
    if (playAtLogin === true) this.data.playAtLoginTapeId = clean.id;
    if (playAtLogin === false && this.data.playAtLoginTapeId === clean.id) this.data.playAtLoginTapeId = null;
    this.write();
    return this.getTape(clean.id);
  }

  deleteTape(id) {
    this.data.tapes = this.data.tapes.filter((t) => t.id !== id);
    if (this.data.playAtLoginTapeId === id) this.data.playAtLoginTapeId = null;
    if (this.data.lastPlayedTapeId === id) this.data.lastPlayedTapeId = null;
    if (this.data.nowPlaying?.tapeId === id) this.data.nowPlaying = null;
    if (this.data.timer?.tapeId === id) this.data.timer = null;
    this.write();
  }

  duplicateTape(id) {
    const index = this.data.tapes.findIndex((t) => t.id === id);
    if (index < 0) return null;
    const src = this.data.tapes[index];
    const copy = {
      ...JSON.parse(JSON.stringify(src)),
      id: newId('t'),
      name: copyName(src.name),
      createdAt: new Date().toISOString(),
      lastPlayedAt: null,
      playCount: 0,
    };
    copy.items = copy.items.map((it) => ({ ...it, id: newId('i') }));
    this.data.tapes.splice(index + 1, 0, copy);
    this.write();
    return copy;
  }

  reorder(ids) {
    const byId = new Map(this.data.tapes.map((t) => [t.id, t]));
    const ordered = ids.map((id) => byId.get(id)).filter(Boolean);
    // Anything not mentioned keeps its place at the end.
    for (const t of this.data.tapes) if (!ids.includes(t.id)) ordered.push(t);
    this.data.tapes = ordered;
    this.write();
  }

  // Playing a tape makes it the now-playing tape (replacing any other).
  setNowPlaying(tapeId) {
    this.data.nowPlaying = { tapeId, startedAt: new Date().toISOString() };
    this.write();
  }

  clearNowPlaying() {
    this.data.nowPlaying = null;
    this.write();
  }

  markPlayed(id) {
    const tape = this.getTape(id);
    if (!tape) return;
    tape.lastPlayedAt = new Date().toISOString();
    tape.playCount = (tape.playCount || 0) + 1;
    this.data.lastPlayedTapeId = id;
    this.write();
  }
}

function copyName(name) {
  const base = name || 'Untitled tape';
  return /copy$/i.test(base) ? base : `${base} copy`;
}

module.exports = { Store, newId };
