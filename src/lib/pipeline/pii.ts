/**
 * Deterministic PII & secret scanner + redactor.
 *
 * Rules:
 *  - High severity (API keys, private keys, CN resident IDs) => blocked.
 *  - Medium/warn severity (CN phone numbers, emails, local absolute user paths) => warn.
 *  - Never store or log raw matched values in findings or telemetry messages.
 */

export type PiiSeverity = "high" | "warn";

export interface PiiFinding {
  type:
    | "api_key"
    | "private_key"
    | "cn_id_card"
    | "cn_phone"
    | "email"
    | "local_path";
  severity: PiiSeverity;
  line: number;
  column: number;
  length: number;
}

interface PiiRule {
  type: PiiFinding["type"];
  severity: PiiSeverity;
  regex: RegExp;
  label: string;
}

const RULES: PiiRule[] = [
  {
    type: "private_key",
    severity: "high",
    regex: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/g,
    label: "[REDACTED:PRIVATE_KEY]",
  },
  {
    type: "api_key",
    severity: "high",
    regex: /\b(?:sk-[A-Za-z0-9_-]{16,}|ghp_[A-Za-z0-9]{20,}|gho_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{35})\b/g,
    label: "[REDACTED:API_KEY]",
  },
  {
    type: "cn_id_card",
    severity: "high",
    regex: /(?<![0-9])[1-9]\d{5}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[0-9Xx](?![0-9])/g,
    label: "[REDACTED:CN_ID]",
  },
  {
    type: "cn_phone",
    severity: "warn",
    regex: /(?<![0-9])1[3-9]\d{9}(?![0-9])/g,
    label: "[REDACTED:PHONE]",
  },
  {
    type: "email",
    severity: "warn",
    regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    label: "[REDACTED:EMAIL]",
  },
  {
    type: "local_path",
    severity: "warn",
    regex: /(?:[A-Za-z]:\\Users\\[^\s"'`<>|]+|\/(?:Users|home)\/[A-Za-z0-9._-]+\/[^\s"'`<>|]+)/g,
    label: "[REDACTED:LOCAL_PATH]",
  },
];

export interface PiiScanResult {
  findings: PiiFinding[];
  hasHigh: boolean;
  hasWarn: boolean;
  blocked: boolean;
}

export function scanPii(text: string): PiiScanResult {
  const findings: PiiFinding[] = [];
  const lines = text.split(/\r?\n/);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    for (const rule of RULES) {
      rule.regex.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = rule.regex.exec(line)) !== null) {
        findings.push({
          type: rule.type,
          severity: rule.severity,
          line: i + 1,
          column: match.index + 1,
          length: match[0].length,
        });
      }
    }
  }

  const hasHigh = findings.some((f) => f.severity === "high");
  const hasWarn = findings.some((f) => f.severity === "warn");
  return { findings, hasHigh, hasWarn, blocked: hasHigh };
}

/** Replace any PII/secret patterns before writing logs or telemetry messages. */
export function redactText(text: string): string {
  let out = text;
  for (const rule of RULES) {
    rule.regex.lastIndex = 0;
    out = out.replace(rule.regex, rule.label);
  }
  return out;
}
