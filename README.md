# Open Grammarly

Local-first, open grammar checker. No cloud, no tracking.

Opposite of Grammarly's architecture on purpose: Grammarly's extension
(service worker + content scripts on `<all_urls>` with broad host
permissions) sends text to cloud. This sends nothing anywhere — checking
runs in the service worker via `src/checker.js`.

## Load it

1. Open `chrome://extensions`, enable Developer mode
2. Load unpacked → select `open-grammarly/`
3. Focus any textarea / text input / contenteditable field, type:
   `This is teh  test with the the problem.End here`
4. Panel appears bottom-right with Fix buttons

## Files

- `manifest.json` — MV3, only `storage` permission, no host permissions
- `src/checker.js` — Harper WASM (`LocalLinter` + inlined binary, American
  dialect) mapped to `{offset, length, message, suggestions}`, with the
  built-in rule set as offline fallback if WASM fails
- `src/service_worker.js` — answers `OG_CHECK` messages
- `src/content.js` — watches fields, debounces, renders panel
- `src/styles.css`, `src/popup.html` — UI

## Next (to match Grammarly behavior, with your own code)

- Done: Harper WASM is wired in. To upgrade Harper later:
  `npm install --save harper.js@latest`, re-copy the three files into
  `src/vendor/harper/` keeping the `harper-` names, reload the extension
- Add Google Docs canvas support (harder — Docs draws text on canvas;
  needs the overlay trick Grammarly uses with `gDocsCanvasInjectedCs`)
- Add inline underlines via mirrored overlay div

Built with clean-room code. Don't paste Grammarly's bundle into this repo.
