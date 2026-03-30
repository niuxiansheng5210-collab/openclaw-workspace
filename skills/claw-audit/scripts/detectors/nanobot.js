/**
 * NanoBot detector — checks for local cartridge file.
 */
const BaseDetector = require('./base');
const { fileExists } = require('../utils');

class NanoBotDetector extends BaseDetector {
  _detectAdditional(result) {
    super._detectAdditional(result);
    const localCartridge = this.checks.localCartridgeFile;
    if (localCartridge) {
      result.additional.hasLocalCartridge = fileExists(localCartridge);
    }
  }
}

module.exports = NanoBotDetector;
