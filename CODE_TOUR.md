# Code Tour - Codex Token Usage Viewer

This tour guides you through the codebase, highlighting key files and sections to make it easy for developers to understand the project structure and logic.

---

## 1. Electron Main Entry: `src/main.js`

This file handles file operations, scanning, caching, and native dialogs.

### File Scanning and Cache Management
- [src/main.js:38](file:///home/magicjj/OpenClaw/workspace/code/external/token-usage-viewer/src/main.js#L38-L57) (`getRolloutFiles`): Recursively traverses the `sessions` directory (e.g. `2026/07/21/`) searching for files matching `rollout-*.jsonl`.
- [src/main.js:60](file:///home/magicjj/OpenClaw/workspace/code/external/token-usage-viewer/src/main.js#L60-L136) (`parseRolloutFile`): Fast block-based parser.
  - Reads the first 50KB to retrieve the project `cwd`.
  - Reads the last 150KB to retrieve the cumulative `token_count` metrics.
  - Falls back to line-by-line reading if the event isn't found in the last buffer block.
- [src/main.js:149](file:///home/magicjj/OpenClaw/workspace/code/external/token-usage-viewer/src/main.js#L149-L233) (`scan-sessions` IPC Handler):
  - Resolves path to a default folder if none is provided.
  - Loads the thread titles dictionary from `session_index.jsonl`.
  - Compares rollout files' modified time (`mtime`) and `size` against the user data cache (`token-usage-cache.json`) to skip re-parsing unmodified files.
  - Saves the updated cache to disk after a full scan.

---

## 2. Secure Context Bridge: `src/preload.js`

- [src/preload.js:1](file:///home/magicjj/OpenClaw/workspace/code/external/token-usage-viewer/src/preload.js#L1-L6): Uses `contextBridge` to expose selective APIs (`selectDirectory` and `scanSessions`) to the renderer process, isolating privileged Node APIs.

---

## 3. UI Template: `src/index.html`

- [src/index.html:16](file:///home/magicjj/OpenClaw/workspace/code/external/token-usage-viewer/src/index.html#L16-L37): Contains the application header with the custom roll-up trigger button and settings cog.
- [src/index.html:39](file:///home/magicjj/OpenClaw/workspace/code/external/token-usage-viewer/src/index.html#L39-L62): Houses the controls panel containing the search input and date preset/custom range elements.
- [src/index.html:64](file:///home/magicjj/OpenClaw/workspace/code/external/token-usage-viewer/src/index.html#L64-L88): Renders the skeleton tree table, empty folder prompts, and the new sticky table footer.
- [src/index.html:91](file:///home/magicjj/OpenClaw/workspace/code/external/token-usage-viewer/src/index.html#L91-L153): Sets up modals for **Settings** (folder selection inputs) and **Roll-Up Calculations** (total selected token sums and topic breakdowns).

---

## 4. Design & Style System: `src/index.css`

- [src/index.css:9](file:///home/magicjj/OpenClaw/workspace/code/external/token-usage-viewer/src/index.css#L9-L26): Configures the CSS variables for the color palette (`Outfit` typography, deep green background radial gradients, and semi-transparent dark green panels for glassmorphism).
- [src/index.css:179](file:///home/magicjj/OpenClaw/workspace/code/external/token-usage-viewer/src/index.css#L179-L232): Sets up responsive column alignment for the tree table, highlighting project rows vs. thread rows.
- [src/index.css:251](file:///home/magicjj/OpenClaw/workspace/code/external/token-usage-viewer/src/index.css#L251-L327): Formats custom design checkboxes and chevrons, including standard states, hover transitions, and indeterminate indicators.

---

## 5. Front-End Logic & Aggregates: `src/renderer.js`

- [src/renderer.js:1](file:///home/magicjj/OpenClaw/workspace/code/external/token-usage-viewer/src/renderer.js#L1-L12) (`appState`): Manages the state variables of the application (search queries, active date range inputs, roll-up modes, and lists of checked elements).
- [src/renderer.js:203](file:///home/magicjj/OpenClaw/workspace/code/external/token-usage-viewer/src/renderer.js#L203-L236) (`getFilteredSessions`): Filters raw sessions based on:
  - **Date/Time Preset Bounds** (1 hour, 24 hours, 7 days, 30 days, or Custom ranges).
  - **Search Terms** (matching project name or topic title).
- [src/renderer.js:239](file:///home/magicjj/OpenClaw/workspace/code/external/token-usage-viewer/src/renderer.js#L239-L432) (`renderTable`):
  - Groups matching session logs by project folder name.
  - Dynamically sums token metrics for each project.
  - Generates HTML elements with custom indent levels for tree visual hierarchy.
  - Truncates threads list to 5 items, appending "Show X more threads" toggle lines if necessary.
- [src/renderer.js:435](file:///home/magicjj/OpenClaw/workspace/code/external/token-usage-viewer/src/renderer.js#L435-L483) (`toggleProjectSelection` / `toggleThreadSelection`): Implements recursive selection where toggling a project selects/unselects all its child threads (even hidden/collapsed ones).
- [src/renderer.js:486](file:///home/magicjj/OpenClaw/workspace/code/external/token-usage-viewer/src/renderer.js#L486-L525) (`calculateAndShowRollup`): Compiles input/cached/output token summation across all selected threads and populates the rollup breakdown modal.
