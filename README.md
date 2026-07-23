# Token Usage Viewer

A simple desktop GUI utility for tracking, filtering, and analyzing AI token consumption metrics across Codex sessions. This application scans your local Codex rollout logs, groups session usage by projects, and provides advanced aggregation tools (including time-range filters, custom roll-ups, and interactive search).

<img src="docs/images/viewer.png" width="75%">

<img src="docs/images/custom-rollup.png" width="75%">

---

## Key Features

1. **Project-grouped Tree Table**: Displays sessions grouped by project names (derived from directory paths) showing detailed token breakdowns (**Input**, **Cached Input**, and **Output** tokens).
2. **Aggregation**: Every project shows the sum of all token metrics for all topics in the project. The table footer shows total token metrics across all topics in all projects.
3. **Time Range Filtering**: Focus on specific windows of work. Includes customizable start/end datetime pickers alongside quick-select presets:
   - **Last Hour**
   - **24 Hours** (Last day)
   - **7 Days**
   - **30 Days**
   - **All Time** (Reset)
4. **Interactive Title & Project Search**: Filters the active tree view in real-time, matching project folders or topic names, complete with an instant clear button.
5. **Custom Roll-up Modal**: Enables selection of multiple arbitrary topics or entire projects (which implicitly selects all parent topics, including hidden ones) to calculate and sum metrics inside a detailed modal.
6. **Native Settings Integration**: Contains a settings cog to adjust the Codex sessions folder location so it can be used for multiple Codex workspaces.

---

## Technical Performance Optimization

Because session rollout logs (`.jsonl` files) can grow very large (sometimes exceeding 100MB), full file scans on application startup can be bottlenecked by disk I/O.
- **Fast Block-Parsing**: Reads only the first few kilobytes to find project configurations (`session_meta`) and the last block to retrieve cumulative token usage counters.
- **Persistent Caching**: Saves scanned metadata in `.token-usage-cache.json` under the Electron user data directory. On subsequent loads, files whose size and modification time (`mtime`) haven't changed are resolved from cache instantly, providing sub-millisecond table loads.

---

## Quick Start Guide

### Prerequisites
Make sure you have Node.js and NPM installed:
- **Node.js**: `v18+` or higher recommended
- **NPM**: `v9+` or higher

### 1. Setup & Installation
Clone the project, navigate to the `token-usage-viewer` directory, and run:
```bash
# Install Electron and packaging dependencies
npm install
```

### 2. Start the App locally
To launch the Electron desktop interface in development mode:
```bash
npm start
```

---

## Packaging & Building Executables

This project uses `electron-builder` to package native desktop binaries. 

To package the application for **Windows**, run:
```bash
npm run build
```
This command compiles and packages two formats inside the `dist/` folder:
1. **Windows Installer (NSIS)**: An `.exe` installer script that guides users through installing the app on their system.
2. **Portable Executable**: A standalone `.exe` that launches the application immediately without installing any files.

*Note: The project configuration supports packaging scripts for macOS and Linux as well if Node.js is running on those respective platforms.*

---

## File Structure

```text
token-usage-viewer/
├── package.json        # Node configuration, scripts, and build targets (Electron)
├── icon/               # Application icons
│   ├── icon.png
│   └── icon.ico
├── src/                # Front-end and back-end source code
│   ├── main.js         # Electron main process (I/O, native dialogs, cache management, file parser)
│   ├── preload.js      # Safe IPC context bridge
│   ├── index.html      # Application markup structure
│   ├── index.css       # Premium glassmorphic dark mode styling
│   └── renderer.js     # UI event handlers, state management, and table aggregation
├── README.md          # Project user guide
├── ARCHITECTURE.md    # Technical architecture documentation
└── CODE_TOUR.md       # Visual code walk-through
```
