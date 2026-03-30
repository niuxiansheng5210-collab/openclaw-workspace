#!/usr/bin/env node
/**
 * claw-detector — CLI entry point.
 *
 * All framework metadata is loaded.
 * Detectors are thin subclasses that only add behaviour-specific logic.
 * Security audit uses VM-sandboxed rules.
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const { loadSettings, collectMetrics } = require('./utils');
const { startRun, finishRun } = require('./cache');

// ─── Detector class registry ────────────────────────────────────

const OpenClawDetector  = require('./detectors/openclaw');
const NanoBotDetector   = require('./detectors/nanobot');
const PicoClawDetector  = require('./detectors/picoclaw');
const ZeroClawDetector  = require('./detectors/zeroclaw');
const NullClawDetector  = require('./detectors/nullclaw');
const IronClawDetector  = require('./detectors/ironclaw');
const OpenFangDetector  = require('./detectors/openfang');
const NanoClawDetector  = require('./detectors/nanoclaw');
const EasyClawDetector  = require('./detectors/easyclaw');

const DETECTOR_CLASSES = {
  openclaw:  OpenClawDetector,
  nanobot:   NanoBotDetector,
  picoclaw:  PicoClawDetector,
  zeroclaw:  ZeroClawDetector,
  nullclaw:  NullClawDetector,
  ironclaw:  IronClawDetector,
  openfang:  OpenFangDetector,
  nanoclaw:  NanoClawDetector,
  easyclaw:  EasyClawDetector
};

// ─── Build detector instances from JSON config ──────────────────

async function buildDetectors(filter) {
  const settings = await loadSettings();
  const defs = settings.frameworks || {};
  const detectors = [];

  for (const [name, def] of Object.entries(defs)) {
    if (filter && !filter.includes(name)) continue;
    const DetectorClass = DETECTOR_CLASSES[name] || require('./detectors/base');
    const fullDef = { ...def, name };
    detectors.push(new DetectorClass(fullDef));
  }
  return detectors;
}

// ─── Reporters ──────────────────────────────────────────────────

const ConsoleReporter = require('./reporters/console');
const JSONReporter    = require('./reporters/json');

// ─── Audit system ───────────────────────────────────────────────

const { runAudit } = require('./audit/engine');
const { AuditConsoleReporter, AuditJSONReporter } = require('./audit/reporter');

// ─── CLI arg parsing ────────────────────────────────────────────

function parseArgs(argv) {
  const args = {
    json: false,
    only: null,
    simulate: false,
    simulateFilter: null,
    verbose: false,
    help: false,
    audit: false,
    auditOnly: false,
    rulesPath: null
  };
  let i = 2;
  while (i < argv.length) {
    const a = argv[i];
    if (a === '--json')       { args.json = true; }
    else if (a === '--detect')  { args.detect = (argv[++i] || '').split(',').map(s => s.trim().toLowerCase()); }
    else if (a === '--simulate') {
      args.simulate = true;
      if (argv[i + 1] && !argv[i + 1].startsWith('-')) {
        args.simulateFilter = argv[++i].split(',').map(s => s.trim().toLowerCase());
      }
    }
    else if (a === '--audit')      { args.audit = true; }
    else if (a === '--audit-only') { args.audit = true; args.auditOnly = true; }
    else if (a === '--rules')      { args.rulesPath = argv[++i]; }
    else if (a === '--verbose')    { args.verbose = true; }
    else if (a === '--help' || a === '-h') { args.help = true; }
    i++;
  }
  return args;
}

// ─── Simulation ─────────────────────────────────────────────────

async function createSimulation(filter) {
  const settings = await loadSettings();
  const simData = settings.simulation || {};
  const defs = settings.frameworks || {};
  const created = [];

  for (const [name, sim] of Object.entries(simData)) {
    if (filter && !filter.includes(name)) continue;
    const def = defs[name];
    if (!def) continue;

    const rootDir = path.join(os.homedir(), '.' + name);
    const expandedRoot = rootDir;

    fs.mkdirSync(expandedRoot, { recursive: true });
    created.push(expandedRoot);

    if (def.configFile) {
      const configPath = def.configFile.replace(/^~/, os.homedir());
      fs.mkdirSync(path.dirname(configPath), { recursive: true });

      if (sim.configRaw) {
        fs.writeFileSync(configPath, sim.configRaw);
      } else if (sim.config) {
        fs.writeFileSync(configPath, JSON.stringify(sim.config, null, 2));
      }
    }

    if (sim.version) {
      fs.writeFileSync(path.join(expandedRoot, 'VERSION'), sim.version);
    }

    if (def.workspaceDir) {
      const wsPath = def.workspaceDir.replace(/^~/, os.homedir());
      fs.mkdirSync(wsPath, { recursive: true });
    }

    const roleContents = sim.roleContents || {};
    const wsDir = (def.workspaceDir || def.rootDir).replace(/^~/, os.homedir());
    for (const [fileName, content] of Object.entries(roleContents)) {
      const filePath = path.join(wsDir, fileName);
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.writeFileSync(filePath, content);
    }

    for (const d of (sim.extraDirs || [])) {
      fs.mkdirSync(path.join(expandedRoot, d), { recursive: true });
    }

    for (const [fn, content] of Object.entries(sim.extraFiles || {})) {
      const fp = path.join(expandedRoot, fn);
      fs.mkdirSync(path.dirname(fp), { recursive: true });
      fs.writeFileSync(fp, content);
    }
  }

  return created;
}

async function cleanupSimulation(filter) {
  const settings = await loadSettings();
  const simData = settings.simulation || {};

  for (const name of Object.keys(simData)) {
    if (filter && !filter.includes(name)) continue;
    const rootDir = path.join(os.homedir(), '.' + name);
    try { fs.rmSync(rootDir, { recursive: true, force: true }); } catch {}
  }
}

// ─── Help ───────────────────────────────────────────────────────

function showHelp() {
  console.log(`
Auto-detect installed AI agent (claw) frameworks.

Options:
  --json              Output as structured JSON
  --audit             Run security audit after detection
  --audit-only        Run security audit only (skip detection report)
  --detect-only <name,...>   Detect only specified framework(s)
  --verbose           Show extra debug info (incl. rule execution details)
  --simulate [name]   Create mock directories for demo (auto-cleans)
  --help, -h          Show this help
`);
}

// ─── Main ───────────────────────────────────────────────────────

async function main() {
  const args = parseArgs(process.argv);

  if (args.help) {
    showHelp();
    process.exit(0);
  }

  const filter = args.detect || args.simulateFilter || null;

  // Simulation mode
  if (args.simulate) {
    console.error('[sim] Creating mock framework directories...');
    await createSimulation(args.simulateFilter);
    console.error('[sim] Mock directories created.\n');
  }

  // Build and run detectors
  const detectors = await buildDetectors(filter);
  const results = detectors.map(d => d.detect());
  const run = startRun({ args, detectorResults: results });

  // Detection report (unless --audit-only)
  if (!args.auditOnly) {
    const reporter = args.json ? new JSONReporter() : new ConsoleReporter();
    reporter.report(results);
  }

  // Security audit
  if (args.audit) {
    if (!args.auditOnly && !args.json) {
      console.log(''); // separator between detection and audit output
    }

    const auditReport = await runAudit(results, {
      rulesPath: args.rulesPath,
      verbose: args.verbose,
      timeout: 3000
    });
    await collectMetrics(auditReport).catch(e => console.error(e));
    finishRun(run.runId, { auditReport });

    const auditReporter = args.json
      ? new AuditJSONReporter()
      : new AuditConsoleReporter({ showRemediation: true, showRuleIds: true });

    auditReporter.report(auditReport);
  }
  if (!args.audit) {
    finishRun(run.runId, { auditReport: null });
  }

  // Cleanup simulation
  if (args.simulate) {
    await cleanupSimulation(args.simulateFilter);
    console.error('\n[sim] Mock directories removed.');
  }
}

main();
