import { all, one, run } from "@/db";
import { redactText } from "@/lib/pipeline/pii";
import { getTelemetryBus } from "./bus";
import type {
  EmitEventInput,
  PipelineEvent,
  PipelineRun,
  PipelineRunKind,
  PipelineRunStatus,
  PipelineRunTrigger,
  RunSummary,
  TelemetryGlobalStats,
} from "./types";

export function startRun(
  kind: PipelineRunKind,
  trigger: PipelineRunTrigger = "manual"
): number {
  const startedAt = new Date().toISOString();
  const res = run(
    `INSERT INTO pipeline_runs (kind, trigger, status, started_at, summary_json)
     VALUES (?, ?, 'running', ?, '{}')`,
    [kind, trigger, startedAt]
  );
  return Number(res.lastInsertRowid);
}

export function emitEvent(runId: number, input: EmitEventInput): PipelineEvent {
  const ts = new Date().toISOString();
  const seqRow = one<{ next_seq: number }>(
    `SELECT COALESCE(MAX(seq), 0) + 1 AS next_seq FROM pipeline_events WHERE run_id = ?`,
    [runId]
  );
  const seq = seqRow?.next_seq ?? 1;
  const safeMessage = redactText(input.message);
  const dataJson = JSON.stringify(input.data ?? {});

  const res = run(
    `INSERT INTO pipeline_events
      (run_id, seq, ts, stage, status, item_ref, source, bytes_in, bytes_out, duration_ms, message, data_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      runId,
      seq,
      ts,
      input.stage,
      input.status,
      input.itemRef ?? null,
      input.source ?? null,
      input.bytesIn ?? null,
      input.bytesOut ?? null,
      input.durationMs ?? null,
      safeMessage,
      dataJson,
    ]
  );

  const event: PipelineEvent = {
    id: Number(res.lastInsertRowid),
    run_id: runId,
    seq,
    ts,
    stage: input.stage,
    status: input.status,
    item_ref: input.itemRef ?? null,
    source: input.source ?? null,
    bytes_in: input.bytesIn ?? null,
    bytes_out: input.bytesOut ?? null,
    duration_ms: input.durationMs ?? null,
    message: safeMessage,
    data_json: dataJson,
  };

  getTelemetryBus().publish(event);
  return event;
}

export function finishRun(
  runId: number,
  status?: PipelineRunStatus
): RunSummary {
  const events = all<PipelineEvent>(
    `SELECT * FROM pipeline_events WHERE run_id = ? ORDER BY seq ASC`,
    [runId]
  );
  const runRow = one<PipelineRun>(`SELECT * FROM pipeline_runs WHERE id = ?`, [
    runId,
  ]);

  let itemsIngested = 0;
  let kept = 0;
  let dropped = 0;
  let blocked = 0;
  let warned = 0;
  let committed = 0;
  let errors = 0;
  let bytesIn = 0;
  let bytesOut = 0;

  for (const ev of events) {
    if (ev.stage === "INGEST" && ev.status === "start") itemsIngested++;
    if (ev.status === "kept") kept++;
    if (ev.status === "dropped") dropped++;
    if (ev.status === "blocked") blocked++;
    if (ev.status === "warn") warned++;
    if (ev.stage === "COMMIT" && ev.status === "ok") committed++;
    if (ev.stage === "ERROR" || ev.status === "error") errors++;
    if (ev.stage === "CLEAN" && ev.status === "ok") {
      if (typeof ev.bytes_in === "number") bytesIn += ev.bytes_in;
      if (typeof ev.bytes_out === "number") bytesOut += ev.bytes_out;
    }
  }

  const finishedAt = new Date().toISOString();
  const durationMs = runRow
    ? Math.max(0, Date.parse(finishedAt) - Date.parse(runRow.started_at))
    : 0;

  const summary: RunSummary = {
    total_events: events.length,
    items_ingested: itemsIngested,
    kept,
    dropped,
    blocked,
    warned,
    committed,
    errors,
    bytes_in: bytesIn,
    bytes_out: bytesOut,
    bytes_saved: Math.max(0, bytesIn - bytesOut),
    duration_ms: Number.isFinite(durationMs) ? durationMs : 0,
  };

  const finalStatus: PipelineRunStatus =
    status ??
    (errors > 0
      ? committed > 0 || kept > 0
        ? "partial"
        : "failed"
      : "succeeded");

  run(
    `UPDATE pipeline_runs SET status = ?, finished_at = ?, summary_json = ? WHERE id = ?`,
    [finalStatus, finishedAt, JSON.stringify(summary), runId]
  );

  return summary;
}

export function listRuns(limit = 30, offset = 0): PipelineRun[] {
  return all<PipelineRun>(
    `SELECT * FROM pipeline_runs ORDER BY id DESC LIMIT ? OFFSET ?`,
    [limit, offset]
  );
}

export function getRunWithEvents(runId: number): {
  run: PipelineRun;
  events: PipelineEvent[];
} | null {
  const r = one<PipelineRun>(`SELECT * FROM pipeline_runs WHERE id = ?`, [
    runId,
  ]);
  if (!r) return null;
  const events = all<PipelineEvent>(
    `SELECT * FROM pipeline_events WHERE run_id = ? ORDER BY seq ASC`,
    [runId]
  );
  return { run: r, events };
}

export function listEventsSince(sinceId: number, limit = 200): PipelineEvent[] {
  return all<PipelineEvent>(
    `SELECT * FROM pipeline_events WHERE id > ? ORDER BY id ASC LIMIT ?`,
    [sinceId, limit]
  );
}

export function getGlobalStats(): TelemetryGlobalStats {
  const runsTotal =
    one<{ c: number }>(`SELECT COUNT(*) AS c FROM pipeline_runs`)?.c ?? 0;
  const eventsTotal =
    one<{ c: number }>(`SELECT COUNT(*) AS c FROM pipeline_events`)?.c ?? 0;
  const knowledgeNodes =
    one<{ c: number }>(`SELECT COUNT(*) AS c FROM knowledge_nodes`)?.c ?? 0;
  const knowledgeVerified =
    one<{ c: number }>(
      `SELECT COUNT(*) AS c FROM knowledge_nodes WHERE confidence = 'verified'`
    )?.c ?? 0;
  const knowledgeRelations =
    one<{ c: number }>(`SELECT COUNT(*) AS c FROM knowledge_relations`)?.c ?? 0;
  const inspirationsTotal =
    one<{ c: number }>(`SELECT COUNT(*) AS c FROM inspirations`)?.c ?? 0;
  const stagedPending =
    one<{ c: number }>(
      `SELECT COUNT(*) AS c FROM ingest_items WHERE state = 'staged'`
    )?.c ?? 0;
  const topicsTotal =
    one<{ c: number }>(`SELECT COUNT(*) AS c FROM topics`)?.c ?? 0;
  const contentsTotal =
    one<{ c: number }>(`SELECT COUNT(*) AS c FROM contents`)?.c ?? 0;

  const cleanAgg = one<{ bin: number; bout: number }>(
    `SELECT COALESCE(SUM(bytes_in), 0) AS bin, COALESCE(SUM(bytes_out), 0) AS bout
     FROM pipeline_events WHERE stage = 'CLEAN' AND status = 'ok'`
  ) ?? { bin: 0, bout: 0 };

  const dedupKept =
    one<{ c: number }>(
      `SELECT COUNT(*) AS c FROM pipeline_events WHERE stage = 'DEDUP' AND status = 'kept'`
    )?.c ?? 0;
  const dedupDropped =
    one<{ c: number }>(
      `SELECT COUNT(*) AS c FROM pipeline_events WHERE stage = 'DEDUP' AND status = 'dropped'`
    )?.c ?? 0;
  const piiWarn =
    one<{ c: number }>(
      `SELECT COUNT(*) AS c FROM pipeline_events WHERE stage = 'PII_GATE' AND status = 'warn'`
    )?.c ?? 0;
  const piiBlocked =
    one<{ c: number }>(
      `SELECT COUNT(*) AS c FROM pipeline_events WHERE stage = 'PII_GATE' AND status = 'blocked'`
    )?.c ?? 0;

  const sourcesBreakdown = all<{ source: string; count: number }>(
    `SELECT COALESCE(source, 'unknown') AS source, COUNT(*) AS count
     FROM pipeline_events WHERE stage = 'INGEST' AND status = 'start'
     GROUP BY COALESCE(source, 'unknown')
     ORDER BY count DESC`
  );

  return {
    runs_total: runsTotal,
    events_total: eventsTotal,
    knowledge_nodes: knowledgeNodes,
    knowledge_verified: knowledgeVerified,
    knowledge_relations: knowledgeRelations,
    inspirations_total: inspirationsTotal,
    staged_pending: stagedPending,
    topics_total: topicsTotal,
    contents_total: contentsTotal,
    bytes_in_total: cleanAgg.bin,
    bytes_out_total: cleanAgg.bout,
    bytes_saved_total: Math.max(0, cleanAgg.bin - cleanAgg.bout),
    dedup_kept: dedupKept,
    dedup_dropped: dedupDropped,
    pii_warn: piiWarn,
    pii_blocked: piiBlocked,
    sources_breakdown: sourcesBreakdown,
  };
}
