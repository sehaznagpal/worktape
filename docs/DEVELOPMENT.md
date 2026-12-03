# Development

| Command | What it does |
|---|---|
| `npm start` | Runs Worktape from the source |
| `npm run build` | Builds `Worktape.app` into `dist/` |
| `npm run app` | Builds the app and installs it (read the warning below) |
| `npm run icon` | Redraws the app icon |
| `node scripts/make-sounds.mjs` | Remakes the timer sounds |
| `npm run format` | Formats the code |

**Warning:** `npm run app` quits Worktape, replaces `/Applications/Worktape.app`, replaces anything named `Worktape` on your Desktop with a shortcut, and starts the new app. The app isn't signed by Apple.

## Fonts

Nunito Sans is included. Telma, used for tape names, isn't, because its licence doesn't allow sharing the file. Download it from [Fontshare](https://www.fontshare.com/fonts/telma) and save `Telma-Light.woff2` in `assets/fonts/`. Without it, the app uses a handwriting font that comes with macOS. Don't share a built app that contains Telma without checking its licence.

## Where things are

- `src/main/`: opening and closing things, saving, the timer and the windows
- `src/renderer/`: what you see: the case, shelf and editor
- `src/renderer/styles/tokens.css`: sizes and timings
- `src/presets.js`: tape colours

Tapes are saved in `~/Library/Application Support/Worktape/worktape.json`. To test without touching your own tapes, set `WORKTAPE_DATA_DIR` to another folder.

## Permissions

macOS may ask to let Worktape control Safari, Chrome, Brave or Finder. It uses this to add the current tab and to eject. It may also ask to send notifications for the timer.
