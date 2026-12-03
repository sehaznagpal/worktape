// App/folder icons and link favicons, cached as data URLs (memory + disk).

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { app, nativeImage, net } = require('electron');

const memory = new Map();
let cacheDir = null;

function dir() {
  if (!cacheDir) {
    cacheDir = path.join(app.getPath('userData'), 'icon-cache');
    fs.mkdirSync(cacheDir, { recursive: true });
  }
  return cacheDir;
}

const keyFor = (p) => crypto.createHash('sha1').update(p).digest('hex');

// Real macOS icon for an .app bundle or folder, 128px PNG data URL.
async function iconForPath(p) {
  if (!p) return null;
  if (memory.has(p)) return memory.get(p);
  const file = path.join(dir(), keyFor(p) + '.png');
  try {
    if (fs.existsSync(file) && fs.existsSync(p)) {
      const url = 'data:image/png;base64,' + fs.readFileSync(file).toString('base64');
      memory.set(p, url);
      return url;
    }
  } catch {}
  if (!fs.existsSync(p)) return null;

  let img = null;
  // Apps: the bundle's own .icns, converted by the built-in sips tool (Quick Look gets some apps wrong, e.g. Safari).
  if (p.endsWith('.app')) img = await bundleIcon(p, file);
  if (!img || img.isEmpty()) {
    try {
      // Quick Look thumbnail: crisp 128px icons for folders and most bundles.
      img = await nativeImage.createThumbnailFromPath(p, { width: 128, height: 128 });
    } catch {}
  }
  if (!img || img.isEmpty()) {
    // 'large' is unsupported on macOS (and crashes), so ask for 'normal' (32px).
    try {
      img = await app.getFileIcon(p, { size: 'normal' });
    } catch {}
  }
  if (!img || img.isEmpty()) return null;

  const png = img.toPNG();
  try {
    fs.writeFileSync(file, png);
  } catch {}
  const url = 'data:image/png;base64,' + png.toString('base64');
  memory.set(p, url);
  return url;
}

function run(cmd, args) {
  return new Promise((resolve) =>
    execFile(cmd, args, { timeout: 5000 }, (err, out) => resolve(err ? null : out.trim())),
  );
}

async function bundleIcon(appPath, outFile) {
  const plist = path.join(appPath, 'Contents', 'Info.plist');
  let name = await run('/usr/bin/plutil', ['-extract', 'CFBundleIconFile', 'raw', plist]);
  if (!name) return null;
  if (!name.endsWith('.icns')) name += '.icns';
  const icns = path.join(appPath, 'Contents', 'Resources', name);
  if (!fs.existsSync(icns)) return null;
  const ok = await run('/usr/bin/sips', ['-s', 'format', 'png', '-Z', '128', icns, '--out', outFile]);
  if (ok === null || !fs.existsSync(outFile)) return null;
  return nativeImage.createFromPath(outFile);
}

// Try the site's favicon once, when a link is added. Returns a data URL or null.
async function fetchFavicon(pageUrl) {
  let origin;
  try {
    origin = new URL(pageUrl).origin;
  } catch {
    return null;
  }
  const candidates = [`${origin}/favicon.ico`, `${origin}/apple-touch-icon.png`, `${origin}/favicon.png`];
  for (const url of candidates) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 3000);
      const res = await net.fetch(url, { signal: ctrl.signal });
      clearTimeout(timer);
      if (!res.ok) continue;
      const type = res.headers.get('content-type') || '';
      if (!type.startsWith('image/')) continue;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length === 0 || buf.length > 200 * 1024) continue;
      // Normalise to PNG where Chromium can decode it (ICO decodes via nativeImage on macOS).
      const img = nativeImage.createFromBuffer(buf);
      if (!img.isEmpty())
        return 'data:image/png;base64,' + img.resize({ width: 64, height: 64 }).toPNG().toString('base64');
      return `data:${type.split(';')[0]};base64,` + buf.toString('base64');
    } catch {}
  }
  return null;
}

module.exports = { iconForPath, fetchFavicon };
