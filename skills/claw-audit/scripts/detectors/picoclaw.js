/**
 * PicoClaw detector — checks workspace subdirs (sessions, memory, state, cron, skills).
 */
const path = require('path');
const BaseDetector = require('./base');
const { expandHome, dirExists } = require('../utils');

class PicoClawDetector extends BaseDetector {
  _detectAdditional(result) {
    super._detectAdditional(result);
    const root = expandHome(result.rootDir);
    const wdirs = this.checks.workspaceDirs || [];

    const structure = {};
    for (const d of wdirs) {
      structure[d] = dirExists(path.join(root, d));
    }
    result.additional.workspaceStructure = structure;

    if (this.checks.skillDir) {
      const skillPath = path.join(root, this.checks.skillDir);
      result.additional.skillSystem = {
        directory: skillPath,
        exists: dirExists(skillPath)
      };
    }
    if (this.checks.cronDir) {
      const cronPath = path.join(root, this.checks.cronDir);
      result.additional.cronSystem = {
        directory: cronPath,
        exists: dirExists(cronPath)
      };
    }
    // Document env var overrides from config
    if (Object.keys(this.envOverrides).length > 0) {
      result.additional.envVars = {};
      for (const [envVar, field] of Object.entries(this.envOverrides)) {
        result.additional.envVars[envVar] = `Override ${field}`;
      }
    }
  }
}

module.exports = PicoClawDetector;
