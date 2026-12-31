# MathLive (Patched)

Personal distribution of MathLive with the accumulated accent, cursor, matrix-font, inline/display conversion, spacing, and dots fixes. Based on upstream 2.13.3.

Install through BRAT using `jacobleft/obsidian-mathlive` and track the latest release. The plugin ID is `mathlive`: this replaces the official package as the sole MathLive installation. Use BRAT to update from this fork. Obsidian’s community updater can overwrite it when the official version is newer.

The `patched` branch carries distribution metadata on top of the combined fixes branch. Keep upstream PR branches separate. Rebase `patched` onto future upstream releases, retain the original `mathlive` ID/name, and increment the numeric release version (currently `2.13.302`). BRAT coerces version numbers, so suffix-only changes such as `-patched.2` do not reliably trigger updates.

To publish: run `npm run lint` and `npm run build`, commit and push `patched`, then create a GitHub release in this fork with `main.js`, `manifest.json`, and `styles.css` attached. The tag must match the manifest version. Never attach vault settings or `data.json`.

PRs #65, #67, and #68 were closed after their implementations and tests landed through upstream PR #97. The fork uses upstream’s conversion, cursor placement, and accent handling, retaining direct conversion buttons, dots support, display spacing, optional grey backgrounds, and test process cleanup.

PR #64 was closed without merging; its mouse-selection fix was added upstream in commit `0903fae` (2.3.0), and remains present.

Equation Refs integration reads the enabled plugin’s number index and shows its labels beside editable display equations, including manual tags. Reference changes, plugin reloads, and note edits refresh the labels. It does not add numbering to unreferenced equations or change saved LaTeX. Run the integration checks with `EQUATION_REFS_PLUGIN_DIR=/path/to/equation-refs DISPLAY=mac node node_modules/@playwright/test/cli.js test --config=playwright.config.mjs tests/e2e/equation-refs.spec.mjs` (omit `DISPLAY=mac` on Linux).
