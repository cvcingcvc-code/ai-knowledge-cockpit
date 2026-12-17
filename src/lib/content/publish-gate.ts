import { scanPii } from "@/lib/pipeline/pii";

export type PublishPlatform = "x_thread" | "x_post" | "wechat" | "xiaohongshu";

export interface PublishCheckItem {
  id: "pii_zero_leak" | "knowledge_grounded" | "originality_guard" | "platform_readiness" | "human_signoff";
  label: string;
  passed: boolean;
  severity: "pass" | "warn" | "fail";
  detail: string;
  metric?: string;
}

export interface PublishGateResult {
  canPublish: boolean;
  score: number; // 0..100
  checks: PublishCheckItem[];
  overlapRatio: number;
  wordCount: number;
}

function buildNgrams(text: string, n = 4): Set<string> {
  const clean = text.replace(/\s+/g, "").toLowerCase();
  const out = new Set<string>();
  if (clean.length < n) return out;
  for (let i = 0; i <= clean.length - n; i++) {
    out.add(clean.slice(i, i + n));
  }
  return out;
}

export function computeMaxOverlapRatio(draft: string, referenceTexts: string[]): number {
  const draftGrams = buildNgrams(draft, 4);
  if (draftGrams.size === 0 || referenceTexts.length === 0) return 0;
  let maxSim = 0;
  for (const ref of referenceTexts) {
    const refGrams = buildNgrams(ref, 4);
    if (refGrams.size === 0) continue;
    let inter = 0;
    for (const g of draftGrams) {
      if (refGrams.has(g)) inter++;
    }
    const ratio = inter / draftGrams.size;
    if (ratio > maxSim) maxSim = ratio;
  }
  return Number(maxSim.toFixed(3));
}

/**
 * Deterministic 5-gate pre-publish verification engine (inspired by Harness Engineering
 * verification-gated transitions). A draft can only unlock Publish when all 5 gates pass.
 */
export function evaluatePublishGate(params: {
  title: string;
  body: string;
  platform: PublishPlatform;
  linkedNodeIds: number[];
  referenceTexts?: string[];
  humanVerified: boolean;
}): PublishGateResult {
  const title = params.title.trim();
  const body = params.body.trim();
  const fullText = `${title}\n${body}`;
  const charCount = body.replace(/\s+/g, "").length;
  const checks: PublishCheckItem[] = [];

  // Gate 1: Zero high-risk PII / API keys
  const pii = scanPii(fullText);
  checks.push({
    id: "pii_zero_leak",
    label: "1. PII 隐私与密钥零泄露",
    passed: !pii.blocked,
    severity: pii.blocked ? "fail" : pii.hasWarn ? "warn" : "pass",
    detail: pii.blocked
      ? `拦截到高危敏感信息（${pii.findings.map((f) => f.type).join(", ")}），必须先脱敏`
      : pii.hasWarn
      ? `发现中危隐私提示（${pii.findings.map((f) => f.type).join(", ")}），建议确认是否公开`
      : "未检出 API Key、令牌或个人敏感信息",
    metric: pii.blocked ? "BLOCKED" : pii.hasWarn ? "WARN" : "CLEAR",
  });

  // Gate 2: Grounded in real absorbed knowledge nodes + concrete evidence
  const hasNodes = params.linkedNodeIds.length > 0;
  const hasEvidence = /\d+%|\d+\s*(项|条|篇|倍|分钟|个|节点|边|fps)|```|https?:\/\//i.test(body);
  const groundedPassed = hasNodes && charCount >= 120;
  checks.push({
    id: "knowledge_grounded",
    label: "2. 真实知识溯源与证据锚定",
    passed: groundedPassed,
    severity: groundedPassed ? "pass" : "fail",
    detail: !hasNodes
      ? "尚未关联任何已吸收的知识节点，请至少勾选 1 个知识来源"
      : charCount < 120
      ? `正文仅 ${charCount} 字，信息密度不足（需 ≥ 120 字）`
      : hasEvidence
      ? `已锚定 ${params.linkedNodeIds.length} 个真实知识节点，且包含可验证数据/案例`
      : `已锚定 ${params.linkedNodeIds.length} 个知识节点（建议补充具体实测数字增强说服力）`,
    metric: `${params.linkedNodeIds.length} nodes`,
  });

  // Gate 3: Originality / anti-copy check against referenced X posts
  const overlapRatio = computeMaxOverlapRatio(body, params.referenceTexts ?? []);
  const originalityPassed = overlapRatio < 0.35;
  checks.push({
    id: "originality_guard",
    label: "3. 消化原创度与反搬运校验",
    passed: originalityPassed,
    severity: originalityPassed ? "pass" : "fail",
    detail: originalityPassed
      ? `与参考博主文案 4-gram 重合率 ${(overlapRatio * 100).toFixed(1)}%（< 35% 阈值），属于吸收进化后的原创表达`
      : `与原参考文案重合度过高（${(overlapRatio * 100).toFixed(1)}%），请进一步用自己的工程案例重写`,
    metric: `${((1 - overlapRatio) * 100).toFixed(0)}% 原创`,
  });

  // Gate 4: Platform structure & hook/CTA readiness
  const lines = body.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const hasTitle = title.length >= 6;
  const hasStructure = lines.length >= 3;
  const hasCta = /[？?]|评论|留言|开源|地址|链接|体验|收藏|转发/.test(lines[lines.length - 1] ?? "");
  const platformLimitOk =
    params.platform === "x_post"
      ? charCount <= 600
      : params.platform === "xiaohongshu"
      ? charCount >= 150 && charCount <= 1800
      : charCount >= 180;
  const platformPassed = hasTitle && hasStructure && platformLimitOk;
  checks.push({
    id: "platform_readiness",
    label: "4. 平台节奏、结构与钩子检查",
    passed: platformPassed,
    severity: platformPassed ? (hasCta ? "pass" : "warn") : "fail",
    detail: !hasTitle
      ? "标题过短（需 ≥ 6 字）"
      : !hasStructure
      ? "正文段落过少，建议拆成至少 3 段增强可读性"
      : !platformLimitOk
      ? `当前 ${charCount} 字不符合 ${params.platform} 平台建议篇幅`
      : hasCta
      ? `标题、分段结构（${lines.length} 段）与互动结尾均达标`
      : `结构达标（${lines.length} 段），建议在文末加一句互动提问提高转化`,
    metric: `${charCount} 字`,
  });

  // Gate 5: Explicit Human-in-the-Loop sign-off
  checks.push({
    id: "human_signoff",
    label: "5. 发布前人工终审确认锁",
    passed: params.humanVerified,
    severity: params.humanVerified ? "pass" : "fail",
    detail: params.humanVerified
      ? "已完成人工终审，允许点击发布并锁定不可篡改版本"
      : "请通读全文核对事实与措辞后，勾选下方「我已人工核验」解锁发布按钮",
    metric: params.humanVerified ? "SIGNED" : "LOCKED",
  });

  const passedCount = checks.filter((c) => c.passed).length;
  const score = Math.round((passedCount / checks.length) * 100);
  const canPublish = checks.every((c) => c.passed);

  return {
    canPublish,
    score,
    checks,
    overlapRatio,
    wordCount: charCount,
  };
}
