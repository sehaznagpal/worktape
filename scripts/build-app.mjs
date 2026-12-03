// Builds Worktape.app into dist/, and with --install copies it to /Applications
// and puts a shortcut on the Desktop.  Run: npm run app
//
// The app is unsigned, which is fine for running on the Mac that built it.

import { packager } from '@electron/packager';
import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const install = process.argv.includes('--install');

const [appDir] = await packager({
  dir: root,
  out: path.join(root, 'dist'),
  name: 'Worktape',
  platform: 'darwin',
  arch: process.arch,
  icon: path.join(root, 'build', 'icon.icns'),
  appBundleId: 'com.sehaznagpal.worktape',
  appCategoryType: 'public.app-category.productivity',
  // A menu-bar style app: no Dock icon, even for the moment before the window opens.
  extendInfo: {
    LSUIElement: true,
    // Shown in the macOS prompt the first time "Current tab" reads a browser.
    NSAppleEventsUsageDescription: 'Worktape reads the tab open in your browser so you can add it to a tape.',
    // Alerts (not banners), so the "Break's over" notification can show its buttons.
    NSUserNotificationAlertStyle: 'alert',
  },
  asar: true,
  overwrite: true,
  prune: true,
  ignore: [
    /^\/dist($|\/)/,
    /^\/build($|\/)/,
    /^\/scripts($|\/)/,
    /^\/assets\/(figma|reference)($|\/)/,
    /^\/\.claude($|\/)/,
    /^\/SPEC\.md$/,
  ],
});
const built = path.join(appDir, 'Worktape.app');
console.log('Built', path.relative(root, built));

if (install) {
  // Quit a running copy (dev or installed) so the new one can start.
  try {
    execFileSync('/usr/bin/pkill', ['-f', 'Worktape.app/Contents/MacOS/Worktape']);
  } catch {}
  try {
    execFileSync('/usr/bin/pkill', ['-f', 'worktape/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron']);
  } catch {}

  const target = '/Applications/Worktape.app';
  fs.rmSync(target, { recursive: true, force: true });
  execFileSync('/usr/bin/ditto', [built, target]);
  console.log('Installed', target);

  const shortcut = path.join(os.homedir(), 'Desktop', 'Worktape');
  // unlink (not rm): the shortcut is a symlink to a bundle directory.
  try {
    fs.unlinkSync(shortcut);
  } catch {}
  fs.symlinkSync(target, shortcut);
  console.log('Desktop shortcut', shortcut);

  execFileSync('/usr/bin/open', [target]);
  console.log('Started Worktape');
}
