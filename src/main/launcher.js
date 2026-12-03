// Plays a tape: opens its items in tracklist order, staggered.

const fs = require('fs');
const { shell } = require('electron');
const { execFile } = require('child_process');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function itemExists(item) {
  if (item.type === 'link') return isValidUrl(item.url);
  return !!item.path && fs.existsSync(item.path);
}

function isValidUrl(url) {
  try {
    const u = new URL(url);
    return ['http:', 'https:', 'mailto:'].includes(u.protocol);
  } catch {
    return false;
  }
}

function openInSafari(url) {
  return new Promise((resolve, reject) => {
    execFile('open', ['-a', 'Safari', url], (err) => (err ? reject(err) : resolve()));
  });
}

async function openItem(item, openLinksIn) {
  if (item.type === 'link') {
    if (openLinksIn === 'safari') await openInSafari(item.url);
    else await shell.openExternal(item.url);
    return;
  }
  // Apps come to the front if already running; folders open in Finder.
  const err = await shell.openPath(item.path);
  if (err) throw new Error(err);
}

// Returns { opened, missing: [itemId], failed: [itemId] }.
async function playItems(items, { openLinksIn = 'default', staggerMs = 250 } = {}) {
  const result = { opened: 0, missing: [], failed: [] };
  let first = true;
  for (const item of items) {
    if (!itemExists(item)) {
      result.missing.push(item.id);
      continue;
    }
    if (!first) await wait(staggerMs);
    first = false;
    try {
      await openItem(item, openLinksIn);
      result.opened++;
    } catch (err) {
      console.error('Could not open', item, err.message);
      result.failed.push(item.id);
    }
  }
  return result;
}

module.exports = { playItems, itemExists, isValidUrl };
