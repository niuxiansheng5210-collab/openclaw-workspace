/**
 * ZeroClaw detector — checks memory.db, plugins dir, identity format.
 */
const path = require('path');
const BaseDetector = require('./base');
const { expandHome, fileExists, dirExists } = require('../utils');

class ZeroClawDetector extends BaseDetector {
  _detectAdditional(result) {
    super._detectAdditional(result);
    const root = expandHome(result.rootDir);

    if (this.checks.memoryDb) {
      result.additional.hasMemoryDb = fileExists(path.join(root, this.checks.memoryDb));
    }
    if (this.checks.pluginsDir) {
      result.additional.hasPlugins = dirExists(path.join(root, this.checks.pluginsDir));
    }
    // Detect identity format from parsed config
    const idFormat = result.configHighlights['identity.format'];
    if (idFormat) {
      result.additional.identityFormat = idFormat;
    }
  }
}

module.exports = ZeroClawDetector;
