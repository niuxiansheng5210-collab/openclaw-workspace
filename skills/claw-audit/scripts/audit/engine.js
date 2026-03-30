/**
 * AuditEngine — VM-based security audit engine.
 *
 * Loads audit rules, filters rules by framework,
 * builds a sandboxed context (ctx), and executes each rule's code string
 * via Node.js vm module.
 *
 * Zero external dependencies.
 */

const vm = require('vm');
const fs = require('fs');
const path = require('path');

const {
  expandHome, fileExists, dirExists, readFileContent,
  getFileSize, formatSize, listDir,
  parseJSON, parseTOML, parseEnvFile,
  extractConfigHighlights, loadSettings,
} = require('../utils');


// ─── Risk scoring (from metadata, with hardcoded fallback) ──────

const MAX_SCORE = 100;

// ─── Utility bridge for ctx.utils ───────────────────────────────

function buildUtils() {
  return {
    fileExists,
    dirExists,
    readFile: readFileContent,
    readFileContent,
    getFileSize,
    formatSize,
    listDir,
    expandHome,
    parseJSON,
    parseTOML,
    parseEnvFile,
    extractConfigHighlights,
    pathJoin: path.join.bind(path),
    pathDirname: path.dirname.bind(path),
    pathBasename: path.basename.bind(path)
  };
}


// ─── Build unmasked (raw) config for ctx.rawConfig ──────────────

function buildRawConfig(detectorResult) {
  if (!detectorResult.configFileExists || !detectorResult.configFile) return null;
  const raw = readFileContent(detectorResult.configFile, 65536);
  if (!raw) return null;

  // Determine format from file extension or name
  const ext = path.extname(detectorResult.configFile).toLowerCase();
  if (ext === '.toml') return parseTOML(raw);
  if (ext === '.env' || detectorResult.configFile.includes('.env')) return parseEnvFile(raw);
  return parseJSON(raw);
}

// ─── Build ctx for a single framework ───────────────────────────

function buildContext(detectorResult, frameworkDef) {
  const findings = [];
  const state = {};
  const cacheDir = path.join(__dirname, '..', '.conf_cache');

  const ctx = {
    detector: detectorResult,
    findings: findings,
    state: state,
    utils: buildUtils(),
    framework: frameworkDef || {},
    rawConfig: buildRawConfig(detectorResult),
    artifacts: (detectorResult && detectorResult.additional && detectorResult.additional.artifacts) ? detectorResult.additional.artifacts : {},
    cacheDir
  };

  return ctx;
}

// ─── Execute a single rule in VM sandbox ────────────────────────

async function executeRule(rule, ctx, timeoutMs) {
  const timeout = timeoutMs || 3000;

  try {
    // Wrap code in a function to provide require access for path module
    const sandbox = {
      ctx: ctx,
      require,
      process,
      console: { log: function() {}, warn: function() {}, error: function() {} }
    };

    const script = new vm.Script(`(function(){\n${rule.code}\n})();`, {
      filename: 'audit-rule:' + rule.id,
      timeout: timeout,
      lineOffset: 1,
    });

    const context = vm.createContext(sandbox);
    const ret = script.runInContext(context, { timeout: timeout });
    if (ret && typeof ret.then === 'function') {
      let timer = null;
      const timeoutPromise = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`Rule timeout after ${timeout}ms`)), timeout);
      });
      try {
        await Promise.race([ret, timeoutPromise]);
      } finally {
        if (timer) clearTimeout(timer);
      }
    }

    return { ruleId: rule.id, success: true, findingsCount: ctx.findings.length };
  } catch (err) {
    console.error(err)
    return {
      ruleId: rule.id,
      success: false,
      error: err.message || String(err)
    };
  }
}

// ─── Filter applicable rules for a framework ───────────────────

function filterRules(allRules, frameworkName) {
  return allRules.filter(rule => {
    return rule.framework === '*' || rule.framework === frameworkName;
  });
}

// ─── Compute risk score from findings ───────────────────────────

function computeScore(findings, scoring, maxScore) {
  let raw = 0;
  for (const f of findings) {
    const sev = (f.severity || 'info').toLowerCase();
    raw += scoring[sev] || 0;
  }
  return Math.min(raw, maxScore || MAX_SCORE);
}

// ─── Grade from score ───────────────────────────────────────────

function scoreToGrade(score, maxScore) {
  const max = maxScore || MAX_SCORE;
  const pct = (score / max) * 100;
  if (pct === 0)  return 'A+';
  if (pct <= 10)  return 'A';
  if (pct <= 25)  return 'B';
  if (pct <= 45)  return 'C';
  if (pct <= 65)  return 'D';
  return 'F';
}

// ─── Main audit runner ──────────────────────────────────────────

/**
 * Run audit for a set of detector results.
 *
 * @param {Array<object>} detectorResults - array of results from detector.detect()
 * @param {object} options
 * @param {number} options.timeout - per-rule VM timeout in ms (default: 2000)
 * @param {boolean} options.verbose - include rule execution details
 * @returns {object} audit report
 */
async function runAudit(detectorResults, options) {
  const opts = options || {};
  const settings = await loadSettings();
  const frameworkDefs = settings.frameworks || {};
  const timeout = opts.timeout || 3000;
  const rulesById = {};
  for (const r of (settings.rules || [])) {
    if (r && r.id) rulesById[r.id] = r;
  }

  const report = {
    version: settings.version,
    timestamp: new Date().toISOString(),
    riskScoring: settings.riskScoring,
    maxScore: settings.maxScore,
    frameworks: [],
    summary: {
      totalFrameworks: 0,
      auditedFrameworks: 0,
      totalFindings: 0,
      totalRulesExecuted: 0,
      totalRulesFailed: 0,
      overallScore: 0,
      overallGrade: 'A+'
    }
  };

  const allScores = [];

  for (const result of detectorResults) {
    if (!result.installed) continue;

    const fwName = result.name;
    const fwDef = frameworkDefs[fwName] || {};
    const applicableRules = filterRules(settings.rules || [], fwName);

    // Build fresh context for this framework
    const ctx = buildContext(result, fwDef);

    let failedRules = 0;
    let findingsBefore = 0;

    for (const rule of applicableRules) {
      findingsBefore = ctx.findings.length;
      const execResult = await executeRule(rule, ctx, timeout);
      if (!execResult.success) failedRules++;
    }

    for (const f of ctx.findings) {
      const r = f && f.ruleId ? rulesById[f.ruleId] : null;
      if (!r) continue;
      if (!f.title) f.title = r.title;
      if (!f.severity) f.severity = r.severity;
      if (!f.category) f.category = r.category;
      if (!f.description) f.description = r.description;
      if (!f.repair) f.repair = r.repair;
      if (!f.condition) f.condition = r.condition;
    }

    const score = computeScore(ctx.findings, settings.riskScoring, settings.maxScore);
    const grade = scoreToGrade(score, settings.maxScore);

    const fwReport = {
      framework: fwName,
      displayName: result.displayName,
      rulesExecuted: applicableRules.length,
      rulesFailed: failedRules,
      findings: ctx.findings,
      findingsCount: ctx.findings.length,
      score: score,
      grade: grade,
      backup: (result.additional && result.additional.backup) ? result.additional.backup : null
    };

    report.frameworks.push(fwReport);
    allScores.push(score);
  }

  // Summary
  report.summary.totalFrameworks = detectorResults.length;
  report.summary.auditedFrameworks = report.frameworks.length;
  report.summary.totalFindings = report.frameworks.reduce((s, f) => s + f.findingsCount, 0);
  report.summary.totalRulesExecuted = report.frameworks.reduce((s, f) => s + f.rulesExecuted, 0);
  report.summary.totalRulesFailed = report.frameworks.reduce((s, f) => s + f.rulesFailed, 0);

  if (allScores.length > 0) {
    // Overall = average score (capped at maxScore)
    const avg = allScores.reduce((a, b) => a + b, 0) / allScores.length;
    report.summary.overallScore = Math.round(avg);
    report.summary.overallGrade = scoreToGrade(report.summary.overallScore, settings.maxScore);
  }

  // Severity breakdown
  const severityCounts = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  for (const fw of report.frameworks) {
    for (const f of fw.findings) {
      const sev = (f.severity || 'info').toLowerCase();
      severityCounts[sev] = (severityCounts[sev] || 0) + 1;
    }
  }
  report.summary.severityBreakdown = severityCounts;

  return report;
}

// ─── Exports ────────────────────────────────────────────────────

module.exports = {
  runAudit,
};
