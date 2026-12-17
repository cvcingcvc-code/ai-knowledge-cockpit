export type PipelineRunKind =
  | "upload"
  | "inspiration"
  | "source_sync"
  | "feed_fetch"
  | "external_import"
  | "x_collect"
  | "kb_absorb"
  | "topic"
  | "content"
  | "publish";

export type PipelineRunTrigger = "manual" | "schedule" | "api";

export type PipelineRunStatus = "running" | "succeeded" | "failed" | "partial";

export type PipelineStage =
  | "INGEST"
  | "DEDUP"
  | "EXTRACT"
  | "CLEAN"
  | "PII_GATE"
  | "STRUCTURE"
  | "LINK"
  | "SCORE"
  | "STAGE"
  | "COMMIT"
  | "TOPIC"
  | "CONTENT"
  | "REVIEW_METRIC"
  | "ERROR";

export type PipelineEventStatus =
  | "start"
  | "ok"
  | "kept"
  | "dropped"
  | "blocked"
  | "warn"
  | "error";

export interface PipelineRun {
  id: number;
  kind: PipelineRunKind;
  trigger: PipelineRunTrigger;
  status: PipelineRunStatus;
  started_at: string;
  finished_at: string | null;
  summary_json: string;
}

export interface PipelineEvent {
  id: number;
  run_id: number;
  seq: number;
  ts: string;
  stage: PipelineStage;
  status: PipelineEventStatus;
  item_ref: string | null;
  source: string | null;
  bytes_in: number | null;
  bytes_out: number | null;
  duration_ms: number | null;
  message: string;
  data_json: string;
}

export interface EmitEventInput {
  stage: PipelineStage;
  status: PipelineEventStatus;
  itemRef?: string | null;
  source?: string | null;
  bytesIn?: number | null;
  bytesOut?: number | null;
  durationMs?: number | null;
  message: string;
  data?: Record<string, unknown>;
}

export interface RunSummary {
  total_events: number;
  items_ingested: number;
  kept: number;
  dropped: number;
  blocked: number;
  warned: number;
  committed: number;
  errors: number;
  bytes_in: number;
  bytes_out: number;
  bytes_saved: number;
  duration_ms: number;
}

export interface TelemetryGlobalStats {
  runs_total: number;
  events_total: number;
  knowledge_nodes: number;
  knowledge_verified: number;
  knowledge_relations: number;
  inspirations_total: number;
  staged_pending: number;
  topics_total: number;
  contents_total: number;
  bytes_in_total: number;
  bytes_out_total: number;
  bytes_saved_total: number;
  dedup_kept: number;
  dedup_dropped: number;
  pii_warn: number;
  pii_blocked: number;
  sources_breakdown: Array<{ source: string; count: number }>;
}
