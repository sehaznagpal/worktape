// Eject: find which of the now-playing tape's items are open right now, and close the ones
// the user ticks. Apps are asked to quit (never force-quit), links close only their matching
// browser tabs (the browser keeps running), folders close only their Finder windows.

const path = require('path');
const { execFile } = require('child_process');

const TAB = 'character id 9';
const BROWSERS = ['Safari', 'Google Chrome', 'Brave Browser'];
const NEVER_QUIT = new Set(['com.apple.finder', 'com.sehaznagpal.worktape', 'com.github.Electron']);
const SAFE_ID = /^[A-Za-z0-9.-]+$/;

function run(cmd, args, timeout = 8000) {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout }, (err, stdout, stderr) =>
      resolve({ err, stdout: String(stdout), stderr: String(stderr) }),
    );
  });
}

const osa = (lines, timeout) => run('/usr/bin/osascript', ['-e', lines.join('\n')], timeout);
const denied = (stderr) => /-1743|not allowed|not authori[sz]ed/i.test(stderr);

// --- matching ----------------------------------------------------------------

// Same link if they only differ by http/https, "www.", host case or trailing slashes.
function normUrl(url) {
  let s = String(url || '')
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '');
  const cut = s.search(/[/?#]/);
  const host = (cut < 0 ? s : s.slice(0, cut)).toLowerCase();
  const rest = cut < 0 ? '' : s.slice(cut);
  return (host + rest).replace(/\/+$/, '').replace(/\/+([?#])/, '$1');
}

// Paths compare without trailing slashes and case-insensitively (APFS default).
const normPath = (p) =>
  path
    .resolve(String(p || ''))
    .replace(/\/+$/, '')
    .toLowerCase();

// --- what's open ---------------------------------------------------------------

async function bundleIdOf(appPath) {
  const { err, stdout } = await run('/usr/bin/plutil', [
    '-extract',
    'CFBundleIdentifier',
    'raw',
    path.join(appPath, 'Contents', 'Info.plist'),
  ]);
  const id = stdout.trim();
  return !err && SAFE_ID.test(id) ? id : null;
}

async function runningBundleIds() {
  const { stdout } = await run('/usr/bin/lsappinfo', ['list'], 5000);
  return new Set([...stdout.matchAll(/bundleID="([^"]+)"/g)].map((m) => m[1]));
}

const isRunning = async (name) => !(await run('/usr/bin/pgrep', ['-xq', name], 2000)).err;

// Every open tab of a running browser: [{ browser, windowId, index, url }]. Browsers that
// aren't running are skipped (AppleScript would launch them).
async function browserTabs(browser) {
  if (!(await isRunning(browser))) return { tabs: [] };
  const { err, stdout, stderr } = await osa(
    [
      'with timeout of 120 seconds',
      `tell application "${browser}"`,
      '  set out to ""',
      '  repeat with n from 1 to (count of windows)',
      '    try',
      '      set w to window n',
      '      set wid to (id of w) as text',
      '      repeat with i from 1 to (count of tabs of w)',
      '        try',
      `          set out to out & wid & ${TAB} & (i as text) & ${TAB} & ((URL of tab i of w) as text) & linefeed`,
      '        end try',
      '      end repeat',
      '    end try',
      '  end repeat',
      '  return out',
      'end tell',
      'end timeout',
    ],
    130000,
  );
  if (err) return { tabs: [], denied: denied(stderr) };
  const tabs = stdout
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [windowId, index, url] = line.split('\t');
      return { browser, windowId: Number(windowId), index: Number(index), url };
    });
  return { tabs };
}

// Every Finder window with the folder it shows: [{ windowId, path }].
async function finderWindows() {
  const { err, stdout, stderr } = await osa(
    [
      'with timeout of 120 seconds',
      'tell application "Finder"',
      '  set out to ""',
      '  repeat with n from 1 to (count of Finder windows)',
      '    try',
      '      set w to Finder window n',
      '      set wid to (id of w) as text',
      '      set p to POSIX path of ((target of w) as alias)',
      `      set out to out & wid & ${TAB} & p & linefeed`,
      '    end try',
      '  end repeat',
      '  return out',
      'end tell',
      'end timeout',
    ],
    130000,
  );
  if (err) return { windows: [], denied: denied(stderr) };
  const windows = stdout
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [windowId, p] = line.split('\t');
      return { windowId: Number(windowId), path: p };
    });
  return { windows };
}

// Items of the tape that are open now, each with a key the renderer sends back to eject.
// Returns { entries: [{ key, type, name, detail, path?, url? }], blocked: ['Safari', 'Finder'] }.
async function openItems(items) {
  const needsTabs = items.some((i) => i.type === 'link');
  const needsFinder = items.some((i) => i.type === 'folder');
  const [running, tabResults, finder] = await Promise.all([
    runningBundleIds(),
    needsTabs ? Promise.all(BROWSERS.map(browserTabs)) : [],
    needsFinder ? finderWindows() : { windows: [] },
  ]);
  const tabs = tabResults.flatMap((r) => r.tabs);
  const blocked = [...BROWSERS.filter((_, i) => tabResults[i]?.denied), ...(finder.denied ? ['Finder'] : [])];

  const entries = [];
  for (const it of items) {
    if (it.type === 'app' && it.path) {
      const bundleId = await bundleIdOf(it.path);
      if (bundleId && running.has(bundleId) && !NEVER_QUIT.has(bundleId)) {
        entries.push({ key: `app:${it.id}`, type: 'app', name: it.name, detail: 'Quit app', path: it.path });
      }
    } else if (it.type === 'link') {
      const want = normUrl(it.url);
      const hits = tabs.filter((t) => normUrl(t.url) === want);
      if (hits.length) {
        const where = [...new Set(hits.map((h) => h.browser))].join(', ');
        entries.push({
          key: `link:${it.id}`,
          type: 'link',
          name: it.name,
          detail: `Close ${hits.length} tab${hits.length > 1 ? 's' : ''} in ${where}`,
          url: it.url,
          favicon: it.favicon,
        });
      }
    } else if (it.type === 'folder') {
      const want = normPath(it.path);
      const hits = finder.windows.filter((w) => normPath(w.path) === want);
      if (hits.length) {
        entries.push({
          key: `folder:${it.id}`,
          type: 'folder',
          name: it.name,
          detail: `Close ${hits.length} Finder window${hits.length > 1 ? 's' : ''}`,
          path: it.path,
        });
      }
    }
  }
  return { entries, blocked };
}

// --- closing -------------------------------------------------------------------

// Quit like choosing Quit from the app's menu. Waits for the app's answer, so a cancelled
// "Save changes?" comes back as -128 and is reported, without holding up the other items.
async function quitApp(appPath) {
  const bundleId = await bundleIdOf(appPath);
  if (!bundleId || NEVER_QUIT.has(bundleId)) return { ok: false, reason: 'Can’t quit this app' };
  const { err, stderr } = await osa(
    ['with timeout of 600 seconds', `  tell application id "${bundleId}" to quit`, 'end timeout'],
    610000,
  );
  if (!err || /-600/.test(stderr)) return { ok: true }; // -600: it had already quit
  if (/-128|cancel/i.test(stderr)) return { ok: false, reason: 'Quit was cancelled (unsaved work?)' };
  if (/-1712|timed out/i.test(stderr)) return { ok: false, reason: 'Still waiting on the app (save prompt?)' };
  return { ok: false, reason: 'The app didn’t quit' };
}

// Close the given tabs of one browser in one go, highest index first so positions stay valid.
async function closeTabs(browser, targets) {
  const fresh = (await browserTabs(browser)).tabs;
  const wanted = new Set(targets.map(normUrl));
  const hits = fresh
    .filter((t) => wanted.has(normUrl(t.url)))
    .sort((a, b) => a.windowId - b.windowId || b.index - a.index);
  if (!hits.length) return { ok: true };
  const { err, stderr } = await osa(
    [
      'with timeout of 60 seconds',
      `tell application "${browser}"`,
      ...hits.map((h) => `  try\n    close tab ${h.index} of window id ${h.windowId}\n  end try`),
      'end tell',
      'end timeout',
    ],
    65000,
  );
  if (err)
    return {
      ok: false,
      reason: denied(stderr) ? `Worktape isn’t allowed to control ${browser}` : `Couldn’t close the tab in ${browser}`,
    };
  return { ok: true };
}

async function closeFinderWindows(paths) {
  const { windows, denied: no } = await finderWindows();
  if (no) return { ok: false, reason: 'Worktape isn’t allowed to control Finder' };
  const wanted = new Set(paths.map(normPath));
  const hits = windows.filter((w) => wanted.has(normPath(w.path)));
  if (!hits.length) return { ok: true };
  // Finder can't close "every window whose id is …", so walk the windows back to front.
  const ids = hits.map((h) => `"${h.windowId}"`).join(', ');
  const { err } = await osa(
    [
      'tell application "Finder"',
      `  set targets to {${ids}}`,
      '  repeat with n from (count of Finder windows) to 1 by -1',
      '    try',
      '      if targets contains ((id of Finder window n) as text) then close Finder window n',
      '    end try',
      '  end repeat',
      'end tell',
    ],
    30000,
  );
  return err ? { ok: false, reason: 'Couldn’t close the Finder window' } : { ok: true };
}

// Close the chosen entries. Every item runs independently (Promise.allSettled), so a slow
// app or a failure never stops the rest. onResult(key, { ok, reason }) fires as each settles.
async function ejectItems(items, keys, onResult = () => {}) {
  const byKey = new Map(items.map((it) => [`${it.type}:${it.id}`, it]));
  const chosen = keys.map((k) => byKey.get(k)).filter(Boolean);
  const report = (key) => (res) => {
    onResult(key, res);
    return { key, ...res };
  };
  const failed = (key) => (e) => report(key)({ ok: false, reason: String(e?.message || e) });

  const jobs = [];
  // Apps: one quit each.
  for (const it of chosen.filter((i) => i.type === 'app')) {
    const key = `app:${it.id}`;
    jobs.push(quitApp(it.path).then(report(key), failed(key)));
  }
  // Links: one pass per browser (so tab positions don't shift under a concurrent close),
  // then each link is checked: it succeeded if none of its tabs is still open.
  const links = chosen.filter((i) => i.type === 'link');
  if (links.length) {
    const closing = Promise.allSettled(
      BROWSERS.map((b) =>
        closeTabs(
          b,
          links.map((l) => l.url),
        ),
      ),
    );
    const after = closing.then(async (rs) => {
      const left = (await Promise.all(BROWSERS.map(browserTabs))).flatMap((r) => r.tabs);
      const reasons = rs
        .map((r) => (r.status === 'fulfilled' ? r.value : { ok: false, reason: String(r.reason) }))
        .filter((r) => !r.ok);
      return { left, reason: reasons[0]?.reason || 'The tab is still open' };
    });
    for (const it of links) {
      const key = `link:${it.id}`;
      const want = normUrl(it.url);
      jobs.push(
        after
          .then(({ left, reason }) =>
            left.some((t) => normUrl(t.url) === want) ? { ok: false, reason } : { ok: true },
          )
          .then(report(key), failed(key)),
      );
    }
  }
  // Folders: one Finder pass, then each folder is checked the same way.
  const folders = chosen.filter((i) => i.type === 'folder');
  if (folders.length) {
    const after = closeFinderWindows(folders.map((f) => f.path)).then(async (res) => ({
      res,
      left: (await finderWindows()).windows,
    }));
    for (const it of folders) {
      const key = `folder:${it.id}`;
      const want = normPath(it.path);
      jobs.push(
        after
          .then(({ res, left }) =>
            left.some((w) => normPath(w.path) === want)
              ? { ok: false, reason: res.reason || 'The Finder window is still open' }
              : { ok: true },
          )
          .then(report(key), failed(key)),
      );
    }
  }

  const settled = await Promise.allSettled(jobs);
  return settled.map((s) => (s.status === 'fulfilled' ? s.value : { ok: false, reason: String(s.reason) }));
}

module.exports = { openItems, ejectItems, normUrl, normPath };
