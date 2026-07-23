# Architecture - Codex Token Usage Viewer

This document explains the technical design, directory scanning optimizations, and runtime data flow of the **Codex Token Usage Viewer** application.

---

## 1. Process Separation Model

The application follows the standard Electron security and architectural model, splitting operations between a privileged Node.js environment and an isolated Chromium-based web browser:

```mermaid
graph TD
    subgraph Renderer Process (Chromium UI)
        UI[src/renderer.js / UI Event Loop]
        LS[(localStorage)]
    end

    subgraph Preload Bridge (Secure Sandbox)
        PB[src/preload.js - contextBridge]
    end

    subgraph Main Process (Node.js Engine)
        MP[src/main.js - IPC Router]
        FS[(Local File System)]
        CH[(.token-usage-cache.json)]
    end

    UI -->|Invoke IPC| PB
    PB -->|Expose Secure APIs| UI
    PB -->|IPC Channel Request| MP
    MP -->|Read/Write Logs| FS
    MP -->|Load/Save Cache| CH
    UI -->|Read/Save Settings| LS
```

### Main Process (`src/main.js`)
- Runs in a full Node.js environment.
- Controls window creation, lifecycle, and native shell/desktop integrations.
- Performs file system I/O (directory walks, file parsing, and cache syncs) to keep CPU-intensive disk operations off the UI thread.
- Exposes privileged functions to the renderer via IPC handler registration (`ipcMain.handle`).

### Preload Bridge (`src/preload.js`)
- Acts as a secure intermediary layer with `contextIsolation: true` and `nodeIntegration: false`.
- Prevents the front-end renderer from having direct access to Node.js APIs (`fs`, `child_process`, etc.) to mitigate security vulnerabilities.
- Exposes a minimal, type-safe API under `window.api`.

### Renderer Process (`src/renderer.js`)
- Runs in a browser context, managing the HTML DOM and stylesheet bindings.
- Tracks UI state (search inputs, date-time filters, checkbox indices, expand/collapse toggles).
- Handles mathematical summaries (aggregations) and formats inputs for display.
- Stores persistent layout settings (like the Codex sessions directory path) in the browser's native `localStorage`.

---

## 2. File Parsing & Optimizations

Codex session logs (`.jsonl` files) record detailed tool evaluations, console outputs, and conversational turns. These files grow sequentially and can reach sizes up to 150MB+ per session. Reading these fully on startup would result in poor app performance.

### Fast Block-Parsing (Selective Reads)
To prevent blocking and high memory consumption, the app reads selective byte buffers instead of loading files fully:
1. **Header Block Scan**: Reads the first `50 KB` of the file. A regular expression searches for the `cwd` field of the `session_meta` event to determine the project folder name.
2. **Footer Block Scan**: Reads the last `150 KB` of the file. A regular expression scans in reverse for the latest `token_count` event to extract cumulative `input_tokens`, `cached_input_tokens`, and `output_tokens`.
3. **Line-by-line Fallback**: If a file is smaller than `150 KB` or no token count event is found in the trailing buffer, the parser safely falls back to standard line-by-line streaming.

### Persistent Metadata Caching
To achieve instant loading times, we store parsed metadata inside the Electron user data directory (`%APPDATA%/token-usage-viewer/token-usage-cache.json`):
- During folder scanning, the app retrieves the `size` and `mtime` (last modified timestamp) of each `.jsonl` rollout log.
- If a file's path, size, and modification time match an entry in the cache, the metrics are loaded instantly without reading the file.
- If the file has changed (or is new), the parser processes the file, updates the cache, and writes the updated cache to disk.

---

## 3. Data Schema & Contracts

### IPC `scan-sessions` Payload
The renderer sends the sessions folder path and receives a list of session objects:
```typescript
interface SessionPayload {
  success: boolean;
  sessions?: SessionItem[];
  error?: string;
  path?: string; // Resolved path if defaulted
}

interface SessionItem {
  id: string;            // Session/Thread UUID
  title: string;         // Thread name resolved from session_index.jsonl
  projectName: string;   // Project name extracted from cwd path
  input_tokens: number;
  cached_input_tokens: number;
  output_tokens: number;
  modified_at: number;   // Timestamp (mtimeMs)
  file_path: string;     // Absolute path on disk
}
```

### Cache File Schema
```json
{
  "C:\\Users\\Jake\\.codex\\sessions\\2026\\07\\17\\rollout-uuid.jsonl": {
    "projectName": "kin-js-challenge-boilerplate",
    "input_tokens": 4152060,
    "cached_input_tokens": 3991296,
    "output_tokens": 21883,
    "mtime": 1784271628000,
    "size": 868332
  }
}
```
