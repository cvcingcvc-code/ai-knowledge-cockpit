import { storageReport } from "@/lib/paths";
import { listAgents, listProviders, recentCalls, usageSummary, checkReadiness } from "@/lib/ai/provider";
import { listBackups } from "@/lib/backup/service";
import { all } from "@/db";
import { PageHeader } from "@/components/ui/primitives";
import { SettingsClient } from "./settings-client";

export const dynamic = "force-dynamic";

export default function SettingsPage() {
  const storage = storageReport();
  const providers = listProviders().map((p) => ({
    ...p,
    has_key: p.kind === "ollama" ? true : Boolean(process.env[p.api_key_env]?.trim()),
  }));
  const agents = listAgents().map((a) => ({ ...a, readiness: checkReadiness(a.key) }));
  const calls = recentCalls(30);
  const summary = usageSummary();
  const backups = listBackups();
  const settings = all<{ key: string; value: string }>("SELECT * FROM settings ORDER BY key");

  return (
    <div>
      <PageHeader
        title="系统设置"
        description="模型接入、数据位置与备份。所有密钥只从环境变量读取，不写入数据库与 Git。"
      />
      <SettingsClient
        storage={storage}
        providers={providers as never}
        agents={agents as never}
        calls={calls as never}
        summary={summary as never}
        backups={backups as never}
        settings={settings}
        envHints={providers.map((p) => ({ name: p.name, env: p.api_key_env, kind: p.kind }))}
      />
    </div>
  );
}
