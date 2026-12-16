# Open Grammarly 2.0

A local-first, open-source grammar and spelling checker for Chrome (MV3).
Every check runs in a WebAssembly build of [Harper](https://writewithharper.com)
inside the extension — **zero bytes are ever sent to a cloud server**, and the
extension requests zero host permissions.

## Features

- **Real grammar + spellcheck** via Harper WASM (`LocalLinter`), running in the
  MV3 service worker.
- **Inline underlines** rendered in a Shadow-DOM overlay — red for spelling,
  blue for grammar/punctuation, amber for style — that page CSS can never
  break and that never leak styles into the page.
- **Non-destructive fixes** for `contenteditable` rich text (`<b>`, `<i>`,
  `<a>` markup survives every edit), `<textarea>`, and `<input>`.
- **Six English dialects**: American, British, **Nigerian** (British rules +
  a curated Nigerian English vocabulary: Lagos, Naira, Jollof, WAEC, NYSC,
  Danfo, Okada, Wahala, and ~200 more), Canadian, Australian, Indian.
- **Personal dictionary** persisted in `chrome.storage.local`.
- **Per-site pause** and a global **writing stats** strip (words, reading
  time, Flesch Reading Ease, clarity label).
- **Deterministic fallback engine** if WASM fails to initialize.
- **Privacy by construction**: `host_permissions: []`, no analytics, no
  telemetry — `0 bytes sent to cloud`.

## Architecture

```
src/
  service_worker.ts   MV3 worker — hosts the Harper WASM engine, answers
                      chrome.runtime messages (OG_CHECK / settings / pause)
  content.ts          Delegated focusin/input listeners, shadow-DOM overlay
                      host, underline measurement, popover wiring
  popup.ts            Toolbar popup logic (pause toggle, dialect, dictionary)
  popup.html          Popup markup + styles
  lib/
    checker.ts        LocalLinter wrapper, dialect map, Nigerian vocabulary
                      import, deterministic fallback engine
    editor.ts         Non-destructive editing: TreeWalker offset mapping,
                      Range edits, setRangeText, applyAllEdits
    overlay.ts        Shadow-DOM underline bars, status pill, popover card,
                      textarea mirror-measurement
    readability.ts    Flesch Reading Ease + clarity labels
    settings.ts       Dialects, dictionary + pausedHosts helpers,
                      injectable chrome.storage adapter
icons/                Extension icons (16/48/128 PNG + SVG)
scripts/
  build.mjs           esbuild bundler + asset copier -> dist/
  pack.mjs            Zip dist/ -> release/open-grammarly-v2.0.0.zip
tests/                Vitest: real-WASM checker tests, JSDOM rich-text
                      editing tests, readability, settings
manifest.json         MV3 manifest — permissions: storage, activeTab only;
                      CSP allows wasm-unsafe-eval for Harper
```

Checks flow through `chrome.runtime.sendMessage` so the WASM binary lives in
exactly one place (the service worker). Content scripts measure issue rects
locally (`Range.getClientRects()` for contenteditable, a hidden mirror div
for textareas) and paint underlines inside `#__og_shadow_host`.

## Build

```bash
npm ci
npm run typecheck   # tsc --noEmit
npm test            # vitest — includes real Harper WASM + JSDOM tests
npm run build       # esbuild -> dist/
npm run pack        # zip -> release/open-grammarly-v2.0.0.zip
npm run dev         # watch-mode rebuild
```

## Load unpacked

1. `npm run build`
2. Open `chrome://extensions`, enable **Developer mode**
3. **Load unpacked** -> select `dist/`

## Chrome Web Store

`npm run pack` produces `release/open-grammarly-v2.0.0.zip` — upload that
archive in the Chrome Web Store developer dashboard.

## Privacy model

- `permissions`: `storage`, `activeTab` — nothing else.
- `host_permissions`: empty; no site data is requested beyond the content
  script's own page context.
- All linting runs in `harper_wasm_slim_bg.wasm` shipped inside the
  extension. There are no network calls, fetch usage, analytics endpoints,
  or third-party CDNs anywhere in the codebase.
