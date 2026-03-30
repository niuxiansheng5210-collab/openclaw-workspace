/**
 * IronClaw detector — masks sensitive .env values, checks migrations dir.
 */
const path = require('path');
const BaseDetector = require('./base');
const { expandHome, dirExists } = require('../utils');

class IronClawDetector extends BaseDetector {
  _detectAdditional(result) {
    super._detectAdditional(result);
    const root = expandHome(result.rootDir);

    if (this.checks.migrationsDir) {
      result.additional.hasMigrations = dirExists(path.join(root, this.checks.migrationsDir));
    }
  }
}

module.exports = IronClawDetector;
