# Worktape: Product Spec

> *Press play on your workday.*
> A tiny cassette-themed launcher for macOS. Each cassette ("tape") is a workspace that opens a set of apps, links and folders in one click.
> Living document: append and edit freely. Log changes in the Changelog at the bottom.

---

## 1. Overview

**What it is:** A small, always-on-top **cassette case** that sits in the bottom-right corner of the Mac screen, just above the Dock. Click it and a **shelf** of tapes slides up. Click a tape and it "plays": every app, link and folder on that tape opens.

**Why:** macOS can already do this with Login Items or Shortcuts. This project explores what a *delightful, personal* version of a boring utility feels like. The interaction design is the product.

**Where it lives:** A public GitHub repo, and the Experiment Zone of my portfolio.

**Platform:** macOS only (built and tested on a MacBook Air M2, 13.6"). **Fully offline.**

### Goals
- Launch a whole set of apps, links and folders in one click
- Feel tactile, cute and physical, like handling real cassettes
- Let users create as many tapes as they want, and personalise each one
- Stay small and out of the way until it's needed

### Non-goals (v1)
- No Safari extension; links open in the browser from this app instead
- No accounts, no cloud sync, no internet needed
- No tape flipping or Side A/B
- No Windows or Linux support

---

## 2. Brand

- **Colours:** bright orange and black. Orange is reserved for the brand (the case, primary buttons, panel borders) and is **not** one of the tape colour presets.
  - Orange: `#FF4F1E` (from Figma)
  - Black: `#0E0E0E`
  - White: `#FEFEFE` (Figma's "white"; pure `#FFFFFF` only appears as the Chalk preset)
  - Shell grey: `#292929` (tape shells, button fills, dividers)
  - Glass: `rgba(120,120,120,0.6)` (the case's frosted front)
- **Fonts:** two fonts, bundled locally (the app is offline, so no Google Fonts links):
  - **Sans: Nunito Sans** (variable; Google Fonts, OFL). Used everywhere in the UI, and for the WORKTAPE wordmark (ExtraBold, tight tracking −6%).
  - **Cursive: Telma Light** (Fontshare, ITF Free Font License). Used **only** for the handwritten tape names on labels. Nowhere else.
  - Nunito Sans lives in `assets/fonts/` with its licence. Telma is added locally because its licence does not allow sharing the file.
- **Vocabulary:** call them **"tapes"** everywhere in the UI ("New tape", "Edit tape"), not "cassettes".
- **Tagline:** "Press play on your workday."

---

## 3. Tech stack

| Part | Choice |
|---|---|
| App shell | **Electron** |
| UI | HTML + CSS + vanilla JS. Add a framework only if it becomes necessary. |
| Storage | One local JSON file, `worktape.json`, in `app.getPath('userData')` |
| Launching | Electron `shell` APIs and macOS `open` |
| Icons | Simple stroke icons as inline SVG (or a locally installed icon package like `lucide`). Never loaded from a CDN. |

### Electron window setup
- `frame: false`, `transparent: true`, `hasShadow: false`, `resizable: false`
- `alwaysOnTop: true` at the `'floating'` level
- `setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })`
- `app.dock.hide()`: no Dock icon; the case is the app
- `skipTaskbar: true`
- **Two windows:**
  - **Case window:** the only window that floats on top (`'floating'` level, on all Spaces). It resizes between the case and case + shelf.
  - **Editor window:** a normal window, *not* always-on-top, so clicking another app puts it behind like any other window. It spans the work area, transparent, with the editor panel centred; clicks on the see-through part pass through to whatever is underneath. It stays alive (hidden) while a draft exists.
- Launch at login: `app.setLoginItemSettings({ openAtLogin: true })`, toggleable in settings
- All sizes live as **CSS variables in one tokens file**, so they can be tuned in minutes

---

## 4. The three levels

All sizes are in **points (pt)** for a 1470 × 956pt screen (the M2 Air's default). They're estimated from the Figma mockups. Treat them as starting values to tune.

### Level 1: The case (the button)
- A **cassette case** design: dark frame, an **orange WORKTAPE band** across the top, and a small white sticker in the bottom-right with a barcode and a short line of text
- **Now playing:** while a tape is playing, the case shows it **clearly** (no blur, light glass) with its reels turning. When nothing is playing, the last-played tape shows **blurred** behind the frosted front, as below.
- **Behind the frosted front, the last-played tape is visible, blurred.** Render the real shelf-tape component and blur it with CSS (`filter: blur()` plus a frosted overlay), so its colour and name change automatically.
- **No tapes yet:** a blurred grey blank tape shows behind the front
- **Size: 132 × 80pt** (Figma)
- **Position:** bottom-right, **20pt from the right edge**, sitting just above the Dock. Never in the exact corner (the bottom-right hot corner triggers Quick Note by default).
- **Hover:** after a **200ms delay** (so passing the mouse through doesn't trigger it), the case scales up to about **1.25×** so the sticker is readable
- **Draggable**, snapping to the nearest screen edge when released
- **Interactions:**
  - Click → open the shelf, or, while an editor draft exists, bring the editor back exactly as it was (also when it's just behind other apps)
  - Double-click → replay the last tape
  - Hover while a tape is playing → a small **⏏ eject** button appears on the case (bottom-left); click it to eject
  - Right-click → menu with Settings, **Eject tape** (only enabled while a tape is playing), Hide, Quit
- **Draft dot:** while the editor holds a draft (open or minimised), a small orange dot with a dark ring sits on the case's top-right corner
- **Sticker text:** a short line (not the developer's social handle; credit goes in About and the README)

### Level 2: The shelf
- A **vertical panel** that slides up from the case, right-aligned with it, with an **18pt gap** above the case
- **Style:** black background, **2pt orange border**, corner radius **20pt**, drop shadow `0 0 2px rgba(0,0,0,.5)`
- **Width: 236pt** (Figma 235.5). Height **hugs its content** up to a max of **640pt** (Figma frame height), then the list scrolls.
- **Top right:** a close (×) button: 32 × 30pt, `#292929` fill, 1pt white border, 4pt radius, 12pt from the top. Esc or clicking outside also closes it.
- **The list:** the tapes stacked vertically in shelf order, each **191 × 100pt**, starting 54pt from the top, 22pt side padding, one tape every **116pt** with a 1pt `#292929` divider between tapes
- **Bottom toolbar:** four round icon buttons (**36pt**, `#292929` fill, 1pt white border, 50pt apart, centred), simple stroke icons, consistent style, each with a **tooltip on hover**:
  1. **Add** (plus) → opens the editor with a new blank tape
  2. **Reorder** (up-and-down arrows, *not* a circular arrow, which reads as "refresh") → reorder mode
  3. **Edit** (pencil) → edit mode
  4. **Timer** (stroke clock, tooltip "Set a timer") → timer mode

**Shelf modes**
| Mode | Clicking a tape | What it looks like |
|---|---|---|
| Normal | **Plays** the tape | As designed |
| Edit | **Opens the editor** for that tape | Tapes show a subtle pencil overlay or outline on hover; the Edit button looks active; a "Done" button replaces the toolbar |
| Reorder | Drag tapes up and down | Each tape shows a drag handle; "Done" saves the new order |
| Timer | **Opens the editor on the Timer tab** for that tape | Tapes show a dashed outline, lift and a clock overlay (with their length, or "Set timer") on hover; the toolbar shows "Click a tape to set its timer", the clock button lit, and "Done" |

- Right-clicking a tape (in any mode) → Edit, Duplicate, Delete
- A tape with a length shows a small **length badge** ("C25", "C90", or "C" + minutes for a custom length) at the top-right corner of its label; tapes without a length show none
- The **now-playing tape** carries a small orange **"Playing"** badge (top-left, with little equaliser bars) and its own **⏏** button to eject it
- Hovering a tape in normal mode → it lifts slightly

### Level 3: The editor
- Opens from Add, from Edit mode, from Timer mode (straight onto the Timer tab), or from a tape's right-click menu
- **Size: about 720 × 600pt**, centred on screen. It never covers the full screen.
- **Style:** black background, orange border, like the shelf
- **Header:** the title ("New tape" or "Edit tape") on the left; the minimise (–) and close (×) buttons grouped in the top-right corner, minimise left of close, 8pt apart, same size and style, vertically centred with the title
- **Normal window level:** the editor is not always-on-top. Other apps can cover it; clicking the case brings it back.
- **Minimise** (button or ⌘M): the panel shrinks and flies into the case button, then the window hides. The in-progress tape (name, colour, tracklist, options, current tab) stays in memory as a **draft**, and the case shows the draft dot. Clicking the case grows the editor back out of the case exactly as it was. **Saving or cancelling (or deleting) clears the draft.**

**Layout (v1):** the big tape is the hero at the top, with an editing panel underneath it.

1. **Big live preview tape** (top, about 480pt wide), updating as you edit
   - **The tape itself is clickable.** Hovering a region shows a dashed outline and a tiny label:
     - The **name** → "Rename" (click to edit the name inline, right on the label)
     - The **colour band** → "Change colour" (click to jump to the Colour tab)
     - The **icon slots** → "Edit tracklist" (click to jump to the Tracklist tab)
     - The **reel window** → "Set timer" (click to jump to the Timer tab)
   - A tape with a length shows its **length badge** ("C45") in the bottom strip, just left of the tape number
   - Hover only *highlights*; editing starts on click, never on hover
2. **Editing panel** (below the tape), with tabs **Tracklist, Name, Colour, Timer, Options**, kept in sync with clicks on the tape:
   - **Tracklist** (open by default)
     - One row per item: icon, name, a type tag (App, Link, File or Folder), a drag handle, and remove (×)
     - **The row order is the order things open in**
     - **One smart Add bar** ("Add an app, link or folder…") that works out what was typed:
       - Starts with `http://`, `https://` or `www.`, or looks like a domain (no spaces, a dot followed by a TLD: `figma.com`, `notion.so`, `mail.google.com`) → **link**; `https://` is added if missing. Anything starting with `http(s)://` or `www.` is always a link, even on `.app` domains (e.g. `x.vercel.app`). A bare input ending in `.app` (`Notes.app`, `linear.app`) is never a link, and common file extensions (`.txt`, `.pdf`…) aren't treated as TLDs.
       - Starts with `/` or `~` → **path**; main checks it exists and whether it's an app, folder or file
       - Anything else → **search installed apps** (a trailing `.app` is ignored)
       - The dropdown shows the best match first ("Add link: figma.com", "Add folder: Documents"), then matching apps (for a link, apps matching the site name, e.g. Figma), and always ends with **"Choose a folder…"** (opens the Finder picker)
       - **Enter** adds the top real match (never the Finder picker by itself); **↑/↓** move through results; Esc clears
     - Next to the Add bar: a small **folder icon button** (Finder picker for files or folders) and a **"Current tab"** button that adds the URL and title of the frontmost tab of Safari, Google Chrome or Brave Browser, whichever was used most recently
     - **Drag and drop:** the whole editor panel is a drop target with an orange highlight and a "Drop to add to this tape" overlay. Accepts `.app` bundles, folders and files from Finder (path via `webUtils.getPathForFile`) and URLs dragged from a browser's address bar or a link (`text/uri-list`, then `text/plain`). Every `dragover`/`drop` calls `preventDefault`, so a drop never navigates the window.
     - Empty state: "This tape is blank. Add an app, link, file or folder." with the hint "Drag apps from Finder, or a link from your browser's address bar." (Dragging from the Dock isn't possible: the Dock doesn't allow it.)
     - Missing items (an uninstalled app, a deleted folder) show greyed out with a warning
   - **Name**
     - Text field, placeholder "Untitled tape", with a character counter (about 14 characters fit on the shelf; longer names truncate there with "…")
   - **Colour**
     - A **4 × 3 grid** (4 columns, 3 rows) filling the tab's full width (CSS grid, 4 equal columns, 16pt column gaps, 8pt row gaps, the same 20pt side padding as Tracklist), in the Figma order (§6) read row by row. All three rows fit without scrolling.
     - Each swatch is a **tape strip**: the colour band of a tape, drawn by the same `colourBand` component as the big tape's band (so they always match): the colour or gradient with the tape grain, and the black pill-shaped reel window centred on it with two notched white reels and the patterned centre window, outlined in that colour's accent. Proportions follow the Figma strip (760 × 147, about 5:1); at the grid's width a strip is about 157 × 30pt and its reel window about 24pt tall, so the reels and centre window read clearly.
     - The preset's name sits under each strip (sans, 11pt, grey)
     - **Hover:** the strip lifts 2pt and its name turns white. **Selected:** a 2pt brand-orange outline with a 3pt gap around the strip, and the name in white. No checkmark, no separate heading or selected-name label.
     - Choosing a strip recolours the big tape at once
   - **Timer** (see §7a)
     - One line at the top: "Give this tape a running time. When it ends, take a break on Side B."
     - **Tape length** as selectable chips: None (default), C25, C45, C60, C90, Custom (a minutes field, 1–600, starting from the current length)
     - **Side B (break)** as chips: None, 5 min, 10 min, 15 min (greyed out until a length is picked)
     - The big tape's length badge updates as you choose
   - **Options**
     - **Play at login:** this tape plays automatically when the Mac starts. Only one tape can have it; turning it on for one turns it off for the others.
     - **Open links in:** default browser, or Safari
     - **Shortcut:** read-only, for example "⌥1", following the tape's position on the shelf
3. **Footer**
   - Left: **Delete tape** (edit mode only; red; asks for confirmation) and **Duplicate**
   - Right: **Play now**, **Cancel**, **Save tape**. Only **Save tape** is orange; Duplicate, Play now and Cancel share the neutral grey outline. Reopening the editor clears any leftover focus ring.
- Closing with unsaved changes asks "Discard changes?"

---

## 5. Tape design

There are **two sizes** of the tape component, and both are built as vectors so parts can animate and they stay sharp.

**Detailed tape** (editor preview, portfolio hero shot)
- Figma size: **843 × 440pt** (scaled down to ~480pt wide in the editor). Shell `#292929`, 12pt radius, noise grain `rgba(95,95,95,.25)`
- **Shell:** dark, grainy, with 5 screws (four corners and one centre-bottom) and the trapezoid area at the bottom with 4 holes
- **Label, top:** white (`#FEFEFE`) with chamfered top corners, and a 2pt ruled line (608pt wide); the **tape name in Telma Light 48pt**, sitting on the line
- **Label, middle (the colour band):** drawn by the shared `colourBand` component (also used for the Colour tab's swatches): the tape's colour preset, behind a black reel window with two notched white reels and a patterned centre window. The centre window's outline matches the colour preset.
- **Label, bottom strip:** up to **4 icon slots** on the left (40pt squares, 8pt gap), and the tape number ("01") in Nunito Sans SemiBold 48pt on the right
- **Centre window:** black, filled with a concentric-circle pattern, 2pt outline in the preset's accent colour
  - App → its real macOS icon
  - Folder → the macOS folder icon
  - File → its Finder icon or Quick Look thumbnail
  - Link → the site's favicon if cached when the link was added, otherwise a link glyph
  - More than 4 items → the 4th slot shows "+N"
  - Fewer than 4 → unused slots are hidden

**Shelf tape** (about 190 × 100pt)
- Shell, screws and the bottom trapezoid with holes
- The colour preset fills the label, with a **white band** (22pt tall) across the upper part carrying the **number in Nunito Sans Medium** and the **name in Telma Light**, both 23.3pt, for example "01 *Design mode*"
- **A small reel window below the band** (two reels and the centre window), which is what makes it read as a cassette at a glance
- No icon slots

**Blank tape:** a reserved **grey** used only for empty tapes and the empty state. It's never one of the selectable presets.

---

## 6. Colour presets

12 presets: 6 gradients and 6 solids, read from the Figma "colour options" frame (node 12:461) and listed in the frame's order, which is also the order of the Colour tab's 4 × 3 grid, read row by row (the Row column below is the Figma frame's row). **Accent** is the outline colour of the centre reel window.

| Row | ID | Name | Type | Colours (Figma) | Accent |
|---|---|---|---|---|---|
| 1 | `sunset` | Sunset | gradient | `#FFDD57` → `#FF7091` | `#FFDD57` |
| 1 | `mustard` | Mustard | solid | `#FFEDA5` | same |
| 1 | `lagoon` | Lagoon | gradient | `#00EEFF` → `#6738AA` | `#00EEFF` |
| 1 | `violet` | Violet | solid | `#9B32B3` | same |
| 1 | `ember` | Ember | gradient | `#FF4F1E` → `#FF003C` | `#FF4F1E` |
| 1 | `moss` | Moss | solid | `#316336` | same |
| 2 | `lime` | Lime | gradient | `#BFFF00` → `#068290` | `#BFFF00` |
| 2 | `silver` | Silver | solid | `#FFFFFF` | same |
| 2 | `sage` | Sage | gradient | `#82C873` → `#FF7A56` | `#70B161` |
| 2 | `denim` | Denim | solid | `#004988` | same |
| 2 | `bloom` | Bloom | gradient | `#FF7091` → `#B970CA` | `#FF7091` |
| 2 | `coral` | Coral | solid | `#FF575A` | same |
| none | `blank` | Blank | reserved | `#8A8A8A` (empty tapes only; not in Figma) | same |

- **Renamed to match Figma:** `butter` → `mustard`, `chalk` → `silver`, `cherry` → `coral`. Tapes saved with the old IDs are migrated when worktape.json loads (and `getPreset` accepts the old IDs too).
- **Silver** (`#FFFFFF`) stays clearly lighter than the reserved **Blank** grey (`#8A8A8A`), so a silver tape never reads as a blank one.
- Ember starts on the brand orange; that's allowed because it's a gradient, not the flat brand orange.

- Gradients are left to right and use `linear-gradient(in oklch, …)` so they stay vivid in the middle
- A subtle grain texture sits over the colour (an SVG noise filter or a small tiling texture)
- Presets live in one file, `src/presets.js`, so they're easy to add to

---

## 7. Playing a tape (launch behaviour)

1. The tape gives a short "press" animation on the shelf (a dip, and the reels spin)
2. The items open **in tracklist order, staggered about 250ms apart:**
   - **App:** `shell.openPath('/Applications/Figma.app')`. If it's already running, it comes to the front.
   - **Link:** `shell.openExternal(url)` (default browser), or `open -a Safari <url>` if the tape's option says Safari
   - **Folder:** `shell.openPath(folderPath)` (opens in Finder)
   - **File:** `shell.openPath(filePath)` (opens in its default app)
3. The shelf closes, and the case now shows this tape **clearly** as the now-playing tape
4. Update `lastPlayedAt` and `playCount`
5. **Now playing:** save `nowPlaying` (tape ID and start time) to worktape.json, so it survives a restart. It stays until the tape is ejected or another tape is played (which replaces it). The editor's "Play now" is a preview and doesn't set it.

### Eject
- **Where:** the ⏏ on the case (on hover, while playing), "Eject tape" in the case's right-click menu, and the ⏏ on the now-playing tape's badge in the shelf.
- **Confirmation first:** a small panel above the case (where the shelf sits), titled "Eject “Tape name”?". It shows "Checking what's open…" while it looks, then lists **every item of the now-playing tape that is open right now**, each with a checkbox, **all ticked**; the user unticks what to keep. Each row says what will happen ("Quit app", "Close 2 tabs in Safari", "Close 1 Finder window"). Items that aren't open aren't listed. If nothing is open: "Nothing to eject", and Eject just clears the now-playing state.
  - **Apps:** listed if running (matched by bundle ID). Finder and Worktape itself are never listed.
  - **Links:** listed if a tab with that URL is open in Safari, Google Chrome or Brave Browser (only browsers already running are asked). URLs match ignoring `http`/`https`, `www.`, host case and trailing slashes.
  - **Folders:** listed if a Finder window is showing that folder (paths match ignoring trailing slashes and case).
  - **Files** aren't listed (the app that opened them may hold other documents).
  - If macOS hasn't allowed Worktape to control a browser or Finder, a note says to allow it in System Settings → Privacy & Security → Automation.
- **Closing the ticked items**, each independently (`Promise.allSettled`), so one failure or a slow app never holds up the rest:
  - **Apps:** quit gracefully with AppleScript `tell application id "<bundle id>" to quit` (never force-quit). Worktape waits for the app's answer, so a cancelled "Save changes?" is reported.
  - **Links:** close only the matching tabs (one pass per browser, highest tab index first). The browser itself is never quit.
  - **Folders:** close only the matching Finder windows.
  - Links and folders are re-checked afterwards: an item counts as closed only if none of its tabs or windows is still open.
- **Progress:** after Eject, the panel shows each item's status (spinner, then ✓ or ✕; unticked items say "Kept open"). If everything closed, the panel closes by itself; otherwise it lists what couldn't be closed and why (e.g. "Quit was cancelled (unsaved work?)") with a **Done** button.
- **After:** `nowPlaying` is cleared as soon as Eject starts; the case goes back to the blurred last-played tape, with a short eject animation and sound.

**Failures:** if an item no longer exists, skip it, keep opening the rest, and flag the tape ("1 item missing").
**Empty tape:** can't be played. Clicking it opens the editor instead.
**Keyboard shortcuts:** ⌥1 to ⌥9 play the tapes in those shelf positions, even when the shelf is closed (global shortcuts).

---

## 7a. Timer

Set it from the editor's **Timer** tab, the shelf's **clock** button (timer mode), or by clicking the **reel window** on the big tape. Each tape can have a **running time**, like real cassettes: C25, C45, C60, C90 (minutes) or a custom length, plus an optional **Side B break** of 5, 10 or 15 minutes.

**While playing**
- Playing a tape with a length starts a **Side A countdown** (playing a tape without one stops any running timer).
- **Case:** the sticker shows the remaining time ("18:42", "1:29:59" past an hour) with a small "SIDE A" / "SIDE B · BREAK" / "PAUSED" label; the time blinks while paused. The reels turn, and tape **packs** move between them: the left pack shrinks and the right one grows as Side A runs (and back again during the break). The hubs shrink to sit inside the packs.
- **Menu bar:** an Electron `Tray` (a small cassette template icon) titled "▶ 18:42", "❚❚ 18:42" when paused, "▶ Break 4:59" on Side B, "☕ Break over" at the end. Its menu: the tape name and side, then **Pause/Resume**, **Skip to break** (Side A, only if the tape has a break) and **Stop**. It's only there while a timer runs.
- **Case controls:** hovering the case shows small **pause/resume** and **stop** buttons next to the ⏏; the right-click menu gets **Pause/Resume timer**, **Skip to break** and **Stop timer**.
- **Stop** clears the timer but keeps the tape "now playing"; **Eject** stops the timer too.

**When time is up**
- **Side A ends:** a tape **clunk** then a soft **bell** (bundled WAVs in `assets/sounds/`, made by `scripts/make-sounds.mjs`; played only when Sounds is on), and a macOS notification: **"Side A done — time for a break"**. Notifications are silent, since Worktape plays its own sounds.
  - With a break: the tape **flips** in the case (a quick 3D turn) and the **break countdown** starts (Side B).
  - Without a break: the timer ends.
- **Break ends:** the bell, and a notification **"Break's over"** with a **"Play Side A again"** button and a **Stop** close button. The same two choices are in the menu bar menu and the case's right-click menu, so it works even if notifications are off. "Play Side A again" replays the tape (items come to the front) and restarts Side A. The packaged app sets `NSUserNotificationAlertStyle` to `alert` so the buttons show.

**State:** the running timer is saved in worktape.json (`timer`), so it survives a restart: remaining = `durationMs − ((pausedAt or now) − startedAt − pausedMs)`. If the app was closed when a side ran out, it finishes that side as soon as it starts again.

---

## 8. Data model

Stored as `worktape.json` in the app's userData folder.

```json
{
  "version": 1,
  "tapes": [
    {
      "id": "t_01",
      "name": "Design mode",
      "preset": "bloom",
      "items": [
        { "id": "i_01", "type": "app", "name": "Figma", "path": "/Applications/Figma.app" },
        { "id": "i_02", "type": "app", "name": "Claude", "path": "/Applications/Claude.app" },
        { "id": "i_03", "type": "link", "name": "Notion", "url": "https://notion.so" },
        { "id": "i_04", "type": "folder", "name": "Portfolio", "path": "/Users/me/Projects/portfolio" }
      ],
      "openLinksIn": "default",
      "lengthMin": 45,
      "breakMin": 10,
      "createdAt": "2026-10-14T10:00:00Z",
      "lastPlayedAt": null,
      "playCount": 0
    }
  ],
  "playAtLoginTapeId": null,
  "lastPlayedTapeId": null,
  "nowPlaying": null,
  "timer": null,
  "settings": {
    "position": { "edge": "bottom-right", "offsetX": 20, "offsetY": 20 },
    "launchAtLogin": true,
    "staggerMs": 250,
    "sounds": true
  }
}
```

- The order of `tapes` **is** the shelf order, and a tape's number ("01", "02"…) is its position. Reordering renumbers the tapes and their shortcuts.
- `openLinksIn` is `"default"` or `"safari"`
- `lengthMin` is the tape's running time in minutes (`null` = no timer); `breakMin` is the Side B break (0, 5, 10 or 15)
- `timer` is `null` or `{ "tapeId", "side": "A" | "B" | "over", "startedAt", "durationMs", "pausedAt", "pausedMs" }` (times in ms since the epoch)
- `nowPlaying` is `null` or `{ "tapeId", "startedAt" }`: the playing tape, until it's ejected or another tape is played
- Item `type` is `"app"`, `"link"`, `"folder"` or `"file"` (files and folders use `path`, links use `url` plus an optional cached `favicon` data URL)

---

## 9. Implementation notes

- **Drag and drop from Finder:** get the file path with `webUtils.getPathForFile(file)` (`File.path` was removed in recent Electron versions). A path ending in `.app` is an app; a directory is a folder; anything else is a file.
- **App and folder icons:** `app.getFileIcon(path, { size: 'large' })`, converted to a data URL and cached
- **Link icons:** try to fetch the favicon once when the link is added (if online) and cache it; otherwise use a link glyph
- **Automation permission:** Current tab and Eject talk to Safari, Chrome, Brave and Finder with AppleScript; macOS asks once per app. Asking an app to quit doesn't need permission.
- **Current tab:** AppleScript via `osascript` from the main process. The most recently used browser comes from `lsappinfo visibleProcessList` (front-to-back order), falling back to any running one; browsers that aren't running are never launched. macOS asks once per browser for Automation permission (the packaged app's Info.plist carries `NSAppleEventsUsageDescription`). If it's denied (error -1743), a dialog explains: System Settings → Privacy & Security → Automation → Worktape → turn the browser on, with a button that opens that pane. No browser window → "No browser tab found".
- **App search:** scan `/Applications`, `/System/Applications` and `~/Applications` for `.app` bundles when the editor opens, then filter as the user types
- **Animations:** CSS transforms and opacity only. Spring-like easing for the shelf and editor opening. Respect macOS "Reduce motion".
- **First launch:** create one sample tape (for example "Starter tape", preset `bloom`, with Safari and Notes) so the shelf isn't empty
- **Light and dark mode:** the case, tapes and panels are physical-looking objects with fixed colours, so they look the same in both
- **Assets:** pulled directly from the Figma file (see §10). If something can't be fetched, build it as an **inline SVG / HTML+CSS placeholder** that follows the descriptions in §4 and §5, and list it in the phase summary.

---

## 10. Assets from Figma

**The designer does not export assets by hand.** Links to the relevant Figma frames are provided with the build prompt. The builder fetches everything from Figma itself (through the Figma MCP server), in whatever format suits each asset, and saves it into `assets/`:

- **Read the design context** of each frame (sizes, spacing, colours, fonts, layer structure) and use those exact values to replace the placeholder hex colours in §6 and the estimated sizes in §4
- **Download** vector elements as SVG and raster elements (like the cover) as PNG at 2×
- **Take screenshots** of frames as a visual reference for building the live components
- If a font file can't be downloaded from Figma, note which fonts are used and fall back to system fonts until they're added

Target files:

| File | What |
|---|---|
| `assets/cover.png` | README / portfolio banner |
| `assets/fonts/` | Nunito Sans (variable, roman + italic) and its licence. Telma Light is added locally, not committed |

Wherever possible, the code should rebuild the tapes as live SVG/HTML so the name, colour and icons can change, using these exports as the visual reference.

---

## 11. Build phases

0. **Assets:** fetch everything from the Figma links (§10) into `assets/`, and update the colour and size tokens with the real Figma values.
1. **Shell:** Electron window with the case in the bottom-right; click toggles the shelf. Hardcoded sample tapes.
2. **Play:** clicking a tape opens its items, read from `worktape.json`.
3. **Editor:** create and edit tapes (tracklist, name, colour, options), saved to JSON. Delete and duplicate.
4. **Adding items:** app search, links, folder picker, drag and drop from Finder, real icons.
5. **Shelf modes:** edit mode, reorder mode, right-click menus.
6. **Polish:** animations, hover states, blurred last-played tape in the case, sounds.
7. **Extras:** draggable case with edge snapping, global shortcuts, play at login, settings.
8. **Ship:** README with the cover and a demo GIF, a packaged `.dmg`, a GitHub release.

---

## 12. Open questions

- **Eject (v2):** should ejecting a tape quit the apps it opened? (macOS still asks to save unsaved work.)
- **Links:** should all of a tape's links open as tabs in one browser window?
- **Sound design:** a click on play, a soft whir while opening?
- **Editor:** after using v1, is the click-the-tape editing intuitive, or do the tabs carry it?

---

## Changelog

- **2026-10-16 (colour grid 4 × 3):** The Colour tab grid is now 4 columns × 3 rows instead of 6 × 2, so each tape strip is about 50% larger (157 × 30pt, reel window 24pt) and easier to read. Same Figma order, read row by row: Sunset, Mustard, Lagoon, Violet / Ember, Moss, Lime, Silver / Sage, Denim, Bloom, Coral. The strips' grain was adjusted for the larger size.

- **2026-10-16 (colour tab redesign):** The Colour tab is now a full-width 2 × 6 grid of tape strips matching the Figma "colour options" frame. Each swatch is the tape's colour band (colour with grain, the black reel window with reels and the patterned centre window outlined in the accent), drawn by one `colourBand` component that the big tape now uses too. Names sit under the strips; hover lifts the strip, the selected one gets an orange outline (no checkmark, no heading). Presets are in the Figma order and renamed to match it: Butter → Mustard, Chalk → Silver, Cherry → Coral (old IDs are migrated).

- **2026-10-15 (timer easier to find):** Timer settings moved from Options to a new **Timer** tab (Tracklist, Name, Colour, Timer, Options) with a one-line explanation and chips for lengths and breaks. The shelf toolbar gained a fourth button (clock, "Set a timer") with a timer mode that opens the editor straight on the Timer tab. Tapes with a length show a "C25"-style badge on the shelf tape and on the big tape; the big tape's reel window is now a "Set timer" click region. Cancel (and Duplicate) now use the neutral grey outline; only Save is orange.

- **2026-10-15 (timer):** Added the tape timer (§7a). Tapes get a length (None, C25, C45, C60, C90, Custom) and a Side B break (None, 5, 10, 15 min) in the editor's Options. Playing starts a countdown shown on the case sticker (with moving tape packs on the reels) and in the menu bar (Pause, Resume, Skip to break, Stop), with the same controls on the case. Side A ends with a bundled clunk + bell and a notification, then the tape flips into the break; the break ends with a notification offering "Play Side A again" or "Stop". Timer state is saved in worktape.json and survives a restart.

- **2026-10-15 (eject rework):** Eject no longer skips apps that were already running (it only quit one app from a five-item tape). It now lists every item of the now-playing tape that's open (running apps, matching tabs in Safari/Chrome/Brave, Finder windows showing the folder), all ticked, and closes the ticked ones independently: apps quit gracefully, links close only their tabs, folders only their Finder windows. The panel shows each item's result and what couldn't be closed. Removed the launched-app tracking from play.

- **2026-10-15 (now playing + eject):** Fixed the editor header (minimise overlapped the title): the two buttons are grouped top-right. Added a now-playing state, saved in worktape.json: the case shows the playing tape clearly, the shelf marks it with a "Playing" badge. Added Eject from the case (hover ⏏), the case's right-click menu and the shelf badge: a confirmation lists the apps the tape launched (checkboxes, all ticked), and only those quit, gracefully via AppleScript. Apps that were already open, the browser and Finder are never quit.

- **2026-10-15 (real-input testing):** Tested on the installed app with real mouse and keyboard: Finder drags, the editor going behind other apps and returning from the case, and Current tab all work. Fixed: full `https://` URLs on `.app` domains (like a Vercel site dragged from Safari's address bar) were rejected by the `.app` rule; the rule now only applies to bare names. Current tab now waits for the Automation prompt instead of giving up.

- **2026-10-15 (editor update):** The editor is now its own normal window (not always-on-top; only the case floats). Added a minimise button: the editor flies into the case, keeps its draft, and the case shows an orange dot; clicking the case restores it exactly. Replaced the separate app search and link form with one smart Add bar (links, paths or app search, best match first, always ending with "Choose a folder…"), plus a folder button and a "Current tab" button that reads Safari, Chrome or Brave via AppleScript. The whole editor is a drop target for apps, files, folders and browser URLs, and the empty tracklist explains how to drag in.

- **2026-10-15 (app build):** `npm run app` packages **Worktape.app** (unsigned, `LSUIElement` so no Dock icon) with @electron/packager, installs it to /Applications, adds a Desktop shortcut and starts it. `npm run icon` renders the app icon (the case on a dark rounded square) from `build/icon.html`. This covers the local part of phase 8; the signed `.dmg` and GitHub release are still to do.

- **2026-10-14 (phase 6):** Polish. Tapes cascade onto the shelf as it opens; hovering a tape turns its reels; playing presses the tape, spins the reels and slides it into the case; editor tabs fade, new rows slide in, colour changes bounce the tape; dialogs and dropdowns ease in. Sounds are synthesised offline with Web Audio: a light click on shelf open/close, a play-key "chunk" plus a motor whir while items open, a double click on save. Sounds can be turned off under right-click → Settings → Sounds. All motion respects Reduce motion; timings are tokens.

- **2026-10-14 (v1 fix):** Added a fourth item type, **File** (opens in its default app), so documents can be dragged in or picked. The Folder button became "Browse…" and accepts files and folders. Fixed a bug where clicking inside the tracklist panel rebuilt it, which stopped app search and links from working with a real mouse.

- **2026-10-14 (phase 0):** Pulled assets from Figma. Real values: orange `#FF4F1E`, white `#FEFEFE`, shell `#292929`, fonts Nunito Sans + Telma Light. Case 132 × 80, shelf 236 wide / 640 max, shelf tapes 191 × 100 at a 116pt pitch, toolbar buttons 36pt. Preset hexes replaced; Mustard → Butter, Rose → Chalk to match Figma.

- **2026-10-14 (assets):** Assets are now fetched directly from the Figma file by the builder instead of being exported by hand. Added phase 0.
- **2026-10-14 (v1 spec):** Consolidated for the first build. The case button is now the WORKTAPE cover design with the last-played tape blurred behind. The shelf is a vertical panel above the case with Add, Reorder and Edit buttons, and edit and reorder modes. The shelf tape gets a small reel window. The editor puts the big tape on top (click regions to edit) with Tracklist, Name, Colour and Options tabs below. Added 12 named colour presets plus a reserved grey for blank tapes, brand rules, the asset list, and global shortcuts.
- **2026-10-14:** Named it Worktape. Two tape sizes. Colour presets for colour-coding. Icon slots on the detailed tape.
- **2026-10-13:** First version. Cassette launcher concept, three levels, Electron.
