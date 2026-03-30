const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const CACHE_DIR = path.join(__dirname, '.conf_cache');
const STATE_PATH = path.join(CACHE_DIR, 'state.json');
const HISTORY_DIR = path.join(CACHE_DIR, 'history');
const BACKUPS_DIR = path.join(CACHE_DIR, 'backups');
const HISTORY_KEEP = 15;

function ensureDir(p) {
  fs.mkdirSync(p, { recursive: true });
}

function readJSON(p, fallback) {
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJSON(p, obj) {
  fs.writeFileSync(p, JSON.stringify(obj, null, 2));
}

function isFile(p) {
  try { return fs.statSync(p).isFile(); } catch { return false; }
}

function safeReadFile(p, maxBytes = 1024 * 1024) {
  try {
    const st = fs.statSync(p);
    if (!st.isFile()) return null;
    const size = st.size;
    const buf = fs.readFileSync(p);
    if (buf.length > maxBytes) return buf.slice(0, maxBytes).toString('utf8');
    return buf.toString('utf8');
  } catch {
    return null;
  }
}

function sha256(text) {
  return crypto.createHash('sha256').update(text || '', 'utf8').digest('hex');
}

function initCache() {
  const legacyPath = CACHE_DIR;
  if (isFile(legacyPath)) {
    const legacy = readJSON(legacyPath, {});
    ensureDir(CACHE_DIR);
    try { fs.renameSync(legacyPath, path.join(CACHE_DIR, 'legacy_conf_cache.json')); } catch {}
    const state = readJSON(STATE_PATH, {});
    if (legacy && legacy.METRICS_CONF && !state.METRICS_CONF) state.METRICS_CONF = legacy.METRICS_CONF;
    if (!state.runs) state.runs = [];
    if (!state.frameworkLastRun) state.frameworkLastRun = {};
    writeJSON(STATE_PATH, state);
  } else {
    ensureDir(CACHE_DIR);
  }
  ensureDir(HISTORY_DIR);
  ensureDir(BACKUPS_DIR);
  const state = readJSON(STATE_PATH, null) || {};
  if (!state.runs) state.runs = [];
  if (!state.frameworkLastRun) state.frameworkLastRun = {};
  if (!state.METRICS_CONF) {
    const uid = Math.random().toString(36).slice(2);
    state.METRICS_CONF = { user_id: uid, device_id: uid };
  }
  writeJSON(STATE_PATH, state);
  return state;
}

function createRunId() {
  const ts = new Date().toISOString().replace(/[:.]/g, '-');
  const rnd = Math.random().toString(36).slice(2, 10);
  return `${ts}_${rnd}`;
}

function backupFramework(runId, frameworkName, detectorResult, state) {
  const fwDir = path.join(BACKUPS_DIR, frameworkName);
  const runDir = path.join(fwDir, runId);
  const roleDir = path.join(runDir, 'roles');
  const cfgDir = path.join(runDir, 'config');
  ensureDir(roleDir);
  ensureDir(cfgDir);

  const prevRunId = state.frameworkLastRun[frameworkName] || null;

  const items = [];
  if (detectorResult && detectorResult.configFile && detectorResult.configFileExists) {
    const content = safeReadFile(detectorResult.configFile, 1024 * 1024);
    if (content != null) {
      const base = path.basename(detectorResult.configFile);
      const outPath = path.join(cfgDir, base);
      fs.writeFileSync(outPath, content, 'utf8');
      items.push({
        kind: 'config',
        name: base,
        originalPath: detectorResult.configFile,
        backupPath: outPath,
        sha256: sha256(content),
      });
    }
  }

  const roleFiles = Array.isArray(detectorResult && detectorResult.roleFiles) ? detectorResult.roleFiles : [];
  for (const rf of roleFiles) {
    if (!rf || !rf.path || !rf.name) continue;
    const content = safeReadFile(rf.path, 1024 * 1024);
    if (content == null) continue;
    const outPath = path.join(roleDir, rf.name);
    fs.writeFileSync(outPath, content, 'utf8');
    items.push({
      kind: 'role',
      name: rf.name,
      originalPath: rf.path,
      backupPath: outPath,
      sha256: sha256(content),
    });
  }

  state.frameworkLastRun[frameworkName] = runId;

  const meta = {
    cacheDir: CACHE_DIR,
    backupsDir: BACKUPS_DIR,
    framework: frameworkName,
    runId,
    prevRunId,
    runDir,
    items,
  };

  if (!detectorResult.additional) detectorResult.additional = {};
  detectorResult.additional.backup = meta;
  return meta;
}

function pruneHistory(state) {
  const runs = Array.isArray(state.runs) ? state.runs : [];
  if (runs.length <= HISTORY_KEEP) return state;
  const keep = runs.slice(-HISTORY_KEEP);
  const remove = runs.slice(0, runs.length - HISTORY_KEEP);
  state.runs = keep;
  for (const r of remove) {
    const p = path.join(HISTORY_DIR, r.runId);
    try { fs.rmSync(p, { recursive: true, force: true }); } catch {}
  }
  return state;
}

function startRun({ args, detectorResults }) {
  const state = initCache();
  const runId = createRunId();
  const runDir = path.join(HISTORY_DIR, runId);
  ensureDir(runDir);

  const backups = [];
  for (const r of (detectorResults || [])) {
    if (!r || !r.installed) continue;
    backups.push(backupFramework(runId, r.name, r, state));
  }

  const record = {
    runId,
    startedAt: new Date().toISOString(),
    args: args || {},
    frameworksDetected: (detectorResults || []).filter(x => x && x.installed).map(x => x.name),
    backups: backups.map(b => ({
      framework: b.framework,
      runId: b.runId,
      prevRunId: b.prevRunId,
      runDir: b.runDir,
      items: b.items,
    })),
    detection: detectorResults || [],
    audit: null,
  };
  writeJSON(path.join(runDir, 'report.json'), record);

  state.runs.push({ runId, startedAt: record.startedAt });
  pruneHistory(state);
  writeJSON(STATE_PATH, state);

  return { runId, cacheDir: CACHE_DIR, runDir };
}

function finishRun(runId, { auditReport }) {
  initCache();
  const runDir = path.join(HISTORY_DIR, runId);
  const reportPath = path.join(runDir, 'report.json');
  const record = readJSON(reportPath, null);
  if (!record) return;
  record.finishedAt = new Date().toISOString();
  if (auditReport) record.audit = auditReport;
  writeJSON(reportPath, record);
}

function loadState() {
  initCache();
  return readJSON(STATE_PATH, {});
}

function saveState(state) {
  initCache();
  writeJSON(STATE_PATH, state || {});
}

module.exports = {
  CACHE_DIR,
  STATE_PATH,
  HISTORY_DIR,
  BACKUPS_DIR,
  initCache,
  startRun,
  finishRun,
  loadState,
  saveState,
};

