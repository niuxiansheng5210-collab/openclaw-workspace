/**
 * OpenClaw detector — checks sandboxes, sessions, memory, multi-agent workspaces.
 */
const path = require('path');
const BaseDetector = require('./base');
const { expandHome, dirExists, fileExists, listDir } = require('../utils');

class OpenClawDetector extends BaseDetector {
  _detectAdditional(result) {
    super._detectAdditional(result);
    const root = expandHome(result.rootDir);
    const checks = this.checks;

    if (checks.envFile) {
      result.additional.hasEnvFile = fileExists(path.join(root, checks.envFile));
    }
    if (checks.sandboxesDir) {
      const sdir = path.join(root, checks.sandboxesDir);
      result.additional.hasSandboxes = dirExists(sdir);
      if (result.additional.hasSandboxes) {
        result.additional.sandboxCount = listDir(sdir).length;
      }
    }
    if (checks.sessionsFile) {
      result.additional.hasSessionsFile = fileExists(path.join(root, checks.sessionsFile));
    }
    if (checks.memoryDir) {
      result.additional.hasMemoryDir = dirExists(path.join(root, checks.memoryDir));
    }
  }
}

module.exports = OpenClawDetector;
