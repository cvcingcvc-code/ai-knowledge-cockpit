"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  HardDrive, KeyRound, Bot, Activity, Database, Download, Upload,
  ShieldCheck, Loader2, CheckCircle2, XCircle, AlertTriangle, Save, FolderTree,
} from "lucide-react";
import clsx from "clsx";

interface Provider {
  id: number; name: string; kind: string; base_url: string; api_key_env: string;
  default_model: string; enabled: number; has_key: boolean;
}
interface Agent {
  id: number; key: string; name: string; description: string; provider_id: number | null;
  model: string; system_prompt: string; token_budget: number; permissions: string; enabled: number;
  provider_name: string | null;
  readiness: { ready: boolean; reason: string };
}
interface Call {
  id: number; agent_key: string; provider: string; model: string; status: string;
  prompt_tokens: number; completion_tokens: number; latency_ms: number; error: string | null; created_at: string;
}
interface Backup { name: string; sizeMB: number; files?: number; createdAt: string }

export function SettingsClient({
  storage,
  providers,
  agents,
  calls,
  summary,
  backups,
  settings,
  envHints,
}: {
  storage: { projectRoot: string; dataDir: string; filesDir: string; backupDir: string; dbPath: string };
  providers: Provider[];
  agents: Agent[];
  calls: Call[];
  summary: { calls: number; ok: number | null; errors: number | null; blocked: number | null; cached: number | null; prompt_tokens: number; completion_tokens: number; avg_latency: number };
  backups: Backup[];
  settings: { key: string; value: string }[];
  envHints: { name: string; env: string; kind: string }[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [tab, setTab] = useState<"storage" | "models" | "backup" | "agent">("storage");
  const [testing, setTesting] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<Record<string, { ok: boolean; text: string; real: boolean }>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [importText, setImportText] = useState("");
  const [importMsg, setImportMsg] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [promptDraft, setPromptDraft] = useState("");
  const [budgetDraft, setBudgetDraft] = useState(0);

  const refresh = () => startTransition(() => router.refresh());

  async function testAgent(key: string) {
    setTesting(key);
    try {
      const res = await fetch("/api/system", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "test", agentKey: key }),
      });
      const json = await res.json();
      setTestResult((r) => ({ ...r, [key]: { ok: json.ok, real: json.real, text: json.ok ? `${json.text}（${json.provider}/${json.model}, ${json.latencyMs}ms）` : json.error } }));
    } finally {
      setTesting(null);
    }
  }

  async function doBackup() {
    setBusy("backup");
    try {
      const res = await fetch("/api/data", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "backup" }),
      });
      const json = await res.json();
      setImportMsg(json.ok ? `备份完成：${json.relativeDir}（${json.sizeMB} MB / ${json.files} 个文件）` : `备份失败：${json.error}`);
      refresh();
    } finally {
      setBusy(null);
    }
  }

  async function doExport() {
    setBusy("export");
    try {
      const res = await fetch("/api/data", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "export" }),
      });
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `ai-creator-lab-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setBusy(null);
    }
  }

  async function doImport() {
    setImportMsg("");
    let parsed: unknown;
    try {
      parsed = JSON.parse(importText);
    } catch {
      setImportMsg("JSON 解析失败，请检查文件内容");
      return;
    }
    setBusy("import");
    try {
      const res = await fetch("/api/data", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "import", dump: parsed }),
      });
      const json = await res.json();
      if (res.ok) {
        const lines = Object.entries(json.imported as Record<string, number>)
          .filter(([, v]) => v > 0)
          .map(([k, v]) => `${k}: ${v}`)
          .join("，");
        setImportMsg(`导入完成 — ${lines || "无数据"}${json.skipped?.length ? `；跳过 ${json.skipped.length} 行` : ""}`);
        refresh();
      } else {
        setImportMsg(json.error ?? "导入失败");
      }
    } finally {
      setBusy(null);
    }
  }

  async function saveAgent(key: string) {
    await fetch("/api/system", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "update-agent", key, system_prompt: promptDraft, token_budget: budgetDraft }),
    });
    setEditing(null);
    refresh();
  }

  const tabs = [
    { key: "storage" as const, label: "数据与存储", icon: HardDrive },
    { key: "models" as const, label: "模型接入", icon: KeyRound },
    { key: "agent" as const, label: "Agent 配置", icon: Bot },
    { key: "backup" as const, label: "备份与迁移", icon: Database },
  ];

  return (
    <div>
      <div className="flex flex-wrap gap-1.5">
        {tabs.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={clsx(
                "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs transition-colors",
                tab === t.key ? "bg-accent-600 text-white" : "bg-ink-100 text-ink-600 hover:bg-ink-200 dark:bg-ink-800 dark:text-ink-300"
              )}
            >
              <Icon size={13} /> {t.label}
            </button>
          );
        })}
      </div>

      {tab === "storage" && (
        <div className="mt-3 space-y-3">
          <section className="card-pad">
            <div className="flex items-center gap-2">
              <FolderTree size={15} className="text-accent-600" />
              <h2 className="section-title">实际存储位置</h2>
              <span className="chip">全部在项目盘内</span>
            </div>
            <p className="mt-1 text-[11px] text-ink-400">
              以下路径由程序运行时通过 process.cwd() 推导，代码中没有硬编码任何盘符，因此整个项目文件夹可以直接复制到其他电脑。
            </p>
            <dl className="mt-2.5 space-y-1.5 text-[11px]">
              {[
                ["项目根目录", storage.projectRoot],
                ["数据目录", storage.dataDir],
                ["SQLite 数据库", storage.dbPath],
                ["附件目录", storage.filesDir],
                ["备份目录", storage.backupDir],
              ].map(([label, val]) => (
                <div key={label} className="flex flex-wrap gap-2 rounded bg-ink-50 px-2 py-1.5 dark:bg-ink-800/50">
                  <dt className="w-28 shrink-0 text-ink-400">{label}</dt>
                  <dd className="min-w-0 flex-1 break-all font-mono text-[10.5px] text-ink-700 dark:text-ink-300">{val}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-2 text-[10.5px] text-ink-400">
              可用 <code className="rounded bg-ink-100 px-1 dark:bg-ink-800">npm run verify:storage</code> 打印磁盘占用报告，并用{" "}
              <code className="rounded bg-ink-100 px-1 dark:bg-ink-800">AI_LAB_DATA_DIR</code> 环境变量把数据目录搬到别处。
            </p>
          </section>

          <section className="card-pad">
            <div className="flex items-center gap-2">
              <Activity size={15} className="text-accent-600" />
              <h2 className="section-title">模型调用统计（真实记录）</h2>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-5">
              {[
                ["总尝试", summary.calls],
                ["成功", summary.ok],
                ["缓存命中", summary.cached],
                ["未配置密钥(已阻止)", summary.blocked],
                ["调用失败", summary.errors],
              ].map(([l, v]) => (
                <div key={String(l)} className="rounded-lg bg-ink-50 px-2.5 py-2 dark:bg-ink-800/50">
                  <p className="text-[10px] text-ink-400">{l}</p>
                  <p className="mt-0.5 text-sm font-semibold tabular-nums text-ink-800 dark:text-ink-100">{v ?? 0}</p>
                </div>
              ))}
            </div>
            <p className="mt-2 text-[10.5px] text-ink-400">
              Token 累计：prompt {summary.prompt_tokens} / completion {summary.completion_tokens} · 平均延迟{" "}
              {Math.round(summary.avg_latency)} ms
            </p>
          </section>

          <section className="card-pad">
            <h2 className="section-title">环境变量检查</h2>
            <p className="mt-0.5 text-[11px] text-ink-400">密钥只从环境变量读取，不写入数据库、不进入 Git</p>
            <ul className="mt-2 space-y-1">
              {envHints.map((h) => {
                const p = providers.find((x) => x.name === h.name);
                return (
                  <li key={h.name} className="flex items-center gap-2 rounded px-1.5 py-1 text-[11px]">
                    {p?.has_key ? (
                      <CheckCircle2 size={12} className="text-accent-600" />
                    ) : (
                      <XCircle size={12} className="text-ink-300" />
                    )}
                    <span className="text-ink-700 dark:text-ink-300">{h.name}</span>
                    <code className="rounded bg-ink-100 px-1 text-[10px] text-ink-500 dark:bg-ink-800 dark:text-ink-400">{h.env || "（本地模型，无需密钥）"}</code>
                    {p?.has_key ? <span className="ml-auto text-accent-600">已检测到</span> : <span className="ml-auto text-ink-400">未设置</span>}
                  </li>
                );
              })}
            </ul>
            <p className="mt-2 rounded-md bg-ink-50 px-2 py-1.5 text-[10.5px] leading-4 text-ink-500 dark:bg-ink-800/50 dark:text-ink-400">
              设置方式（PowerShell 当前会话）：<code className="font-mono">$env:OPENAI_API_KEY=&quot;sk-...&quot;</code>；
              永久设置请用系统环境变量界面。本项目不提供网页端密钥输入，避免密钥落盘。
            </p>
          </section>
        </div>
      )}

      {tab === "models" && (
        <div className="mt-3 space-y-2.5">
          {providers.map((p) => (
            <div key={p.id} className="card-pad">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-[13px] font-semibold text-ink-800 dark:text-ink-100">{p.name}</h3>
                <span className="chip">{p.kind}</span>
                {p.has_key ? (
                  <span className="chip-accent"><CheckCircle2 size={10} /> 密钥已就绪</span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-md bg-ink-100 px-2 py-0.5 text-[11px] text-ink-500 dark:bg-ink-800">
                    <AlertTriangle size={10} /> 无密钥
                  </span>
                )}
              </div>
              <p className="mt-1 break-all font-mono text-[10.5px] text-ink-400">{p.base_url}</p>
              <div className="mt-1.5 grid gap-1.5 text-[11px] sm:grid-cols-2">
                <div className="flex gap-1.5">
                  <span className="text-ink-400">默认模型</span>
                  <span className="font-mono text-ink-700 dark:text-ink-300">{p.default_model || "未设置"}</span>
                </div>
                <div className="flex gap-1.5">
                  <span className="text-ink-400">密钥变量</span>
                  <span className="font-mono text-ink-700 dark:text-ink-300">{p.api_key_env || "无（本地）"}</span>
                </div>
              </div>
            </div>
          ))}
          <div className="rounded-xl border border-ink-200 bg-ink-50/60 p-3 text-[11px] leading-5 text-ink-500 dark:border-ink-700 dark:bg-ink-800/40 dark:text-ink-400">
            支持 OpenAI 兼容接口（OpenAI / DeepSeek / Ollama / 自定义 Base URL）、Anthropic Claude、Google Gemini。
            自定义服务商可在 <code className="rounded bg-white px-1 dark:bg-ink-900">src/db</code> 的 providers 表中新增，或修改 src/lib/ai/provider.ts 的适配层。
          </div>
        </div>
      )}

      {tab === "agent" && (
        <div className="mt-3 space-y-2.5">
          {agents.map((a) => (
            <div key={a.id} className="card-pad">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-[13px] font-semibold text-ink-800 dark:text-ink-100">{a.name}</h3>
                <code className="rounded bg-ink-100 px-1 text-[10px] text-ink-500 dark:bg-ink-800 dark:text-ink-400">{a.key}</code>
                <span className="chip">{a.permissions}</span>
                {a.readiness.ready ? (
                  <span className="chip-accent">可调用</span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-[11px] text-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
                    <AlertTriangle size={10} /> {a.readiness.reason}
                  </span>
                )}
                <button className="btn ml-auto h-7 py-0.5 text-[11px]" onClick={() => testAgent(a.key)} disabled={testing === a.key}>
                  {testing === a.key ? <Loader2 size={11} className="animate-spin" /> : <Activity size={11} />} 连通性测试
                </button>
              </div>
              <p className="mt-1 text-[11px] text-ink-500 dark:text-ink-400">{a.description}</p>
              {testResult[a.key] && (
                <p className={clsx("mt-1.5 rounded px-2 py-1 text-[11px]", testResult[a.key].ok ? "bg-accent-50 text-accent-800 dark:bg-accent-950/40 dark:text-accent-200" : "bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-200")}>
                  {testResult[a.key].real ? "真实调用 · " : "未执行调用 · "}
                  {testResult[a.key].text}
                </p>
              )}

              {editing === a.key ? (
                <div className="mt-2">
                  <label className="label">System Prompt</label>
                  <textarea className="textarea text-[11.5px]" rows={5} value={promptDraft} onChange={(e) => setPromptDraft(e.target.value)} />
                  <div className="mt-1.5 flex items-center gap-2">
                    <label className="label mb-0">Token 预算</label>
                    <input type="number" className="input h-7 w-24 py-0.5 text-xs" value={budgetDraft} onChange={(e) => setBudgetDraft(Number(e.target.value))} />
                  </div>
                  <div className="mt-1.5 flex gap-2">
                    <button className="btn-primary h-7 py-0.5 text-[11px]" onClick={() => saveAgent(a.key)}><Save size={11} /> 保存</button>
                    <button className="btn h-7 py-0.5 text-[11px]" onClick={() => setEditing(null)}>取消</button>
                  </div>
                </div>
              ) : (
                <div className="mt-1.5 flex items-center gap-2">
                  <span className="text-[10.5px] text-ink-400">Token 预算 {a.token_budget}</span>
                  <button
                    className="btn-ghost h-6 py-0 text-[10.5px]"
                    onClick={() => {
                      setEditing(a.key);
                      setPromptDraft(a.system_prompt);
                      setBudgetDraft(a.token_budget);
                    }}
                  >
                    编辑提示词
                  </button>
                </div>
              )}
            </div>
          ))}

          <section className="card-pad">
            <h2 className="section-title">最近调用记录（{calls.length}）</h2>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[620px] text-left text-[10.5px]">
                <thead className="text-ink-400">
                  <tr className="border-b border-ink-100 dark:border-ink-800">
                    <th className="py-1.5 pr-2 font-medium">时间</th>
                    <th className="py-1.5 pr-2 font-medium">Agent</th>
                    <th className="py-1.5 pr-2 font-medium">模型</th>
                    <th className="py-1.5 pr-2 font-medium">状态</th>
                    <th className="py-1.5 pr-2 text-right font-medium">Token</th>
                    <th className="py-1.5 pr-2 text-right font-medium">延迟</th>
                  </tr>
                </thead>
                <tbody>
                  {calls.map((c) => (
                    <tr key={c.id} className="border-b border-ink-50 last:border-0 dark:border-ink-800/60">
                      <td className="py-1 pr-2 text-ink-400">{c.created_at.slice(5, 16).replace("T", " ")}</td>
                      <td className="py-1 pr-2 text-ink-600 dark:text-ink-300">{c.agent_key}</td>
                      <td className="max-w-[120px] truncate py-1 pr-2 font-mono text-ink-500">{c.model || "—"}</td>
                      <td className="py-1 pr-2">
                        <span className={clsx(
                          c.status === "ok" ? "text-accent-600" : c.status === "cached" ? "text-sky-600" : "text-amber-600"
                        )}>
                          {c.status === "ok" ? "成功" : c.status === "cached" ? "缓存" : c.status === "cancelled" ? "取消" : "失败"}
                        </span>
                      </td>
                      <td className="py-1 pr-2 text-right tabular-nums text-ink-500">{c.prompt_tokens + c.completion_tokens}</td>
                      <td className="py-1 pr-2 text-right tabular-nums text-ink-400">{c.latency_ms}ms</td>
                    </tr>
                  ))}
                  {calls.length === 0 && <tr><td colSpan={6} className="py-5 text-center text-ink-400">还没有任何模型调用记录</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {tab === "backup" && (
        <div className="mt-3 space-y-3">
          <section className="card-pad">
            <h2 className="section-title">备份、导出与恢复</h2>
            <p className="mt-0.5 text-[11px] text-ink-400">
              备份 = 复制整个 data 目录（数据库 + 附件）；导出 = 全部业务表的 JSON（可跨机器导入）。
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <button className="btn-primary" onClick={doBackup} disabled={busy !== null}>
                {busy === "backup" ? <Loader2 size={13} className="animate-spin" /> : <ShieldCheck size={13} />} 创建完整备份
              </button>
              <button className="btn" onClick={doExport} disabled={busy !== null}>
                {busy === "export" ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />} 导出 JSON
              </button>
            </div>
            {importMsg && <p className="mt-2 rounded bg-ink-50 px-2 py-1.5 text-[11px] text-ink-600 dark:bg-ink-800/50 dark:text-ink-300">{importMsg}</p>}
          </section>

          <section className="card-pad">
            <h2 className="section-title">已有备份（{backups.length}）</h2>
            <ul className="mt-2 space-y-1">
              {backups.map((b) => (
                <li key={b.name} className="flex items-center gap-2 rounded px-1.5 py-1 text-[10.5px] hover:bg-ink-50 dark:hover:bg-ink-800/50">
                  <Database size={11} className="text-ink-400" />
                  <span className="min-w-0 flex-1 truncate font-mono text-ink-600 dark:text-ink-300">{b.name}</span>
                  <span className="shrink-0 text-ink-400">{b.sizeMB} MB</span>
                </li>
              ))}
              {backups.length === 0 && <li className="py-2 text-[11px] text-ink-400">还没有备份</li>}
            </ul>
            <p className="mt-1.5 text-[10px] text-ink-400">
              恢复方式：停掉服务 → 把备份目录内容复制回 <code className="font-mono">data/</code> → 重新启动。详见 MIGRATION_GUIDE.md。
            </p>
          </section>

          <section className="card-pad">
            <h2 className="section-title">从 JSON 导入</h2>
            <p className="mt-0.5 text-[11px] text-ink-400">
              粘贴此前导出的 JSON 内容，将按主键覆盖式导入（INSERT OR REPLACE），并自动重建全文索引。
            </p>
            <textarea
              className="textarea mt-2 font-mono text-[10.5px]"
              rows={7}
              placeholder='{"app":"ai-creator-lab","formatVersion":1,"tables":{...}}'
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
            />
            <button className="btn mt-2" onClick={doImport} disabled={busy !== null || !importText.trim()}>
              {busy === "import" ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />} 执行导入
            </button>
          </section>

          <section className="card-pad">
            <h2 className="section-title">项目设置项</h2>
            <ul className="mt-2 space-y-1 text-[10.5px]">
              {settings.map((s) => (
                <li key={s.key} className="flex items-center gap-2 rounded px-1.5 py-1">
                  <span className="w-32 shrink-0 font-mono text-ink-400">{s.key}</span>
                  <span className="min-w-0 flex-1 truncate text-ink-600 dark:text-ink-300">{s.value}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
      {pending && <p className="mt-2 text-[11px] text-ink-400">刷新中…</p>}
    </div>
  );
}
