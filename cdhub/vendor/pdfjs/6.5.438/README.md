# pdf.js 6.5.438 (vendored)

- **What:** Mozilla pdf.js, the legacy build (`legacy/build/pdf.min.mjs` and `legacy/build/pdf.worker.min.mjs`), copied unchanged.
- **Source:** npm package `pdfjs-dist@6.5.438`. The legacy build runs in older Safari as well as current browsers.
- **Licence:** Apache-2.0, see `LICENSE` in this folder.
- **Why:** the medicines import (`cdhub/meds-import-ui.js`) reads the text of a vet PDF to suggest dose rows.
- **When it loads:** only when a PDF is chosen in the import panel, by a dynamic `import()` of `pdf.min.mjs`, with the worker
  path set to `pdf.worker.min.mjs` in this folder. Nothing here is fetched on the hub's first load, and nothing is fetched
  from outside the site.
- **Checks:** the house lint skips `*.min.mjs` as it skips `*.min.js`, and the privacy guard skips exactly these two
  minified files by path in `tools/privacy-guard/allow.txt` (minified code matches its email and id patterns by chance);
  this README and the LICENSE are still scanned.
- **Updating:** add a new version folder next to this one, change `PDFJS` in `cdhub/meds-import-ui.js`, put the new
  version's two file paths in `tools/privacy-guard/allow.txt` in place of these, then delete this folder.
