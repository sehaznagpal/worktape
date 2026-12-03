// Scans the usual folders for installed .app bundles.

const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOTS = ['/Applications', '/System/Applications', path.join(os.homedir(), 'Applications')];

function scanDir(dir, depth, out) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    if (e.name.startsWith('.')) continue;
    const full = path.join(dir, e.name);
    if (e.name.endsWith('.app')) {
      out.push({ name: e.name.slice(0, -4), path: full });
    } else if ((e.isDirectory() || e.isSymbolicLink()) && depth > 0) {
      // e.g. /Applications/Utilities, vendor folders
      scanDir(full, depth - 1, out);
    }
  }
}

function listApps() {
  const out = [];
  for (const root of ROOTS) scanDir(root, 2, out);
  const seen = new Set();
  return out.filter((a) => (seen.has(a.path) ? false : seen.add(a.path))).sort((a, b) => a.name.localeCompare(b.name));
}

module.exports = { listApps };
