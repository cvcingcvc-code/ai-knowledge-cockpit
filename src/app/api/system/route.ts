import { NextRequest } from "next/server";
import { asObject, bad, num, ok, serverError, str } from "@/lib/api";
import { all, one, run } from "@/db";
import { checkReadiness, invokeAgent, listAgents, listProviders, recentCalls, usageSummary } from "@/lib/ai/provider";

export const dynamic = "force-dynamic";

export async function GET() {
  const providers = listProviders().map((p) => ({
    ...p,
    has_key: p.kind === "ollama" ? true : Boolean(process.env[p.api_key_env]?.trim()),
  }));
  const agents = listAgents().map((a) => ({
    ...a,
    readiness: checkReadiness(a.key),
  }));

  // Token budget usage over the last 24h, per agent
  const usage24h = all<{ agent_key: string; calls: number; tokens: number }>(
    `SELECT agent_key, COUNT(*) AS calls,
            COALESCE(SUM(prompt_tokens + completion_tokens),0) AS tokens
     FROM ai_calls WHERE created_at > datetime('now','-1 day')
     GROUP BY agent_key`
  );

  return ok({
    providers,
    agents,
    usage24h,
    summary: usageSummary(),
    recentCalls: recentCalls(50),
    storage: (() => {
      const { storageReport } = require("@/lib/paths") as typeof import("@/lib/paths");
      return storageReport();
    })(),
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = asObject(await req.json());
    const action = str(body.action, "test");

    if (action === "test") {
      const agentKey = str(body.agentKey, "writer");
      const result = await invokeAgent(
        agentKey,
        "请回复一句不超过 20 字的中文确认语，用于连通性测试。",
        { maxTokens: 60, useCache: false }
      );
      return ok({
        ok: result.ok,
        real: result.real,
        text: result.text,
        error: result.error,
        provider: result.provider,
        model: result.model,
        latencyMs: result.latencyMs,
        tokens: result.tokens,
      });
    }

    if (action === "update-agent") {
      const key = str(body.key);
      if (!key) return bad("缺少 agent key");
      const fields: string[] = [];
      const args: unknown[] = [];
      if (typeof body.model === "string") { fields.push("model = ?"); args.push(body.model); }
      if (typeof body.system_prompt === "string") { fields.push("system_prompt = ?"); args.push(body.system_prompt); }
      if (typeof body.token_budget === "number") { fields.push("token_budget = ?"); args.push(body.token_budget); }
      if (typeof body.enabled === "boolean") { fields.push("enabled = ?"); args.push(body.enabled ? 1 : 0); }
      if (typeof body.provider_id === "number") { fields.push("provider_id = ?"); args.push(body.provider_id); }
      if (!fields.length) return bad("没有可更新的字段");
      args.push(key);
      run(`UPDATE agents SET ${fields.join(", ")} WHERE key = ?`, args);
      return ok({ ok: true });
    }

    if (action === "update-provider") {
      const id = num(body.id);
      if (!id) return bad("缺少 provider id");
      const fields: string[] = [];
      const args: unknown[] = [];
      if (typeof body.base_url === "string") { fields.push("base_url = ?"); args.push(body.base_url.trim()); }
      if (typeof body.api_key_env === "string") { fields.push("api_key_env = ?"); args.push(body.api_key_env.trim()); }
      if (typeof body.default_model === "string") { fields.push("default_model = ?"); args.push(body.default_model.trim()); }
      if (typeof body.enabled === "boolean") { fields.push("enabled = ?"); args.push(body.enabled ? 1 : 0); }
      if (!fields.length) return bad("没有可更新的字段");
      args.push(id);
      run(`UPDATE providers SET ${fields.join(", ")} WHERE id = ?`, args);
      return ok({ ok: true });
    }

    if (action === "cancel-stale") {
      // Cancel jobs that are stuck in running for too long (interrupted server restarts)
      const info = run(
        "UPDATE jobs SET status='cancelled', error='服务重启导致中断', updated_at=datetime('now') WHERE status='running' AND updated_at < datetime('now','-10 minutes')"
      );
      return ok({ cancelled: info.changes });
    }

    return bad("未知操作");
  } catch (err) {
    return serverError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = asObject(await req.json());
    const settings = body.settings as Record<string, string> | undefined;
    if (!settings) return bad("缺少 settings");
    for (const [k, v] of Object.entries(settings)) {
      run("INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", [k, String(v)]);
    }
    return ok({ ok: true });
  } catch (err) {
    return serverError(err);
  }
}
