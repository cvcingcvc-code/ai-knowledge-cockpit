/**
 * Unified model provider layer.
 *
 * Design rules (enforced here, not in the UI):
 *  - No key => no call. We never fabricate results.
 *  - Every call is logged to ai_calls with real token/latency data when available.
 *  - Keys are read from environment variables only; they never touch the DB or git.
 *  - Responses are cached by prompt hash to avoid duplicate spend.
 */

import { all, one, run, getDb } from "@/db";
import { sha256 } from "@/lib/utils";

export type ProviderKind = "openai" | "deepseek" | "gemini" | "claude" | "ollama" | "custom";

export interface ProviderRow {
  id: number;
  name: string;
  kind: string;
  base_url: string;
  api_key_env: string;
  default_model: string;
  enabled: number;
}

export interface AgentRow {
  id: number;
  key: string;
  name: string;
  description: string;
  provider_id: number | null;
  model: string;
  system_prompt: string;
  token_budget: number;
  permissions: string;
  enabled: number;
}

export interface CallResult {
  ok: boolean;
  /** true only when a real provider responded */
  real: boolean;
  text: string;
  error?: string;
  tokens?: { prompt: number; completion: number };
  latencyMs?: number;
  cached?: boolean;
  provider?: string;
  model?: string;
}

function readKey(envName: string): string | undefined {
  if (!envName) return undefined;
  const v = process.env[envName];
  return v && v.trim().length > 0 ? v.trim() : undefined;
}

export function listProviders(): ProviderRow[] {
  return all<ProviderRow>("SELECT * FROM providers ORDER BY id");
}

export function listAgents(): (AgentRow & { provider_name: string | null })[] {
  return all(
    `SELECT a.*, p.name AS provider_name
     FROM agents a LEFT JOIN providers p ON p.id = a.provider_id
     ORDER BY a.id`
  ) as (AgentRow & { provider_name: string | null })[];
}

export function getAgent(key: string) {
  return one<AgentRow & { provider_name: string | null; base_url: string; api_key_env: string }>(
    `SELECT a.*, p.name AS provider_name, p.base_url, p.api_key_env, p.kind AS provider_kind
     FROM agents a LEFT JOIN providers p ON p.id = a.provider_id
     WHERE a.key = ?`,
    [key]
  );
}

export interface ReadinessReport {
  ready: boolean;
  reason: string;
  provider?: string;
  model?: string;
  envVar?: string;
}

/** Whether an agent can actually call a model right now. */
export function checkReadiness(agentKey: string): ReadinessReport {
  const agent = getAgent(agentKey);
  if (!agent) return { ready: false, reason: `未注册的 Agent: ${agentKey}` };
  if (!agent.enabled) return { ready: false, reason: `${agent.name} 已被禁用` };
  if (!agent.provider_id) return { ready: false, reason: "未配置模型提供方" };
  const provider = one<ProviderRow>("SELECT * FROM providers WHERE id = ?", [agent.provider_id]);
  if (!provider || !provider.enabled) return { ready: false, reason: "提供方不可用" };

  const isLocal = provider.kind === "ollama";
  if (!isLocal) {
    const key = readKey(provider.api_key_env);
    if (!key) {
      return {
        ready: false,
        reason: `未检测到环境变量 ${provider.api_key_env || "(未设置)"}，无法真实调用模型`,
        provider: provider.name,
        model: agent.model || provider.default_model,
        envVar: provider.api_key_env,
      };
    }
  }
  return {
    ready: true,
    reason: "可调用",
    provider: provider.name,
    model: agent.model || provider.default_model,
    envVar: provider.api_key_env,
  };
}

function joinUrl(base: string, suffix: string) {
  const b = base.replace(/\/+$/, "");
  if (b.endsWith(suffix)) return b;
  return `${b}${suffix.startsWith("/") ? "" : "/"}${suffix}`;
}

interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

async function callOpenAiCompatible(
  baseUrl: string,
  apiKey: string | undefined,
  model: string,
  messages: ChatMessage[],
  maxTokens: number,
  timeoutMs = 60_000
): Promise<{ text: string; prompt: number; completion: number }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(joinUrl(baseUrl, "/chat/completions"), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      body: JSON.stringify({ model, messages, max_tokens: maxTokens, temperature: 0.4 }),
      signal: controller.signal,
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`HTTP ${res.status} ${body.slice(0, 300)}`);
    }
    const json = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const text = json.choices?.[0]?.message?.content ?? "";
    return {
      text,
      prompt: json.usage?.prompt_tokens ?? 0,
      completion: json.usage?.completion_tokens ?? 0,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function callAnthropic(
  baseUrl: string,
  apiKey: string,
  model: string,
  messages: ChatMessage[],
  maxTokens: number,
  timeoutMs = 60_000
): Promise<{ text: string; prompt: number; completion: number }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
  const rest = messages.filter((m) => m.role !== "system");
  try {
    const res = await fetch(joinUrl(baseUrl, "/messages"), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model,
        system: system || undefined,
        messages: rest.map((m) => ({ role: m.role, content: m.content })),
        max_tokens: maxTokens,
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`HTTP ${res.status} ${body.slice(0, 300)}`);
    }
    const json = (await res.json()) as {
      content?: { type: string; text?: string }[];
      usage?: { input_tokens?: number; output_tokens?: number };
    };
    const text = (json.content || []).map((c) => c.text || "").join("");
    return {
      text,
      prompt: json.usage?.input_tokens ?? 0,
      completion: json.usage?.output_tokens ?? 0,
    };
  } finally {
    clearTimeout(timer);
  }
}

const MAX_RETRIES = 2;
const CACHE_TTL_MINUTES = 30;

export interface CallOptions {
  useCache?: boolean;
  maxTokens?: number;
  timeoutMs?: number;
  /** Mark caller-initiated cancellation */
  signal?: AbortSignal;
}

/**
 * Invoke an agent. Returns ok:false + a human readable error whenever a real
 * call is impossible. It NEVER returns invented content.
 */
export async function invokeAgent(
  agentKey: string,
  userPrompt: string,
  opts: CallOptions = {}
): Promise<CallResult> {
  const readiness = checkReadiness(agentKey);
  const agent = getAgent(agentKey);
  const started = Date.now();

  if (!readiness.ready || !agent) {
    const result: CallResult = {
      ok: false,
      real: false,
      text: "",
      error: readiness.reason,
      provider: readiness.provider,
      model: readiness.model,
    };
    // Log the attempt as 'blocked' (not 'error') so the audit trail can tell
    // "we never called the model" apart from "the model call failed".
    logCall(agentKey, readiness.provider ?? "", readiness.model ?? "", userPrompt, {
      status: "blocked",
      error: readiness.reason,
      latencyMs: Date.now() - started,
    });
    return result;
  }

  const provider = one<ProviderRow>("SELECT * FROM providers WHERE id = ?", [agent.provider_id!])!;
  const model = agent.model || provider.default_model;
  const apiKey = readKey(provider.api_key_env);
  const maxTokens = opts.maxTokens ?? agent.token_budget ?? 2000;

  const messages: ChatMessage[] = [
    ...(agent.system_prompt
      ? [{ role: "system" as const, content: agent.system_prompt }]
      : []),
    { role: "user" as const, content: userPrompt },
  ];

  const cacheKey = sha256(`${agentKey}|${model}|${userPrompt}`);
  if (opts.useCache !== false) {
    const hit = one<{ response_preview: string; created_at: string }>(
      `SELECT response_preview, created_at FROM ai_calls
       WHERE cache_key = ? AND status = 'ok'
         AND created_at > datetime('now', ?)
       ORDER BY created_at DESC LIMIT 1`,
      [cacheKey, `-${CACHE_TTL_MINUTES} minutes`]
    );
    if (hit) {
      logCall(agentKey, provider.name, model, userPrompt, {
        status: "cached",
        responsePreview: hit.response_preview,
        latencyMs: Date.now() - started,
        cacheKey,
      });
      return {
        ok: true,
        real: true,
        text: hit.response_preview,
        cached: true,
        provider: provider.name,
        model,
        latencyMs: Date.now() - started,
      };
    }
  }

  let lastError = "";
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    if (opts.signal?.aborted) {
      logCall(agentKey, provider.name, model, userPrompt, {
        status: "cancelled",
        error: "用户取消",
        latencyMs: Date.now() - started,
      });
      return { ok: false, real: false, text: "", error: "调用已取消" };
    }
    try {
      const out =
        provider.kind === "claude"
          ? await callAnthropic(
              provider.base_url,
              apiKey!,
              model,
              messages,
              maxTokens,
              opts.timeoutMs
            )
          : await callOpenAiCompatible(
              provider.base_url,
              apiKey,
              model,
              messages,
              maxTokens,
              opts.timeoutMs
            );

      if (!out.text || out.text.trim().length === 0) {
        throw new Error("模型返回空内容");
      }
      logCall(agentKey, provider.name, model, userPrompt, {
        status: "ok",
        promptTokens: out.prompt,
        completionTokens: out.completion,
        responsePreview: out.text,
        latencyMs: Date.now() - started,
        cacheKey,
      });
      return {
        ok: true,
        real: true,
        text: out.text,
        tokens: { prompt: out.prompt, completion: out.completion },
        latencyMs: Date.now() - started,
        provider: provider.name,
        model,
      };
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
      if (attempt < MAX_RETRIES) {
        await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
      }
    }
  }

  logCall(agentKey, provider.name, model, userPrompt, {
    status: "error",
    error: lastError,
    latencyMs: Date.now() - started,
  });
  return {
    ok: false,
    real: false,
    text: "",
    error: lastError,
    provider: provider.name,
    model,
  };
}

function logCall(
  agentKey: string,
  provider: string,
  model: string,
  prompt: string,
  meta: {
    status: string;
    promptTokens?: number;
    completionTokens?: number;
    latencyMs?: number;
    responsePreview?: string;
    error?: string;
    cacheKey?: string;
  }
) {
  try {
    run(
      `INSERT INTO ai_calls
        (agent_key, provider, model, status, prompt_tokens, completion_tokens, latency_ms,
         request_preview, response_preview, error, cache_key)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      [
        agentKey,
        provider,
        model,
        meta.status,
        meta.promptTokens ?? 0,
        meta.completionTokens ?? 0,
        meta.latencyMs ?? 0,
        prompt.slice(0, 500),
        (meta.responsePreview ?? "").slice(0, 2000),
        meta.error ?? null,
        meta.cacheKey ?? null,
      ]
    );
  } catch {
    // logging must never break the caller
  }
}

export function recentCalls(limit = 50) {
  return all(
    `SELECT id, agent_key, provider, model, status, prompt_tokens, completion_tokens,
            latency_ms, error, created_at
     FROM ai_calls ORDER BY id DESC LIMIT ?`,
    [limit]
  );
}

export function usageSummary() {
  const totals = one<{
    calls: number;
    ok: number;
    errors: number;
    blocked: number;
    cached: number;
    prompt_tokens: number;
    completion_tokens: number;
    avg_latency: number;
  }>(
    `SELECT COUNT(*) AS calls,
            SUM(CASE WHEN status='ok' THEN 1 ELSE 0 END) AS ok,
            SUM(CASE WHEN status='error' THEN 1 ELSE 0 END) AS errors,
            SUM(CASE WHEN status='blocked' THEN 1 ELSE 0 END) AS blocked,
            SUM(CASE WHEN status='cached' THEN 1 ELSE 0 END) AS cached,
            COALESCE(SUM(prompt_tokens),0) AS prompt_tokens,
            COALESCE(SUM(completion_tokens),0) AS completion_tokens,
            COALESCE(AVG(NULLIF(latency_ms,0)),0) AS avg_latency
     FROM ai_calls`
  );
  return totals;
}

export function dbHandle() {
  return getDb();
}
