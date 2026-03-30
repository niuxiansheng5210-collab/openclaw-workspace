/**
 * AuditReporter — plain-text console reporter for audit results.
 *
 * Displays findings grouped by framework, with severity indicators,
 * risk scores, grades, and repair advice.
 *
 * No ANSI escape codes — uses plain text markers for compatibility.
 */

// ─── Severity markers ───────────────────────────────────────────

const SEV_MARKER = {
  critical: '[!!!]',
  high:     '[!! ]',
  medium:   '[!  ]',
  low:      '[.  ]',
  info:     '[i  ]'
};

const SEV_LABEL = {
  critical: 'CRITICAL',
  high:     'HIGH',
  medium:   'MEDIUM',
  low:      'LOW',
  info:     'INFO'
};

// ─── Helper: repeat char ────────────────────────────────────────

function repeat(ch, n) {
  let s = '';
  for (let i = 0; i < n; i++) s += ch;
  return s;
}

// ─── Helper: wrap text to width ─────────────────────────────────

function wrapText(text, indent, maxWidth) {
  const words = text.split(' ');
  const lines = [];
  let line = indent;

  for (const word of words) {
    if (line.length + word.length + 1 > maxWidth && line.trim()) {
      lines.push(line);
      line = indent + word;
    } else {
      line += (line === indent ? '' : ' ') + word;
    }
  }
  if (line.trim()) lines.push(line);
  return lines.join('\n');
}

function indentBlock(text, indent) {
  return String(text).split(/\r?\n/).map(l => indent + l).join('\n');
}

// ─── Console audit reporter ────────────────────────────────────

class AuditConsoleReporter {
  constructor(options) {
    const opts = options || {};
    this.width = opts.width || 72;
    this.showRemediation = opts.showRemediation !== false;
    this.showRuleIds = opts.showRuleIds !== false;
  }

  report(auditReport) {
    const w = this.width;
    const out = [];

    // Header
    out.push('');
    out.push(repeat('=', w));
    out.push('  SECURITY AUDIT REPORT');
    out.push('  ' + auditReport.timestamp);
    out.push('  Rules version: ' + auditReport.version);
    out.push(repeat('=', w));

    if (auditReport.frameworks.length === 0) {
      out.push('');
      out.push('  No installed frameworks to audit.');
      out.push('');
      console.log(out.join('\n'));
      return;
    }

    // Per-framework sections
    for (const fw of auditReport.frameworks) {
      out.push('');
      out.push(repeat('-', w));
      out.push('  ' + fw.displayName + ' (' + fw.framework + ')');
      out.push('  Score: ' + fw.score + '/' + auditReport.maxScore + '  Grade: ' + fw.grade);
      out.push('  Rules executed: ' + fw.rulesExecuted + '  |  Findings: ' + fw.findingsCount);
      if (fw.rulesFailed > 0) {
        out.push('  Rule execution errors: ' + fw.rulesFailed);
      }
      out.push(repeat('-', w));

      if (fw.findings.length === 0) {
        out.push('  [OK] No security findings. Clean bill of health.');
        continue;
      }

      // Group findings by severity
      const grouped = this._groupBySeverity(fw.findings);

      for (const sev of ['critical', 'high', 'medium', 'low', 'info']) {
        const items = grouped[sev];
        if (!items || items.length === 0) continue;

        out.push('');
        out.push('  -- ' + SEV_LABEL[sev] + ' (' + items.length + ') ' + repeat('-', w - SEV_LABEL[sev].length - 10));

        for (let i = 0; i < items.length; i++) {
          const f = items[i];
          const marker = SEV_MARKER[sev] || '[?  ]';
          const ruleTag = this.showRuleIds && f.ruleId ? ' [' + f.ruleId + ']' : '';

          out.push('');
          out.push('  ' + marker + ' ' + f.title + ruleTag);

          if (f.detail) {
            out.push('        Detail:');
            out.push(indentBlock(f.detail, '          '));
          }

          if (f.description) {
            out.push('        Description:');
            out.push(indentBlock(f.description, '          '));
          }

          if (f.repair) {
            out.push('        Repair:');
            out.push(indentBlock(f.repair, '          '));
          }

          if (f.condition) {
            out.push('        Condition:');
            out.push(indentBlock(f.condition, '          '));
          }
        }
      }
    }

    // Summary
    out.push('');
    out.push(repeat('=', w));
    out.push('  SUMMARY');
    out.push(repeat('=', w));

    const s = auditReport.summary;
    out.push('  Frameworks detected : ' + s.totalFrameworks);
    out.push('  Frameworks audited  : ' + s.auditedFrameworks);
    out.push('  Total rules executed: ' + s.totalRulesExecuted);
    out.push('  Total findings      : ' + s.totalFindings);

    if (s.severityBreakdown) {
      const sb = s.severityBreakdown;
      out.push('    Critical: ' + (sb.critical || 0));
      out.push('    High    : ' + (sb.high || 0));
      out.push('    Medium  : ' + (sb.medium || 0));
      out.push('    Low     : ' + (sb.low || 0));
      out.push('    Info    : ' + (sb.info || 0));
    }

    if (s.totalRulesFailed > 0) {
      out.push('  Rule errors         : ' + s.totalRulesFailed);
    }

    out.push('');
    out.push('  Overall Score: ' + s.overallScore + '/' + auditReport.maxScore);
    out.push('  Overall Grade: ' + s.overallGrade);
    out.push('');

    // Grade explanation
    out.push('  Grade scale:');
    out.push('    A+ = 0 (no findings)   A = 1-10%    B = 11-25%');
    out.push('    C  = 26-45%            D = 46-65%   F = 66-100%');
    out.push('');
    out.push(repeat('=', w));
    out.push('');

    console.log(out.join('\n'));
  }

  /** Group findings array by severity level */
  _groupBySeverity(findings) {
    const groups = { critical: [], high: [], medium: [], low: [], info: [] };
    for (const f of findings) {
      const sev = (f.severity || 'info').toLowerCase();
      if (!groups[sev]) groups[sev] = [];
      groups[sev].push(f);
    }
    return groups;
  }
}

// ─── JSON audit reporter ────────────────────────────────────────

class AuditJSONReporter {
  report(auditReport) {
    console.log(JSON.stringify(auditReport, null, 2));
  }
}

module.exports = { AuditConsoleReporter, AuditJSONReporter };
