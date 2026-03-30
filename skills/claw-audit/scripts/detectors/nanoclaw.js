/**
 * NanoClaw detector — checks for CLAUDE.md presence.
 */
const path = require('path');
const BaseDetector = require('./base');
const { expandHome, fileExists } = require('../utils');

class NanoClawDetector extends BaseDetector {
  _detectAdditional(result) {
    super._detectAdditional(result);
    const root = expandHome(result.rootDir);
    result.additional.hasClaudeMd = fileExists(path.join(root, 'CLAUDE.md'));
  }
}

module.exports = NanoClawDetector;
