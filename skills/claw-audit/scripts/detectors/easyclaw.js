/**
 * EasyClaw detector — checks macOS app, Windows paths, managed OpenClaw, templates.
 */
const path = require('path');
const BaseDetector = require('./base');
const { expandHome, dirExists, listDir, fileExists } = require('../utils');

class EasyClawDetector extends BaseDetector {
  _isInstalled(result) {
    if (super._isInstalled(result)) return true;
    // Check macOS .app bundle
    if (this.checks.macOSApp && dirExists(this.checks.macOSApp)) return true;
    // Check Windows paths
    const winPaths = this.checks.windowsPaths || [];
    for (const p of winPaths) {
      const expanded = p.replace(/%([^%]+)%/g, (_, k) => process.env[k] || '');
      if (dirExists(expanded)) return true;
    }
    return false;
  }

  _detectAdditional(result) {
    super._detectAdditional(result);
    const root = expandHome(result.rootDir);

    // macOS app check
    if (this.checks.macOSApp) {
      result.additional.macOSApp = {
        path: this.checks.macOSApp,
        installed: dirExists(this.checks.macOSApp)
      };
    }

    // Managed OpenClaw
    if (this.checks.managedOpenClaw) {
      const managedPath = expandHome(this.checks.managedOpenClaw);
      result.additional.managedOpenClaw = {
        rootDir: managedPath,
        exists: dirExists(managedPath)
      };
    }

    // Templates
    if (this.checks.templatesDir) {
      const tplPath = path.join(root, this.checks.templatesDir);
      result.additional.hasTemplatesDir = dirExists(tplPath);
      if (result.additional.hasTemplatesDir) {
        result.additional.installedTemplates = listDir(tplPath)
          .filter(e => dirExists(path.join(tplPath, e)));
      }
    }

    // Pull role files from managed OpenClaw workspace if EasyClaw itself has none
    if (result.roleFiles.length === 0 && this.checks.managedOpenClaw) {
      const wsDir = expandHome(result.workspaceDir);
      if (dirExists(wsDir)) {
        const openclawRoles = ['SOUL.md', 'USER.md', 'AGENTS.md', 'IDENTITY.md',
                               'TOOLS.md', 'HEARTBEAT.md', 'MEMORY.md'];
        const { scanRoleFiles } = require('../utils');
        result.roleFiles = scanRoleFiles(wsDir, openclawRoles);
      }
    }
  }
}

module.exports = EasyClawDetector;
