// Reads the frontmost tab of the most recently used browser (Safari, Chrome or Brave)
// with AppleScript. macOS asks the user once for Automation permission per browser.

const { execFile } = require('child_process');

const BROWSERS = {
  Safari: { tab: 'current tab', title: 'name' },
  'Google Chrome': { tab: 'active tab', title: 'title' },
  'Brave Browser': { tab: 'active tab', title: 'title' },
};

function run(cmd, args, timeout) {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout }, (err, stdout, stderr) =>
      resolve({ err, stdout: String(stdout), stderr: String(stderr) }),
    );
  });
}

// Running browsers, most recently used first (lsappinfo lists apps front to back).
async function browsersByRecency() {
  const { stdout } = await run('/usr/bin/lsappinfo', ['visibleProcessList'], 3000);
  const ordered = [...stdout.matchAll(/"([^"]+)"/g)].map((m) => m[1]).filter((n) => BROWSERS[n]);
  // Hidden apps don't appear in the visible list, so fall back to anything running.
  for (const name of Object.keys(BROWSERS)) {
    if (ordered.includes(name)) continue;
    const { err } = await run('/usr/bin/pgrep', ['-xq', name], 2000);
    if (!err) ordered.push(name);
  }
  return ordered;
}

function script(name) {
  const { tab, title } = BROWSERS[name];
  // The long AppleEvent timeout covers the first run, when macOS waits on the permission prompt.
  return [
    'with timeout of 180 seconds',
    `  tell application "${name}"`,
    '    if (count of windows) is 0 then return ""',
    `    set t to ${tab} of front window`,
    `    return (URL of t) & linefeed & (${title} of t)`,
    '  end tell',
    'end timeout',
  ].join('\n');
}

// Returns { url, title, browser } or { error: 'denied' | 'none', browser? }.
async function currentBrowserTab() {
  const browsers = await browsersByRecency();
  if (!browsers.length) return { error: 'none' };
  for (const browser of browsers) {
    // Long timeout: the first call waits on the macOS permission prompt.
    let { err, stdout, stderr } = await run('/usr/bin/osascript', ['-e', script(browser)], 190000);
    // The event can time out while the prompt is still up; once it's answered, one retry succeeds.
    if (err && /-1712|timed out/i.test(stderr))
      ({ err, stdout, stderr } = await run('/usr/bin/osascript', ['-e', script(browser)], 15000));
    if (err) {
      // -1743: the user (or macOS) hasn't allowed Worktape to control this app.
      if (/-1743|not allowed|not authori[sz]ed/i.test(stderr)) return { error: 'denied', browser };
      continue; // e.g. the front window isn't a browser window; try the next browser
    }
    const [url, ...rest] = stdout.trim().split('\n');
    if (url && /^https?:/i.test(url)) return { url, title: rest.join(' ').trim(), browser };
  }
  return { error: 'none' };
}

module.exports = { currentBrowserTab, browsersByRecency };
