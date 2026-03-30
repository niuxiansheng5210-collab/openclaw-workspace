/**
 * NullClaw detector — checks project-local init marker and state file.
 */
const path = require('path');
const BaseDetector = require('./base');
const { expandHome, fileExists } = require('../utils');

class NullClawDetector extends BaseDetector {
  _isInstalled(result) {
    // Also check project-local .nullclaw marker
    const localMarker = this.checks.localMarker;
    if (localMarker && fileExists(path.join(process.cwd(), localMarker))) {
      return true;
    }
    return super._isInstalled(result);
  }

  _detectAdditional(result) {
    super._detectAdditional(result);
    const root = expandHome(result.rootDir);

    if (this.checks.stateFile) {
      result.additional.hasStateFile = fileExists(path.join(root, this.checks.stateFile));
    }
    // Check project-local config
    const localMarker = this.checks.localMarker;
    if (localMarker) {
      result.additional.hasLocalProject = fileExists(path.join(process.cwd(), localMarker));
    }
  }
}

module.exports = NullClawDetector;
