# Worktape

A cassette-themed launcher for macOS. Each tape is a workspace that opens your apps, links and folders in one click.

**Built by:** [Sehaz Nagpal](https://sehaznagpal.vercel.app)

![The Worktape cover: an orange Worktape band across a frosted cassette case](assets/cover.png)

## Why I built it

I kept opening the same apps and tabs for each kind of work. I wanted one click for it.

## What it does

- Play a tape to open its apps, links, files and folders in order.
- Make your own tapes: name them, pick a colour and fill the tracklist.
- Eject a tape to close what's open from it. You choose what stays.
- Give a tape a running time, with a break on Side B.

<img src="docs/shelf.png" width="250" alt="The shelf with three tapes, above the Worktape case">

![The tape editor, with a big cassette preview and twelve colours](docs/editor.png)

## Design decisions

- **The case is the app:** There's no Dock icon or main window. One small cassette case floats in the corner, and the tape inside shows what's playing.

## Built with

Electron, HTML, CSS and plain JavaScript. Designed in Figma and built with Claude Code from a written spec: see [SPEC.md](SPEC.md).

## Run it locally

You need a Mac and [Node.js](https://nodejs.org).

```bash
npm install
npm start
```

Fonts, building the app and other details are in [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).
