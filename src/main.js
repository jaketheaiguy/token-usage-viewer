const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');

let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 900,
    height: 750,
    minWidth: 700,
    minHeight: 550,
    icon: path.join(__dirname, '..', 'icon', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
    autoHideMenuBar: true,
    title: "Codex Token Usage Viewer",
  });

  mainWindow.loadFile(path.join(__dirname, 'index.html'));
}

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// Helper to recursively list files
function getRolloutFiles(dir, filesList = []) {
  if (!fs.existsSync(dir)) return filesList;
  const items = fs.readdirSync(dir);
  for (const item of items) {
    const fullPath = path.join(dir, item);
    try {
      const stat = fs.statSync(fullPath);
      if (stat.isDirectory()) {
        getRolloutFiles(fullPath, filesList);
      } else if (item.startsWith('rollout-') && item.endsWith('.jsonl')) {
        filesList.push(fullPath);
      }
    } catch (e) {
      // Ignore errors for unreadable files/dirs
    }
  }
  return filesList;
}

// Fast parser for rollout file
function parseRolloutFile(filePath) {
  try {
    const stat = fs.statSync(filePath);
    const fd = fs.openSync(filePath, 'r');

    // 1. Read first 50KB to find session_meta and get project cwd
    const firstBufSize = Math.min(50 * 1024, stat.size);
    const firstBuf = Buffer.alloc(firstBufSize);
    fs.readSync(fd, firstBuf, 0, firstBufSize, 0);
    const firstText = firstBuf.toString('utf8');

    let projectName = 'Default Project';
    const cwdMatch = firstText.match(/"cwd"\s*:\s*"([^"]+)"/);
    if (cwdMatch) {
      const cwd = cwdMatch[1].replace(/\\\\/g, '\\');
      projectName = cwd.split(/[/\\]/).pop() || 'Default Project';
    }

    // 2. Read last 150KB to find token_count
    const lastBufSize = Math.min(150 * 1024, stat.size);
    const lastBuf = Buffer.alloc(lastBufSize);
    fs.readSync(fd, lastBuf, 0, lastBufSize, Math.max(0, stat.size - lastBufSize));
    const lastText = lastBuf.toString('utf8');

    fs.closeSync(fd);

    let input_tokens = 0;
    let cached_input_tokens = 0;
    let output_tokens = 0;

    // Find the last token_count event in the text block
    const matches = [...lastText.matchAll(/"type"\s*:\s*"token_count"\s*,\s*"info"\s*:\s*\{"total_token_usage"\s*:\s*\{([^}]+)\}/g)];
    if (matches.length > 0) {
      const lastMatch = matches[matches.length - 1][1];
      const inputMatch = lastMatch.match(/"input_tokens"\s*:\s*(\d+)/);
      const cachedMatch = lastMatch.match(/"cached_input_tokens"\s*:\s*(\d+)/);
      const outputMatch = lastMatch.match(/"output_tokens"\s*:\s*(\d+)/);

      if (inputMatch) input_tokens = parseInt(inputMatch[1], 10);
      if (cachedMatch) cached_input_tokens = parseInt(cachedMatch[1], 10);
      if (outputMatch) output_tokens = parseInt(outputMatch[1], 10);
    } else {
      // Fallback: Read line-by-line if not found in the last block (or small file)
      const lines = fs.readFileSync(filePath, 'utf8').split('\n');
      for (let i = lines.length - 1; i >= 0; i--) {
        const line = lines[i].trim();
        if (!line) continue;
        try {
          const data = JSON.parse(line);
          if (data.type === 'event_msg' && data.payload && data.payload.type === 'token_count') {
            const usage = data.payload.info && data.payload.info.total_token_usage;
            if (usage) {
              input_tokens = usage.input_tokens || 0;
              cached_input_tokens = usage.cached_input_tokens || 0;
              output_tokens = usage.output_tokens || 0;
              break;
            }
          }
        } catch (e) {}
      }
    }

    return {
      projectName,
      input_tokens,
      cached_input_tokens,
      output_tokens,
      mtime: stat.mtimeMs,
      size: stat.size
    };
  } catch (err) {
    console.error(`Error parsing rollout file ${filePath}:`, err);
    return null;
  }
}

// 1. Select directory dialog
ipcMain.handle('select-directory', async () => {
  if (!mainWindow) return null;
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory']
  });
  if (result.canceled) {
    return null;
  }
  return result.filePaths[0];
});

// 2. Scan sessions directory
ipcMain.handle('scan-sessions', async (event, sessionsPath) => {
  let resolvedPath = sessionsPath;
  if (!resolvedPath) {
    try {
      resolvedPath = path.join(app.getPath('home'), '.codex', 'sessions');
    } catch (e) {
      resolvedPath = process.platform === 'win32'
        ? path.join(process.env.USERPROFILE || 'C:\\Users\\Jake', '.codex', 'sessions')
        : path.join(process.env.HOME || '/home/node', '.codex', 'sessions');
    }
  }

  if (!resolvedPath || !fs.existsSync(resolvedPath)) {
    return { success: false, error: 'Directory does not exist', path: resolvedPath };
  }

  try {
    // A. Load thread titles from index.jsonl (if it exists)
    // index.jsonl is typically in the parent folder of sessions (i.e. ~/.codex/session_index.jsonl)
    const codexHome = path.dirname(resolvedPath);
    const indexFile = path.join(codexHome, 'session_index.jsonl');
    const threadTitles = {};

    if (fs.existsSync(indexFile)) {
      const content = fs.readFileSync(indexFile, 'utf8');
      const lines = content.split('\n');
      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const data = JSON.parse(line);
          const tid = data.id;
          const tname = data.thread_name;
          if (tid && tname) {
            threadTitles[tid] = tname;
          }
        } catch (e) {}
      }
    }

    // B. Load cache
    const cacheFile = path.join(app.getPath('userData'), 'token-usage-cache.json');
    let cache = {};
    if (fs.existsSync(cacheFile)) {
      try {
        cache = JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
      } catch (e) {
        // Cache corrupted, default to empty
      }
    }

    // C. Get all rollout files
    const filePaths = getRolloutFiles(resolvedPath);

    const newCache = {};
    const sessions = [];

    for (const filePath of filePaths) {
      try {
        const stat = fs.statSync(filePath);
        
        // Extract session ID from rollout file name:
        // rollout-YYYY-MM-DDTHH-MM-SS-<uuid>.jsonl
        const filename = path.basename(filePath);
        const uuidMatch = filename.match(/rollout-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-([a-fA-F0-9\-]+)\.jsonl/);
        const uuid = uuidMatch ? uuidMatch[1] : filename.replace('rollout-', '').replace('.jsonl', '');
        
        let parsedData = null;
        const cachedEntry = cache[filePath];

        // Check if cache is valid
        if (cachedEntry && cachedEntry.mtime === stat.mtimeMs && cachedEntry.size === stat.size) {
          parsedData = cachedEntry;
        } else {
          parsedData = parseRolloutFile(filePath);
        }

        if (parsedData) {
          // Keep cache entry updated
          newCache[filePath] = {
            projectName: parsedData.projectName,
            input_tokens: parsedData.input_tokens,
            cached_input_tokens: parsedData.cached_input_tokens,
            output_tokens: parsedData.output_tokens,
            mtime: stat.mtimeMs,
            size: stat.size
          };

          const title = threadTitles[uuid] || `Thread ${uuid.slice(0, 8)}`;
          
          sessions.push({
            id: uuid,
            title,
            projectName: parsedData.projectName,
            input_tokens: parsedData.input_tokens,
            cached_input_tokens: parsedData.cached_input_tokens,
            output_tokens: parsedData.output_tokens,
            modified_at: stat.mtimeMs,
            file_path: filePath
          });
        }
      } catch (e) {
        console.error(`Error processing file ${filePath}:`, e);
      }
    }

    // D. Save cache
    try {
      fs.writeFileSync(cacheFile, JSON.stringify(newCache, null, 2), 'utf8');
    } catch (e) {
      console.error('Failed to write cache file:', e);
    }

    return { success: true, sessions, path: resolvedPath };
  } catch (err) {
    console.error('Error during scan-sessions:', err);
    return { success: false, error: err.message };
  }
});
