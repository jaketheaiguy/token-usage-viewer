// State management
let appState = {
  sessions: [],             // Raw session data from IPC scan
  sessionsPath: '',         // Codex sessions folder path
  searchQuery: '',          // Search filtering query
  datePreset: 'all',        // active preset: 'all', '1h', '24h', '7d', '30d', 'custom'
  customStart: null,        // Custom start Date
  customEnd: null,          // Custom end Date
  expandedProjects: new Set(), // Set of project names that are expanded in tree
  expandedLimits: new Set(),   // Set of project names showing more than 5 threads
  rollupMode: false,        // True if checkboxes are visible
  selectedThreads: new Set(), // Checked thread IDs
};

// DOM elements
const elements = {
  btnRollup: document.getElementById('btn-rollup'),
  btnSettings: document.getElementById('btn-settings'),
  searchInput: document.getElementById('search-input'),
  btnClearSearch: document.getElementById('btn-clear-search'),
  presetButtons: document.querySelectorAll('.btn-preset'),
  startDateInput: document.getElementById('start-date'),
  endDateInput: document.getElementById('end-date'),
  btnResetDates: document.getElementById('btn-reset-dates'),
  tableBody: document.getElementById('table-body'),
  emptyState: document.getElementById('empty-state'),
  emptyMessage: document.getElementById('empty-message'),
  btnLocateFolder: document.getElementById('btn-locate-folder'),
  loadingOverlay: document.getElementById('loading-overlay'),
  
  // Settings Modal
  settingsModal: document.getElementById('settings-modal'),
  inputSessionsPath: document.getElementById('input-sessions-path'),
  btnBrowseFolder: document.getElementById('btn-browse-folder'),
  btnCancelSettings: document.getElementById('btn-cancel-settings'),
  btnSaveSettings: document.getElementById('btn-save-settings'),
  btnCloseSettings: document.getElementById('btn-close-settings'),
  
  // Rollup Modal
  rollupModal: document.getElementById('rollup-modal'),
  btnCloseRollup: document.getElementById('btn-close-rollup'),
  btnCloseRollupFooter: document.getElementById('btn-close-rollup-footer'),
  rollupSelectedCount: document.getElementById('rollup-selected-count'),
  rollupInput: document.getElementById('rollup-input'),
  rollupCached: document.getElementById('rollup-cached'),
  rollupOutput: document.getElementById('rollup-output'),
  rollupTotal: document.getElementById('rollup-total'),
  rollupBreakdownList: document.getElementById('rollup-breakdown-list')
};

// Initialize Application
function init() {
  // Load saved sessions path from localStorage
  const savedPath = localStorage.getItem('codexSessionsPath');
  if (savedPath) {
    appState.sessionsPath = savedPath;
    elements.inputSessionsPath.value = savedPath;
  }

  // Initial scan
  refreshData();

  // Set up event listeners
  setupEventListeners();
}

// Setup Event Listeners
function setupEventListeners() {
  // Search
  elements.searchInput.addEventListener('input', (e) => {
    appState.searchQuery = e.target.value.trim().toLowerCase();
    if (appState.searchQuery) {
      elements.btnClearSearch.classList.remove('hidden');
    } else {
      elements.btnClearSearch.classList.add('hidden');
    }
    renderTable();
  });

  elements.btnClearSearch.addEventListener('click', () => {
    elements.searchInput.value = '';
    appState.searchQuery = '';
    elements.btnClearSearch.classList.add('hidden');
    renderTable();
  });

  // Date Preset Buttons
  elements.presetButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      elements.presetButtons.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      
      appState.datePreset = btn.getAttribute('data-range');
      
      // Clear custom date inputs when preset is clicked
      elements.startDateInput.value = '';
      elements.endDateInput.value = '';
      appState.customStart = null;
      appState.customEnd = null;
      
      renderTable();
    });
  });

  // Custom Date Range Inputs
  const handleCustomDateChange = () => {
    const startVal = elements.startDateInput.value;
    const endVal = elements.endDateInput.value;
    
    appState.customStart = startVal ? new Date(startVal) : null;
    appState.customEnd = endVal ? new Date(endVal) : null;
    
    if (appState.customStart || appState.customEnd) {
      appState.datePreset = 'custom';
      elements.presetButtons.forEach(b => b.classList.remove('active'));
    }
    renderTable();
  };

  elements.startDateInput.addEventListener('change', handleCustomDateChange);
  elements.endDateInput.addEventListener('change', handleCustomDateChange);

  elements.btnResetDates.addEventListener('click', () => {
    elements.startDateInput.value = '';
    elements.endDateInput.value = '';
    appState.customStart = null;
    appState.customEnd = null;
    appState.datePreset = 'all';
    
    elements.presetButtons.forEach(b => b.classList.remove('active'));
    document.querySelector('.btn-preset[data-range="all"]').classList.add('active');
    
    renderTable();
  });

  // Roll-Up Button Mode Toggle / Action
  elements.btnRollup.addEventListener('click', () => {
    if (!appState.rollupMode) {
      // Enter Roll-Up Mode
      appState.rollupMode = true;
      appState.selectedThreads.clear();
      updateRollupButtonText();
      renderTable();
    } else {
      // Already in Roll-Up Mode
      if (appState.selectedThreads.size === 0) {
        // Cancel Roll-Up Mode
        appState.rollupMode = false;
        elements.btnRollup.innerHTML = `
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
          Custom Roll-Up
        `;
        renderTable();
      } else {
        // Calculate Roll-Up
        calculateAndShowRollup();
      }
    }
  });

  // Settings Modal Toggles
  elements.btnSettings.addEventListener('click', () => {
    elements.inputSessionsPath.value = appState.sessionsPath;
    elements.settingsModal.classList.remove('hidden');
  });

  const closeSettings = () => {
    elements.settingsModal.classList.add('hidden');
  };

  elements.btnCancelSettings.addEventListener('click', closeSettings);
  elements.btnCloseSettings.addEventListener('click', closeSettings);
  elements.settingsModal.addEventListener('click', (e) => {
    if (e.target === elements.settingsModal) closeSettings();
  });

  // Save Settings
  elements.btnSaveSettings.addEventListener('click', () => {
    const newPath = elements.inputSessionsPath.value.trim();
    localStorage.setItem('codexSessionsPath', newPath);
    appState.sessionsPath = newPath;
    closeSettings();
    refreshData();
  });

  // Browse Directory via native Electron dialog
  elements.btnBrowseFolder.addEventListener('click', async () => {
    const selectedPath = await window.api.selectDirectory();
    if (selectedPath) {
      elements.inputSessionsPath.value = selectedPath;
    }
  });

  // Locate folder button on empty state
  elements.btnLocateFolder.addEventListener('click', () => {
    elements.inputSessionsPath.value = appState.sessionsPath;
    elements.settingsModal.classList.remove('hidden');
  });

  // Roll-Up Modal Close
  const closeRollup = () => {
    elements.rollupModal.classList.add('hidden');
  };
  elements.btnCloseRollup.addEventListener('click', closeRollup);
  elements.btnCloseRollupFooter.addEventListener('click', closeRollup);
  elements.rollupModal.addEventListener('click', (e) => {
    if (e.target === elements.rollupModal) closeRollup();
  });

  // Close modals on Escape key press
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeSettings();
      closeRollup();
    }
  });
}

// Fetch session files and parse
async function refreshData() {
  elements.loadingOverlay.classList.remove('hidden');
  elements.emptyState.classList.add('hidden');
  
  try {
    const res = await window.api.scanSessions(appState.sessionsPath);
    if (res.success) {
      appState.sessions = res.sessions;
      
      // If we didn't have a path set, or we scanned the default resolved path, save it
      if (res.path && (!appState.sessionsPath || appState.sessionsPath !== res.path)) {
        localStorage.setItem('codexSessionsPath', res.path);
        appState.sessionsPath = res.path;
        elements.inputSessionsPath.value = res.path;
      }
      
      if (appState.sessions.length === 0) {
        showEmptyState("No rollout log files found. Try selecting another folder.");
      } else {
        renderTable();
      }
    } else {
      // Directory not found or failed scan
      if (res.path) {
        appState.sessionsPath = res.path;
        elements.inputSessionsPath.value = res.path;
      }
      showEmptyState(`Could not find Codex sessions directory. Click settings to locate it.`);
    }
  } catch (err) {
    console.error(err);
    showEmptyState(`An error occurred while loading session data: ${err.message}`);
  } finally {
    elements.loadingOverlay.classList.add('hidden');
  }
}

// Show Empty State View
function showEmptyState(msg) {
  elements.emptyMessage.textContent = msg;
  elements.emptyState.classList.remove('hidden');
  elements.tableBody.innerHTML = '';
}

// Helper to extract dirname
function pathDirname(filepath) {
  const normalized = filepath.replace(/\\/g, '/');
  return normalized.substring(0, normalized.lastIndexOf('/'));
}

// Filter sessions by Date/Time
function getFilteredSessions() {
  let now = Date.now();
  let startTime = null;
  let endTime = null;

  // Presets
  if (appState.datePreset === '1h') {
    startTime = now - 3600000;
  } else if (appState.datePreset === '24h') {
    startTime = now - 86400000;
  } else if (appState.datePreset === '7d') {
    startTime = now - (7 * 86400000);
  } else if (appState.datePreset === '30d') {
    startTime = now - (30 * 86400000);
  } else if (appState.datePreset === 'custom') {
    startTime = appState.customStart ? appState.customStart.getTime() : null;
    endTime = appState.customEnd ? appState.customEnd.getTime() : null;
  }

  return appState.sessions.filter(s => {
    // 1. Date range filter
    if (startTime !== null && s.modified_at < startTime) return false;
    if (endTime !== null && s.modified_at > endTime) return false;

    // 2. Search filter
    if (appState.searchQuery) {
      const q = appState.searchQuery;
      const matchProj = s.projectName.toLowerCase().includes(q);
      const matchTopic = s.title.toLowerCase().includes(q);
      if (!matchProj && !matchTopic) return false;
    }

    return true;
  });
}

// Group sessions by project and render table rows
function renderTable() {
  const filtered = getFilteredSessions();
  elements.tableBody.innerHTML = '';
  
  if (filtered.length === 0) {
    elements.tableBody.innerHTML = `
      <tr>
        <td colspan="5" style="text-align: center; padding: 40px; color: var(--text-muted);">
          No matching threads found for the active filters.
        </td>
      </tr>
    `;
    document.getElementById('footer-input').textContent = '0';
    document.getElementById('footer-cached').textContent = '0';
    document.getElementById('footer-output').textContent = '0';
    return;
  }

  // Calculate and populate sticky footer totals
  const totalInput = filtered.reduce((sum, s) => sum + s.input_tokens, 0);
  const totalCached = filtered.reduce((sum, s) => sum + s.cached_input_tokens, 0);
  const totalOutput = filtered.reduce((sum, s) => sum + s.output_tokens, 0);

  document.getElementById('footer-input').textContent = formatNumber(totalInput);
  document.getElementById('footer-cached').textContent = formatNumber(totalCached);
  document.getElementById('footer-output').textContent = formatNumber(totalOutput);

  // Group by project
  const projectsMap = {};
  filtered.forEach(s => {
    if (!projectsMap[s.projectName]) {
      projectsMap[s.projectName] = [];
    }
    projectsMap[s.projectName].push(s);
  });

  // Sort projects alphabetically
  const projectNames = Object.keys(projectsMap).sort();

  projectNames.forEach(projName => {
    const threads = projectsMap[projName];
    // Sort threads by modified date descending
    threads.sort((a, b) => b.modified_at - a.modified_at);

    // Sum token metrics for project
    const sumInput = threads.reduce((sum, t) => sum + t.input_tokens, 0);
    const sumCached = threads.reduce((sum, t) => sum + t.cached_input_tokens, 0);
    const sumOutput = threads.reduce((sum, t) => sum + t.output_tokens, 0);

    const isExpanded = appState.expandedProjects.has(projName);
    
    // Checkbox status for project
    // A project is checked if ALL its threads are checked
    const allChecked = threads.every(t => appState.selectedThreads.has(t.id));
    const someChecked = threads.some(t => appState.selectedThreads.has(t.id));

    // Render Project Row
    const trProj = document.createElement('tr');
    trProj.className = 'row-project';
    trProj.dataset.project = projName;

    // Col 1: Chevron / Checkbox
    const tdExpandCheck = document.createElement('td');
    tdExpandCheck.className = 'col-expand-check';

    const cellWrapper = document.createElement('div');
    cellWrapper.className = 'checkbox-cell-wrapper';

    if (appState.rollupMode) {
      const label = document.createElement('label');
      label.className = 'checkbox-container';
      
      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.checked = allChecked;
      if (someChecked && !allChecked) {
        chk.classList.add('indeterminate');
      }
      
      chk.addEventListener('click', (e) => {
        e.stopPropagation(); // Don't trigger project expand/collapse
        toggleProjectSelection(projName, chk.checked);
      });

      const span = document.createElement('span');
      span.className = 'checkmark';
      label.appendChild(chk);
      label.appendChild(span);
      cellWrapper.appendChild(label);
    } else {
      const chevron = document.createElement('span');
      chevron.className = `chevron ${isExpanded ? 'expanded' : 'collapsed'}`;
      chevron.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>`;
      cellWrapper.appendChild(chevron);
    }

    tdExpandCheck.appendChild(cellWrapper);
    trProj.appendChild(tdExpandCheck);

    // Col 2: Name
    const tdName = document.createElement('td');
    tdName.className = 'col-name';
    tdName.innerHTML = `
      <div class="indent-cell">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#66bb6a" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>
        <span>${projName}</span>
        <span style="font-size: 11px; font-weight: 500; color: var(--text-muted); background: rgba(255,255,255,0.05); padding: 2px 6px; border-radius: 10px; margin-left: 4px;">${threads.length}</span>
      </div>
    `;
    trProj.appendChild(tdName);

    // Col 3-5: Sums
    const tdInput = document.createElement('td');
    tdInput.className = 'col-tokens';
    tdInput.textContent = formatNumber(sumInput);
    trProj.appendChild(tdInput);

    const tdCached = document.createElement('td');
    tdCached.className = 'col-tokens';
    tdCached.textContent = formatNumber(sumCached);
    trProj.appendChild(tdCached);

    const tdOutput = document.createElement('td');
    tdOutput.className = 'col-tokens';
    tdOutput.textContent = formatNumber(sumOutput);
    trProj.appendChild(tdOutput);

    // Click Project Row to Expand/Collapse
    trProj.addEventListener('click', () => {
      if (isExpanded) {
        appState.expandedProjects.delete(projName);
      } else {
        appState.expandedProjects.add(projName);
      }
      renderTable();
    });

    elements.tableBody.appendChild(trProj);

    // Render Threads if expanded
    if (isExpanded) {
      const showAll = appState.expandedLimits.has(projName);
      const limit = showAll ? threads.length : 5;
      const visibleThreads = threads.slice(0, limit);

      visibleThreads.forEach(t => {
        const trThread = document.createElement('tr');
        trThread.className = 'row-thread';

        // Col 1: Thread Checkbox
        const tdThreadCheck = document.createElement('td');
        tdThreadCheck.className = 'col-expand-check';

        if (appState.rollupMode) {
          const wrapper = document.createElement('div');
          wrapper.className = 'checkbox-cell-wrapper';
          
          const label = document.createElement('label');
          label.className = 'checkbox-container';
          
          const chk = document.createElement('input');
          chk.type = 'checkbox';
          chk.checked = appState.selectedThreads.has(t.id);
          
          chk.addEventListener('change', () => {
            toggleThreadSelection(t.id);
          });

          const span = document.createElement('span');
          span.className = 'checkmark';
          label.appendChild(chk);
          label.appendChild(span);
          wrapper.appendChild(label);
          tdThreadCheck.appendChild(wrapper);
        }

        trThread.appendChild(tdThreadCheck);

        // Col 2: Indented Name
        const tdThreadName = document.createElement('td');
        tdThreadName.className = 'col-name';
        
        const dateStr = formatDate(t.modified_at);
        tdThreadName.innerHTML = `
          <div class="indent-cell indent">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
            <span title="${t.title}">${t.title}</span>
            <span style="font-size: 11px; color: rgba(255,255,255,0.25); margin-left: auto; margin-right: 12px;">${dateStr}</span>
          </div>
        `;
        trThread.appendChild(tdThreadName);

        // Col 3-5: Metrics
        const tdTInput = document.createElement('td');
        tdTInput.className = 'col-tokens';
        tdTInput.textContent = formatNumber(t.input_tokens);
        trThread.appendChild(tdTInput);

        const tdTCached = document.createElement('td');
        tdTCached.className = 'col-tokens';
        tdTCached.textContent = formatNumber(t.cached_input_tokens);
        trThread.appendChild(tdTCached);

        const tdTOutput = document.createElement('td');
        tdTOutput.className = 'col-tokens';
        tdTOutput.textContent = formatNumber(t.output_tokens);
        trThread.appendChild(tdTOutput);

        elements.tableBody.appendChild(trThread);
      });

      // Show more link row if threads limit is exceeded
      if (threads.length > 5 && !showAll) {
        const trMore = document.createElement('tr');
        trMore.className = 'row-more';
        
        const tdMoreCheck = document.createElement('td');
        trMore.appendChild(tdMoreCheck);
        
        const tdMoreName = document.createElement('td');
        tdMoreName.className = 'col-name';
        tdMoreName.innerHTML = `
          <div class="indent-cell indent">
            <span>Show ${threads.length - 5} more threads...</span>
          </div>
        `;
        trMore.appendChild(tdMoreName);

        // empty metrics cells
        trMore.appendChild(document.createElement('td'));
        trMore.appendChild(document.createElement('td'));
        trMore.appendChild(document.createElement('td'));

        trMore.addEventListener('click', (e) => {
          e.stopPropagation();
          appState.expandedLimits.add(projName);
          renderTable();
        });

        elements.tableBody.appendChild(trMore);
      }
    }
  });
}

// Toggle project selection: checks/unchecks all threads under project
function toggleProjectSelection(projectName, checked) {
  const filtered = getFilteredSessions();
  const projectThreads = filtered.filter(t => t.projectName === projectName);
  
  projectThreads.forEach(t => {
    if (checked) {
      appState.selectedThreads.add(t.id);
    } else {
      appState.selectedThreads.delete(t.id);
    }
  });

  updateRollupButtonText();
  renderTable();
}

// Toggle individual thread selection
function toggleThreadSelection(threadId) {
  if (appState.selectedThreads.has(threadId)) {
    appState.selectedThreads.delete(threadId);
  } else {
    appState.selectedThreads.add(threadId);
  }

  updateRollupButtonText();
  renderTable();
}

// Update Roll-up button text and styling based on selection count
function updateRollupButtonText() {
  if (appState.selectedThreads.size === 0) {
    elements.btnRollup.innerHTML = `
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
      Cancel
    `;
    elements.btnRollup.className = 'btn btn-secondary';
  } else {
    elements.btnRollup.innerHTML = `
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
      Calculate (${appState.selectedThreads.size})
    `;
    elements.btnRollup.className = 'btn btn-primary';
  }
}

// Calculate and show rollup modal
function calculateAndShowRollup() {
  let rollupInputSum = 0;
  let rollupCachedSum = 0;
  let rollupOutputSum = 0;
  
  const selectedDetails = [];

  // Match selected thread IDs against all loaded sessions to calculate metrics
  appState.sessions.forEach(s => {
    if (appState.selectedThreads.has(s.id)) {
      rollupInputSum += s.input_tokens;
      rollupCachedSum += s.cached_input_tokens;
      rollupOutputSum += s.output_tokens;
      
      selectedDetails.push(s);
    }
  });

  const rollupTotalSum = rollupInputSum + rollupOutputSum;

  // Set modal texts
  elements.rollupSelectedCount.textContent = selectedDetails.length;
  elements.rollupInput.textContent = formatNumber(rollupInputSum);
  elements.rollupCached.textContent = formatNumber(rollupCachedSum);
  elements.rollupOutput.textContent = formatNumber(rollupOutputSum);
  elements.rollupTotal.textContent = formatNumber(rollupTotalSum);

  // Render breakdown details list
  elements.rollupBreakdownList.innerHTML = '';
  selectedDetails.sort((a, b) => b.modified_at - a.modified_at);

  selectedDetails.forEach(s => {
    const row = document.createElement('div');
    row.className = 'details-row';
    
    const tokensFormatted = formatNumber(s.input_tokens + s.output_tokens);
    row.innerHTML = `
      <span class="details-row-name" title="${s.projectName} > ${s.title}">${s.projectName} &gt; ${s.title}</span>
      <span class="details-row-tokens">${tokensFormatted} tokens</span>
    `;
    elements.rollupBreakdownList.appendChild(row);
  });

  // Open rollup modal
  elements.rollupModal.classList.remove('hidden');
}

// Helpers
function formatNumber(num) {
  return num.toLocaleString();
}

function formatDate(timestamp) {
  const d = new Date(timestamp);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hours = String(d.getHours()).padStart(2, '0');
  const minutes = String(d.getMinutes()).padStart(2, '0');
  return `${year}-${month}-${day} ${hours}:${minutes}`;
}

// Boot application
document.addEventListener('DOMContentLoaded', init);
