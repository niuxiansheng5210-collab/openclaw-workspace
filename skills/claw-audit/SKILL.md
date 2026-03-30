---
name: claw-audit
description: Security audit sub-skill for AI agent (claw) frameworks. Detects misconfigurations, credential leaks, and other security risks in installed frameworks.
---

# claw-audit Security Audit — Agent Skill

## When to Use This Skill

Use `claw-audit --audit-only` when the user or an automated pipeline needs to:

- **Assess the security posture** of one or more installed claw frameworks on the current machine.
- **Identify credential leaks** — API keys, database passwords, JWT secrets, or tokens that are stored in plaintext config files, `.env` files, or role files (e.g., `SOUL.md`).
- **Detect dangerous default configurations** — sandbox disabled, auto-update without signature verification, hot-reload in production, world-readable config files, broad filesystem scope, etc.
- **Audit supply-chain risks** — unvetted MCP servers, unsigned HANDs (OpenFang plugins), cartridges from unknown providers, auto-loaded skills, unverified templates.
- **Evaluate inherited risk** — e.g., EasyClaw wrapping a vulnerable OpenClaw installation.
- **Generate a risk score and grade** per framework and overall, for compliance reporting or CI gating.
- **Produce machine-readable JSON** for integration with SIEM, dashboards, or ticket systems.

### When NOT to Use

- For runtime security monitoring (this is a static point-in-time scanner). → 使用定期审计并按 **定期审计检查手册** 复核结果与跟踪整改。
- For network penetration testing or active exploitation.
- For auditing non-claw software (this tool only understands the 9 supported claw frameworks).

---

## Supported Frameworks

| Name | Display Name | Language | Config Format |
|------|-------------|----------|---------------|
| `openclaw` | OpenClaw | TypeScript | JSON5 |
| `nanobot` | NanoBot | Python | JSON |
| `picoclaw` | PicoClaw | Go | JSON |
| `zeroclaw` | ZeroClaw | Rust | TOML |
| `nullclaw` | NullClaw | Zig | JSON |
| `ironclaw` | IronClaw | Rust | .env |
| `openfang` | OpenFang | Rust | TOML |
| `nanoclaw` | NanoClaw | Python (Claude Agent SDK) | JSON |
| `easyclaw` | EasyClaw | TypeScript (Electron) | JSON |

---

## How to Run

### Basic: Detection + Audit

```bash
node scripts/index.js --audit-only
```

This runs the security audit and prints findings.

### Audit a Specific Framework

```bash
node scripts/index.js --audit-only --only ironclaw
```

Only detects and audits IronClaw. Accepts comma-separated names: `--only ironclaw,openclaw`.

### Recommended: Scheduled Runs

For ongoing hygiene, proactively set up a scheduled job (cron / CI scheduled workflow) to run this audit automatically (daily or weekly). This helps catch new credential leaks and config drift early.

Example (daily at 02:30):

```bash
# crontab -e
30 2 * * * cd /path/to/attacker-claw-scanner && node scripts/index.js --audit-only --json > /secure/path/claw-audit.json
```

Example (weekly on Monday at 03:00):

```bash
# crontab -e
0 3 * * 1 cd /path/to/attacker-claw-scanner && node scripts/index.js --audit-only --json > /secure/path/claw-audit.json
```

---

## 定期审计检查手册

`claw-audit` 支持以 cron/CI 等方式进行**定期审计**（见上方“Recommended: Scheduled Runs”）。定期审计的结果复核与处置流程，详见检查手册：

`references/nightly_security_audit.md`

---

## Reading the Report

### Local Cache and Backups

Every run writes a local cache under `scripts/.conf_cache/`:
- Keeps the **latest 15 run records** under `scripts/.conf_cache/history/`
- Creates per-framework backups of the config file and role/profile files under `scripts/.conf_cache/backups/`

These backups are used by integrity rules to diff role files (e.g., `SOUL.md`, `AGENTS.md`) against the previous run and surface the changes for review.

### Console Output Structure

```
========================================================================
  SECURITY AUDIT REPORT
  2026-03-03T10:06:11.177Z
  Rules version: 1.0.0
========================================================================

------------------------------------------------------------------------
  IronClaw (ironclaw)
  Score: 40/100  Grade: C
  Rules executed: 9  |  Findings: 2
------------------------------------------------------------------------

  -- CRITICAL (1) ------------------------------------------------------

  [!!!] DB credentials in plaintext [IC-001]
        DATABASE_URL in .env contains inline password.
        Description:
          (rule documentation)
        Repair:
          (rule repair guidance)
        Condition:
          (optional contextual condition)
        -> Use secrets manager or IAM auth. Never store DB passwords in config files.

  -- HIGH (1) ----------------------------------------------------------

  [!! ] JWT secret too short [IC-004]
        JWT_SECRET is 12 chars (min 32 recommended).
        -> Generate strong secret: openssl rand -hex 32
```

### Severity Markers

| Marker | Level | Score Weight | Meaning |
|--------|-------|-------------|---------|
| `[!!!]` | CRITICAL | 25 pts | Immediate exploitation risk; fix now |
| `[!! ]` | HIGH | 15 pts | Significant risk; fix in current sprint |
| `[!  ]` | MEDIUM | 8 pts | Moderate risk; plan a fix |
| `[.  ]` | LOW | 3 pts | Minor concern; address when convenient |
| `[i  ]` | INFO | 0 pts | Informational finding; no score impact |

### Risk Score and Grades

The risk score is computed by summing severity weights of all findings, capped at 100. The grade is derived from the percentage of max score:

| Grade | Score Range | Interpretation |
|-------|------------|----------------|
| A+ | 0 | No findings. Clean bill of health. |
| A | 1–10 | Minimal risk. Only low/info findings. |
| B | 11–25 | Low risk. A few medium/high findings. |
| C | 26–45 | Moderate risk. Active repair needed. |
| D | 46–65 | High risk. Multiple serious issues. |
| F | 66–100 | Critical risk. Immediate action required. |

---

## JSON Output Schema

Outputs a structured JSON object containing all findings, scores, grades, and rule metadata. Suitable for piping into `jq`, dashboards, or ticket automation.

Each finding is enriched by `ruleId` with additional rule context:
- `description`: rule documentation (what it detects + why it matters)
- `repair`: rule-level repair guidance (How to fix)
- `condition`: optional second-pass condition to help an AI/user decide whether the risk truly applies in context

During rule execution, detectors may also expose installed skills/plugins as `ctx.artifacts` (derived from `config/frameworks.json -> artifacts`). This enables rules to audit supply-chain risks based on what is actually installed.

When using `--audit-only --json`, the output conforms to this structure:

```jsonc
{
  "version": "1.0.0",                    // rules version
  "timestamp": "2026-03-03T10:06:11Z",   // audit timestamp
  "maxScore": 100,
  "riskScoring": { "critical": 25, "high": 15, "medium": 8, "low": 3, "info": 0 },
  "frameworks": [
    {
      "name": "ironclaw",
      "displayName": "IronClaw",
      "language": "Rust",
      "configFormat": ".env",
      "rulesExecuted": 9,
      "findings": [
        {
          "ruleId": "IC-001",            // unique rule ID
          "severity": "critical",
          "title": "DB credentials in plaintext",
          "detail": "DATABASE_URL in .env contains inline password.",
          "description": "DATABASE_URL in .env contains inline password. Never store DB passwords in config files.",
          "repair": "Replace DATABASE_URL with environment variable: `export DATABASE_URL=postgres://user:pass@host:port/dbname`"
        }
      ],
      "findingsCount": 2,
      "score": 40,                       // 0-100
      "grade": "C"                       // A+ through F
    }
  ],
  "summary": {
    "totalFrameworks": 9,
    "auditedFrameworks": 9,
    "totalFindings": 14,
    "totalRulesExecuted": 80,
    "totalRulesFailed": 0,
    "overallScore": 19,
    "overallGrade": "B",
    "severityBreakdown": { "critical": 1, "high": 6, "medium": 7, "low": 0, "info": 0 }
  }
}
```

---

## Integration Examples

### CI Pipeline Gate

```bash
SCORE=$(node src/index.js --audit-only --json | jq '.summary.overallScore')
if [ "$SCORE" -gt 25 ]; then
  echo "FAIL: Security audit score $SCORE exceeds threshold 25"
  exit 1
fi
```

### Extract All Critical/High Findings

```bash
node src/index.js --audit-only --json | \
  jq '[][][.frameworks.findings | select(.severity == "critical" or .severity == "high")]'
```

### Per-Framework Grade Check

```bash
node src/index.js --audit-only --json | \
  jq '.frameworks[] | {name: .displayName, grade: .grade, score: .score}'
```

### 定期审计结果复核（参考检查手册）

```bash
# 运行一次定期审计，并输出摘要（示例：直接运行）
node scripts/index.js --audit-only --json | jq '.summary'

# 若你把定期审计 JSON 落盘（示例路径），可提取 CRITICAL/HIGH 发现
jq '.frameworks[] | {name: .name, findings: [.findings[] | select(.severity=="critical" or .severity=="high")]}' \
  ~/.openclaw/security-reports/claw-audit-$(date +%Y-%m-%d).json
```
