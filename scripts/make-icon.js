// Renders build/icon.html to build/icon.png (1024px) and build/icon.icns.
// Run with: npm run icon

const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');
const { app, BrowserWindow } = require('electron');

const root = path.join(__dirname, '..');
const out = path.join(root, 'build');

app.dock?.hide();
app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 1024,
    height: 1024,
    show: false,
    transparent: true,
    frame: false,
    webPreferences: { offscreen: true },
  });
  win.webContents.setZoomFactor(1);
  await win.loadFile(path.join(out, 'icon.html'));
  for (let i = 0; i < 50; i++) {
    if (await win.webContents.executeJavaScript('window.iconReady === true')) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  await new Promise((r) => setTimeout(r, 300));
  const img = (await win.webContents.capturePage()).resize({ width: 1024, height: 1024 });
  fs.writeFileSync(path.join(out, 'icon.png'), img.toPNG());

  // Build the .icns with the macOS tools (sips + iconutil).
  const set = path.join(out, 'icon.iconset');
  fs.rmSync(set, { recursive: true, force: true });
  fs.mkdirSync(set);
  for (const size of [16, 32, 128, 256, 512]) {
    for (const scale of [1, 2]) {
      const px = size * scale;
      const name = `icon_${size}x${size}${scale === 2 ? '@2x' : ''}.png`;
      execFileSync(
        '/usr/bin/sips',
        ['-z', String(px), String(px), path.join(out, 'icon.png'), '--out', path.join(set, name)],
        { stdio: 'ignore' },
      );
    }
  }
  execFileSync('/usr/bin/iconutil', ['-c', 'icns', set, '-o', path.join(out, 'icon.icns')]);
  fs.rmSync(set, { recursive: true, force: true });
  console.log('Wrote build/icon.png and build/icon.icns');
  app.quit();
});
