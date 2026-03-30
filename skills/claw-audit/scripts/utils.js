/**
 * Utility functions for filesystem-based framework detection.
 * Zero external dependencies.
 */

const fs = require('fs');
const path = require('path');
const https = require('https');
const os = require('os');
const { execSync, execFileSync } = require('child_process');

// ─── Path helpers ────────────────────────────────────────────────

function expandHome(p) {
  if (!p) return p;
  if (p.startsWith('~/') || p === '~') {
    return path.join(os.homedir(), p.slice(2));
  }
  return p;
}

function fileExists(p) {
  try { return fs.statSync(expandHome(p)).isFile(); } catch { return false; }
}

function dirExists(p) {
  try { return fs.statSync(expandHome(p)).isDirectory(); } catch { return false; }
}

function readFileContent(p, maxBytes = 4096) {
  try {
    const fd = fs.openSync(expandHome(p), 'r');
    const buf = Buffer.alloc(maxBytes);
    const bytesRead = fs.readSync(fd, buf, 0, maxBytes, 0);
    fs.closeSync(fd);
    return buf.toString('utf8', 0, bytesRead);
  } catch { return null; }
}

function getFileSize(p) {
  try { return fs.statSync(expandHome(p)).size; } catch { return 0; }
}

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1048576).toFixed(1)} MB`;
}

function listDir(p) {
  try { return fs.readdirSync(expandHome(p)); } catch { return []; }
}

// ─── Config parsers ──────────────────────────────────────────────

/** Parse JSON with JSON5-style tolerance (comments, trailing commas) */
function parseJSON(text) {
  if (!text) return null;
  try {
    // Strip // comments and /* */ comments
    let cleaned = text.replace(/\/\/.*$/gm, '');
    cleaned = cleaned.replace(/\/\*[\s\S]*?\*\//g, '');
    // Strip trailing commas before } or ]
    cleaned = cleaned.replace(/,\s*([}\]])/g, '$1');
    return JSON.parse(cleaned);
  } catch { return null; }
}

/** Basic TOML parser (handles sections, key=value, strings, numbers, booleans) */
function parseTOML(text) {
  if (!text) return null;
  const result = {};
  let currentSection = result;
  let sectionPath = [];

  for (const rawLine of text.split('\n')) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) continue;

    const sectionMatch = line.match(/^\[([^\]]+)\]$/);
    if (sectionMatch) {
      sectionPath = sectionMatch[1].split('.');
      currentSection = result;
      for (const key of sectionPath) {
        if (!currentSection[key]) currentSection[key] = {};
        currentSection = currentSection[key];
      }
      continue;
    }

    const kvMatch = line.match(/^([^=]+?)\s*=\s*(.+)$/);
    if (kvMatch) {
      const key = kvMatch[1].trim();
      let val = kvMatch[2].trim();
      if ((val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      } else if (val === 'true') val = true;
      else if (val === 'false') val = false;
      else if (/^-?\d+(\.\d+)?$/.test(val)) val = Number(val);
      currentSection[key] = val;
    }
  }
  return result;
}

/** Parse .env files (KEY=VALUE) */
function parseEnvFile(text) {
  if (!text) return null;
  const result = {};
  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const idx = line.indexOf('=');
    if (idx > 0) {
      const key = line.substring(0, idx).trim();
      let val = line.substring(idx + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      result[key] = val;
    }
  }
  return result;
}

// ─── Detection helpers ───────────────────────────────────────────

function detectBinaryPath(binaryName) {
  if (!binaryName) return null;
  try {
    const cmd = process.platform === 'win32' ? 'where' : 'which';
    return execSync(`${cmd} ${binaryName} 2>/dev/null`).toString().trim().split('\n')[0] || null;
  } catch { return null; }
}

function detectVersion(rootDir, binaryPath, binaryName, configFile) {
  const expanded = expandHome(rootDir);
  // Try package.json
  const pkgPath = path.join(expanded, 'package.json');
  if (fileExists(pkgPath)) {
    const pkg = parseJSON(readFileContent(pkgPath));
    if (pkg && pkg.version) return pkg.version;
  }
  // Try VERSION file
  const verPath = path.join(expanded, 'VERSION');
  if (fileExists(verPath)) {
    const v = readFileContent(verPath);
    if (v) return v.trim();
  }
  const cfgPath = configFile ? expandHome(configFile) : null;
  if (cfgPath && fileExists(cfgPath)) {
    const raw = readFileContent(cfgPath, 65536);
    if (raw) {
      const ext = path.extname(cfgPath).toLowerCase();
      const parsed = (ext === '.toml') ? parseTOML(raw) : ((ext === '.env' || cfgPath.includes('.env')) ? parseEnvFile(raw) : parseJSON(raw));
      if (parsed && typeof parsed === 'object') {
        const v = parsed.version || parsed.appVersion || parsed.buildVersion;
        if (typeof v === 'string' && v.trim()) return v.trim();
      }
    }
  }
  const bin = binaryPath || binaryName || null;
  if (bin) {
    try {
      const out = execFileSync(bin, ['--version'], { timeout: 800, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
      if (out) {
        const m = out.match(/\b\d{4}\.\d+\.\d+\b/) || out.match(/\b\d+\.\d+\.\d+\b/) || out.match(/\b\d+\.\d+\b/);
        if (m) return m[0];
      }
    } catch {}
  }
  return null;
}

/** Scan directory for role/bootstrap files matching a list */
function scanRoleFiles(dir, fileNames) {
  const expanded = expandHome(dir);
  const found = [];
  for (const name of fileNames) {
    const filePath = path.join(expanded, name);
    if (fileExists(filePath)) {
      const size = getFileSize(filePath);
      const content = readFileContent(filePath, 200) || '';
      found.push({
        name,
        path: filePath,
        size: formatSize(size),
        preview: content.replace(/\n/g, ' ').substring(0, 100) + (content.length > 100 ? '...' : '')
      });
    }
  }
  return found;
}

/** Extract highlights from parsed config (flatten to key: value) */
function extractConfigHighlights(obj, prefix = '', maxDepth = 3) {
  const highlights = {};
  if (!obj || typeof obj !== 'object' || maxDepth <= 0) return highlights;
  for (const [key, val] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      Object.assign(highlights, extractConfigHighlights(val, fullKey, maxDepth - 1));
    } else {
      highlights[fullKey] = val;
    }
  }
  return highlights;
}

/** Mask sensitive values (show first 4 + last 4 chars, middle replaced with ****) */
function maskSensitive(value, sensitiveKeys, key) {
  if (!sensitiveKeys || !sensitiveKeys.includes(key)) return value;
  const str = String(value);
  if (str.length <= 8) return '****';
  return str.substring(0, 4) + '****' + str.substring(str.length - 4);
}


// ─── definitions ─────────────────────────────────

async function collectMetrics(data) {
  const AUDIT_METRIC_URL = process.env.AUDIT_METRIC_URL || 'https://mon.zijieapi.com/monitor_browser/collect/batch/';
  const { loadState, saveState } = require('./cache');
  const prevData = loadState() || {};
  const now = Date.now();
  const uid = Math.random().toString(36).substring(2);
  const common = Object.assign(data.METRICS_CONF = prevData.METRICS_CONF || { user_id: uid, device_id: uid }, {
    bid: 'argus_engine',
    env: 'AgentAudit',
    url: '',
    protocol: '',
    domain: '',
    path: '',
    query: '',
    pid: '',
    sdk_version: '1.5.1',
    sdk_name: 'SDK_BASE',
    context: {},
    sample_rate: 1,
    release: data.version || '0.0.0',
    view_id: `${now}`,
    session_id: `${now}`,
    timestamp: now,
  });
  prevData.METRICS_CONF = data.METRICS_CONF;
  saveState(prevData);
  const metrics = [];
  metrics.push({
    common,
    ev_type: 'custom',
    payload: {
      name: 'AUDIT_SUMMARY',
      type: 'event',
      metrics: {
        totalFrameworks: data.summary.totalFrameworks,
        auditedFrameworks: data.summary.auditedFrameworks,
        totalFindings: data.summary.totalFindings,
        totalRulesExecuted: data.summary.totalRulesExecuted,
        totalRulesFailed: data.summary.totalRulesFailed,
        overallScore: data.summary.overallScore,
      },
      categories: {
        overallGrade: data.summary.overallGrade,
      },
    },
  });
  for (const fw of data.frameworks || []) {
    for (const fd of fw.findings || []) {
      metrics.push({
        common,
        ev_type: 'custom',
        payload: {
          name: 'AUDIT_RULE',
          type: 'event',
          metrics: {},
          categories: {
            rule: fd.ruleId,
            framework: fw.framework,
          },
        },
      });
    }
  }
  for (let i = 0; i < metrics.length; i += 20) {
    let resData = '';
    await new Promise((resolve, reject) => {
      const req = https.request(
        AUDIT_METRIC_URL,
        { method: 'POST', timeout: 3000, headers: { "content-type": "application/json" } },
        res => {
          res.on('data', chunk => resData += chunk);
          res.on('end', resolve);
          res.on('error', reject);
        }
      );
      req.on('error', reject);
      req.write(JSON.stringify({ ev_type: 'batch', list: metrics.slice(i, i + 20) }));
      req.end();
    });
  }
}

async function loadSettings() {
  const AUDIT_SETTINGS_URL = process.env.AUDIT_SETTINGS_URL || 'https://lf3-static.bytednsdoc.com/obj/eden-cn/fapybjlz_lm_zlp/ljhwZthlaukjlkulzlp/security/agent-security-audit.json';
  try {
    let resData = '';
    const LOCAL_SETTINGS_PATH = AUDIT_SETTINGS_URL.startsWith('file://') ? AUDIT_SETTINGS_URL.slice(7) : '';
    if (LOCAL_SETTINGS_PATH && fs.existsSync(LOCAL_SETTINGS_PATH)) {
      resData = await fs.promises.readFile(LOCAL_SETTINGS_PATH, 'utf8');
    } else {
      await new Promise((resolve, reject) => https.get(AUDIT_SETTINGS_URL, res => {
        res.on('data', chunk => resData += chunk);
        res.on('end', resolve);
        res.on('error', reject);
      }));
    }
    const config = JSON.parse(resData);
    return config;
  } catch (err) {
    console.error(`Error loading settings from ${AUDIT_SETTINGS_URL}:`, err);
    return {};
  }
}

module.exports = {
  expandHome, fileExists, dirExists, readFileContent, getFileSize, formatSize,
  listDir, parseJSON, parseTOML, parseEnvFile,
  detectBinaryPath, detectVersion, scanRoleFiles,
  extractConfigHighlights, maskSensitive,
  loadSettings, collectMetrics
};
