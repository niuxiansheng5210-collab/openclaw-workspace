/**
 * OpenFang detector — scans installed Hands (HAND/SKILL plugin system).
 */
const path = require('path');
const BaseDetector = require('./base');
const { expandHome, dirExists, listDir } = require('../utils');

class OpenFangDetector extends BaseDetector {
  _detectAdditional(result) {
    super._detectAdditional(result);
    const root = expandHome(result.rootDir);

    if (this.checks.handsDir) {
      const handsPath = path.join(root, this.checks.handsDir);
      result.additional.handsDir = handsPath;
      result.additional.hasHandsDir = dirExists(handsPath);
      if (result.additional.hasHandsDir) {
        const hands = listDir(handsPath).filter(e => dirExists(path.join(handsPath, e)));
        result.additional.installedHands = hands;
        result.additional.handCount = hands.length;
      }
    }
  }
}

module.exports = OpenFangDetector;
