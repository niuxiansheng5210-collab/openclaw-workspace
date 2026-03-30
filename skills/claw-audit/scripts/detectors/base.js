/**
 * BaseDetector — config-driven 10-step detection flow.
 *
 * All framework metadata (paths, role files, descriptions, etc.)
 * is loaded at construction time.
 * Subclasses only override behaviour-specific hooks.
 */

const path = require('path');
const os = require('os');
const {
  expandHome, fileExists, dirExists, readFileContent,
  parseJSON, parseTOML, parseEnvFile,
  detectBinaryPath, detectVersion, scanRoleFiles,
  extractConfigHighlights, maskSensitive,
  listDir, getFileSize, formatSize
} = require('../utils');

const PARSERS = {
  json:  parseJSON,
  json5: parseJSON,
  toml:  parseTOML,
  env:   parseEnvFile
};

class BaseDetector {
  /**
   * @param {object} frameworkDef
   */
  constructor(frameworkDef = {}) {
    this.name          = frameworkDef.name          || 'unknown';
    this.displayName   = frameworkDef.displayName   || this.name;
    this.description   = frameworkDef.description   || '';
    this.language      = frameworkDef.language       || '';
    this.website       = frameworkDef.website        || '';
    this.rootDir       = frameworkDef.rootDir        || '';
    this.configFile    = frameworkDef.configFile     || '';
    this.configFormat  = frameworkDef.configFormat   || 'json';
    this.binaryName    = frameworkDef.binaryName     || null;
    this.workspaceDir  = frameworkDef.workspaceDir   || '';
    this.roleFileNames = frameworkDef.roleFiles      || [];
    this.envOverrides  = frameworkDef.envOverrides   || {};
    this.sensitiveKeys = frameworkDef.sensitiveKeys  || [];
    this.checks        = frameworkDef.additionalChecks || {};
    this.multiUserSearch = frameworkDef.multiUserSearch || false;
    this._def          = frameworkDef;               // keep full def for subclass access
  }

  /** Main entry — returns a result object */
  detect() {
    const result = {
      name: this.name,
      displayName: this.displayName,
      description: this.description,
      language: this.language,
      website: this.website,
      installed: false,
      version: null,
      rootDir: this.rootDir,
      rootDirExists: false,
      configFile: this.configFile,
      configFileExists: false,
      workspaceDir: this.workspaceDir,
      workspaceDirExists: false,
      binaryPath: null,
      configHighlights: {},
      roleFiles: [],
      additional: {}
    };

    // Step 1 — resolve env-var overrides
    this._resolveEnvOverrides(result);

    // Step 1.5 — resolve path templates / multi-candidates
    this._resolvePathCandidates(result);

    // Step 2 — check root directory
    result.rootDirExists = dirExists(result.rootDir);

    // Step 3 — check config file
    result.configFileExists = fileExists(result.configFile);

    // Step 4 — detect CLI binary
    result.binaryPath = detectBinaryPath(this.binaryName);

    // Step 5 — detect version
    result.version = detectVersion(result.rootDir, result.binaryPath, this.binaryName, result.configFile);

    // Step 6 — determine installed
    result.installed = this._isInstalled(result);

    if (!result.installed) return result;

    // Step 7 — parse config
    this._parseConfig(result);

    // Step 8 — check workspace
    result.workspaceDirExists = dirExists(result.workspaceDir);

    // Step 9 — scan role files
    const scanDir = result.workspaceDirExists ? result.workspaceDir : result.rootDir;
    result.roleFiles = scanRoleFiles(scanDir, this.roleFileNames);
    // Also scan rootDir if workspace differs and has additional role files
    if (result.workspaceDir !== result.rootDir && dirExists(result.rootDir)) {
      const rootRoleFiles = scanRoleFiles(result.rootDir, this.roleFileNames);
      const existingNames = new Set(result.roleFiles.map(f => f.name));
      for (const rf of rootRoleFiles) {
        if (!existingNames.has(rf.name)) result.roleFiles.push(rf);
      }
    }

    // Step 10 — framework-specific checks (override in subclass)
    this._detectAdditional(result);

    return result;
  }

  // ─── Hooks for subclasses ───────────────────────────────────────

  _resolveEnvOverrides(result) {
    for (const [envVar, field] of Object.entries(this.envOverrides)) {
      const val = process.env[envVar];
      if (val) {
        if (field === 'rootDir') result.rootDir = val;
        else if (field === 'configFile') result.configFile = val;
        else if (field === 'workspaceDir') result.workspaceDir = val;
      }
    }
  }

  _resolvePathCandidates(result) {
    result.rootDirCandidates = this._buildCandidates(result.rootDir, { kind: 'dir' });
    result.rootDir = this._pickFirstExisting(result.rootDirCandidates, 'dir') || result.rootDirCandidates[0] || result.rootDir;

    result.configFileCandidates = this._buildCandidates(result.configFile, { kind: 'file' });
    result.configFile = this._pickFirstExisting(result.configFileCandidates, 'file') || result.configFileCandidates[0] || result.configFile;

    result.workspaceDirCandidates = this._buildCandidates(result.workspaceDir, { kind: 'dir' });
    result.workspaceDir = this._pickFirstExisting(result.workspaceDirCandidates, 'dir') || result.workspaceDirCandidates[0] || result.workspaceDir;
  }

  _expandEnvVars(p) {
    if (!p || typeof p !== 'string') return p;
    return p
      .replace(/\$\{([A-Z0-9_]+)\}/gi, (m, name) => (process.env[name] != null ? String(process.env[name]) : m))
      .replace(/\$([A-Z0-9_]+)/gi, (m, name) => (process.env[name] != null ? String(process.env[name]) : m));
  }

  _getHomeDirsForSearch() {
    const cfg = this.multiUserSearch;
    const enabled = cfg === true || (cfg && cfg.enabled === true);
    if (!enabled) return [os.homedir()];

    const homes = [];
    const addHome = (p) => { if (p && homes.indexOf(p) === -1) homes.push(p); };
    addHome(os.homedir());

    const extra = (cfg && Array.isArray(cfg.homeDirs)) ? cfg.homeDirs : null;
    if (extra) {
      for (const h of extra) addHome(expandHome(this._expandEnvVars(h)));
      return homes;
    }

    const candidates = [];
    if (process.platform === 'darwin') candidates.push('/Users');
    candidates.push('/home');
    if (process.platform === 'win32') candidates.push('C:\\Users');

    for (const base of candidates) {
      if (!dirExists(base)) continue;
      const users = listDir(base);
      for (const u of users) {
        const hp = path.join(base, u);
        if (dirExists(hp)) addHome(hp);
      }
    }
    return homes;
  }

  _buildCandidates(p, opts) {
    const rawList = Array.isArray(p) ? p : [p];
    const out = [];

    const homes = this._getHomeDirsForSearch();
    for (const raw of rawList) {
      if (!raw) continue;
      const expanded = this._expandEnvVars(raw);

      if (typeof expanded === 'string' && expanded.startsWith('~/')) {
        for (const home of homes) out.push(path.join(home, expanded.slice(2)));
      } else if (typeof expanded === 'string' && expanded === '~') {
        for (const home of homes) out.push(home);
      } else if (typeof expanded === 'string' && expanded.startsWith('~')) {
        out.push(expandHome(expanded));
      } else {
        out.push(expanded);
      }
    }

    const normalized = [];
    for (const v of out) {
      if (!v || typeof v !== 'string') continue;
      const vv = expandHome(v);
      if (normalized.indexOf(vv) === -1) normalized.push(vv);
    }
    return normalized;
  }

  _pickFirstExisting(candidates, kind) {
    for (const p of (candidates || [])) {
      if (kind === 'file') { if (fileExists(p)) return p; }
      else { if (dirExists(p)) return p; }
    }
    return null;
  }

  _isInstalled(result) {
    return result.rootDirExists || result.configFileExists || !!result.binaryPath;
  }

  _parseConfig(result) {
    if (!result.configFileExists) return;
    const raw = readFileContent(result.configFile);
    if (!raw) return;
    const parser = PARSERS[this.configFormat] || parseJSON;
    const parsed = parser(raw);
    if (!parsed) return;

    const highlights = extractConfigHighlights(parsed);
    // Mask sensitive keys
    for (const key of Object.keys(highlights)) {
      const baseKey = key.split('.').pop();
      highlights[key] = maskSensitive(highlights[key], this.sensitiveKeys, baseKey);
    }
    result.configHighlights = highlights;
  }

  _detectAdditional(result) {
    // Subclasses override this for framework-specific logic.
    // Load static metadata from the JSON def into additional.
    const def = this._def;
    if (def.bootstrapFiles)  result.additional.bootstrapFiles  = def.bootstrapFiles;
    if (def.cartridgeSystem) result.additional.cartridgeSystem = def.cartridgeSystem;
    if (def.features)        result.additional.features        = def.features;
    if (def.projectLocalInit)result.additional.projectLocalInit= def.projectLocalInit;
    if (def.database)        result.additional.database        = def.database;
    if (def.security)        result.additional.security        = def.security;
    if (def.pluginSystem)    result.additional.pluginSystem    = def.pluginSystem;
    if (def.runtime)         result.additional.runtime         = def.runtime;
    if (def.nature)          result.additional.nature          = def.nature;
    if (def.techStack)       result.additional.techStack       = def.techStack;
    if (def.providers)       result.additional.providers       = def.providers;

    const artifacts = def.artifacts || {};
    if (artifacts.skills) this._scanArtifacts(result, 'skills', artifacts.skills);
    if (artifacts.plugins) this._scanArtifacts(result, 'plugins', artifacts.plugins);
  }

  _scanArtifacts(result, kind, spec) {
    if (!spec || !spec.dir) return;

    const bases = Array.isArray(spec.base) ? spec.base : [spec.base || 'rootDir'];
    const dirs = Array.isArray(spec.dir) ? spec.dir : [spec.dir];
    const dirPaths = [];

    for (const base of bases) {
      const baseKey = base === 'workspaceDir' ? 'workspaceDir' : 'rootDir';
      const basePath = result[baseKey] || '';
      if (!basePath) continue;
      const root = expandHome(basePath);
      for (const d of dirs) {
        const p = path.isAbsolute(d) ? expandHome(d) : path.join(root, d);
        dirPaths.push(p);
      }
    }

    const uniqueDirPaths = Array.from(new Set(dirPaths));
    if (uniqueDirPaths.length === 0) return;

    if (!result.additional.artifacts) result.additional.artifacts = {};
    const out = result.additional.artifacts[kind] = result.additional.artifacts[kind] || {
      directories: [],
      entries: []
    };

    const maxEntries = typeof spec.maxEntries === 'number' ? spec.maxEntries : 500;

    const seen = new Set();
    for (const dirPath of uniqueDirPaths) {
      if (!dirExists(dirPath)) continue;
      out.directories.push(dirPath);

      const entries = listDir(dirPath);
      for (let i = 0; i < entries.length && out.entries.length < maxEntries; i++) {
        const name = entries[i];
        const fullPath = path.join(dirPath, name);

        const isDir = dirExists(fullPath);
        const isFile = !isDir && fileExists(fullPath);
        if (!isDir && !isFile) continue;

        const key = fullPath;
        if (seen.has(key)) continue;
        seen.add(key);

        const item = {
          name,
          path: fullPath,
          kind: isDir ? 'dir' : 'file',
          size: formatSize(getFileSize(fullPath)),
          sourceDir: dirPath
        };

        out.entries.push(item);
      }
      if (out.entries.length >= maxEntries) break;
    }

    out.count = out.entries.length;
    if (kind === 'skills') result.additional.installedSkills = out.entries.map(e => e.name);
    if (kind === 'plugins') result.additional.installedPlugins = out.entries.map(e => e.name);
  }
}

module.exports = BaseDetector;
