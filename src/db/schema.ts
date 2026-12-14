/**
 * Database schema (SQLite). FTS5 virtual tables are created for full-text search.
 * Migrations are applied in order; PRAGMA user_version tracks progress.
 */

export const SCHEMA_VERSION = 4;

/**
 * v1 -> v2: FTS tokenizer changed from `unicode61` to `trigram`.
 * unicode61 never matches inside CJK text (a whole sentence becomes one token),
 * so trigram is required for Chinese full-text search. The FTS tables are
 * external-content tables, so dropping and recreating them loses no business
 * data; the indexes are rebuilt from the base tables immediately afterwards.
 */
export const MIGRATION_V2_SQL = /* sql */ `
DROP TABLE IF EXISTS fts_knowledge;
DROP TABLE IF EXISTS fts_feed;
DROP TABLE IF EXISTS fts_inspiration;
DROP TABLE IF EXISTS fts_contents;
DROP TABLE IF EXISTS fts_assets;
`;

export const SCHEMA_SQL = /* sql */ `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

-- ---------- 02 情报中心 ----------
CREATE TABLE IF NOT EXISTS feed_sources (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  url TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL DEFAULT 'rss',      -- rss | api | docs | manual
  category TEXT NOT NULL DEFAULT 'general',
  enabled INTEGER NOT NULL DEFAULT 1,
  last_fetched_at TEXT,
  last_status TEXT,
  last_error TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS feed_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source_id INTEGER REFERENCES feed_sources(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  url TEXT NOT NULL,
  summary TEXT,
  content TEXT,
  author TEXT,
  category TEXT NOT NULL DEFAULT 'general',
  published_at TEXT,
  fetched_at TEXT NOT NULL DEFAULT (datetime('now')),
  hash TEXT NOT NULL UNIQUE,             -- dedupe key
  is_starred INTEGER NOT NULL DEFAULT 0,
  is_read INTEGER NOT NULL DEFAULT 0,
  converted_node_id INTEGER,             -- set when pushed into knowledge base
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_feed_items_published ON feed_items(published_at DESC);
CREATE INDEX IF NOT EXISTS idx_feed_items_category ON feed_items(category);
CREATE INDEX IF NOT EXISTS idx_feed_items_source ON feed_items(source_id);

-- ---------- 03 知识百科 ----------
CREATE TABLE IF NOT EXISTS knowledge_nodes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  domain TEXT NOT NULL DEFAULT 'general',
  level INTEGER NOT NULL DEFAULT 1,      -- 1 入门 2 进阶 3 深入
  one_liner TEXT NOT NULL DEFAULT '',    -- 一句话解释
  analogy TEXT NOT NULL DEFAULT '',      -- 零基础类比
  principle TEXT NOT NULL DEFAULT '',    -- 技术原理
  use_cases TEXT NOT NULL DEFAULT '',    -- 应用场景
  experiment TEXT NOT NULL DEFAULT '',   -- 可执行实验
  pitfalls TEXT NOT NULL DEFAULT '',     -- 常见误区
  references_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'todo',   -- todo | learning | learned | review
  confidence TEXT NOT NULL DEFAULT 'unverified', -- unverified | verified | disputed
  verified_note TEXT NOT NULL DEFAULT '',
  source_url TEXT,
  source_ref TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_knowledge_domain ON knowledge_nodes(domain);
CREATE INDEX IF NOT EXISTS idx_knowledge_status ON knowledge_nodes(status);

CREATE TABLE IF NOT EXISTS knowledge_relations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  from_id INTEGER NOT NULL REFERENCES knowledge_nodes(id) ON DELETE CASCADE,
  to_id INTEGER NOT NULL REFERENCES knowledge_nodes(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'related',  -- prerequisite | related | extends
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(from_id, to_id, kind)
);

-- ---------- 05 灵感收集箱 ----------
CREATE TABLE IF NOT EXISTS inspirations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  raw_text TEXT NOT NULL,                -- 原始输入，永不被 AI 覆盖
  kind TEXT NOT NULL DEFAULT 'thought',  -- thought | link | screenshot | question | quote | transcript | business
  link_url TEXT,
  attachment_path TEXT,
  tags TEXT NOT NULL DEFAULT '',
  ai_analysis_json TEXT,                 -- AI 辅助分析结果（只读附加，不覆盖原文）
  ai_analysis_at TEXT,
  status TEXT NOT NULL DEFAULT 'inbox',   -- inbox | analyzing | converted | archived
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_inspiration_status ON inspirations(status);

-- ---------- 06 选题研究 ----------
CREATE TABLE IF NOT EXISTS topics (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  angle TEXT NOT NULL DEFAULT '',
  thesis TEXT NOT NULL DEFAULT '',        -- 核心观点
  audience TEXT NOT NULL DEFAULT '',
  score_timeliness INTEGER NOT NULL DEFAULT 0,
  score_usefulness INTEGER NOT NULL DEFAULT 0,
  score_depth INTEGER NOT NULL DEFAULT 0,
  score_accessibility INTEGER NOT NULL DEFAULT 0,
  score_discussion INTEGER NOT NULL DEFAULT 0,
  score_originality INTEGER NOT NULL DEFAULT 0,
  score_duplication INTEGER NOT NULL DEFAULT 0,   -- 越高越危险
  score_verification INTEGER NOT NULL DEFAULT 0,  -- 越高越难核验
  score_note TEXT NOT NULL DEFAULT '',    -- 评分依据
  counter_arguments TEXT NOT NULL DEFAULT '',
  research_notes TEXT NOT NULL DEFAULT '',
  fact_check TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'researching', -- researching | ready | writing | done | dropped
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS topic_knowledge (
  topic_id INTEGER NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
  node_id INTEGER NOT NULL REFERENCES knowledge_nodes(id) ON DELETE CASCADE,
  PRIMARY KEY (topic_id, node_id)
);

CREATE TABLE IF NOT EXISTS topic_inspirations (
  topic_id INTEGER NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
  inspiration_id INTEGER NOT NULL REFERENCES inspirations(id) ON DELETE CASCADE,
  PRIMARY KEY (topic_id, inspiration_id)
);

-- ---------- 07 创作工作室 ----------
CREATE TABLE IF NOT EXISTS contents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  topic_id INTEGER REFERENCES topics(id) ON DELETE SET NULL,
  title TEXT NOT NULL DEFAULT '',
  platform TEXT NOT NULL DEFAULT 'x_post',  -- x_post | x_long | x_thread | xhs | video_script | image_prompt | tutorial | comment_reply | resource
  stage TEXT NOT NULL DEFAULT 'draft',      -- idea | research | thesis | hook | draft | fact_check | review | ready | published
  hook TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  meta_json TEXT NOT NULL DEFAULT '{}',
  word_count INTEGER NOT NULL DEFAULT 0,
  fact_checked INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_contents_topic ON contents(topic_id);
CREATE INDEX IF NOT EXISTS idx_contents_stage ON contents(stage);

-- ---------- 08 资产库 ----------
CREATE TABLE IF NOT EXISTS assets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'post',     -- post | image | script | prompt | experiment | code | material | doc
  content_id INTEGER REFERENCES contents(id) ON DELETE SET NULL,
  body TEXT NOT NULL DEFAULT '',
  file_path TEXT,
  tags TEXT NOT NULL DEFAULT '',
  version INTEGER NOT NULL DEFAULT 1,
  parent_id INTEGER,                     -- version lineage
  published_at TEXT,
  is_locked INTEGER NOT NULL DEFAULT 0,  -- published assets must not be silently overwritten
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_assets_kind ON assets(kind);

-- ---------- 09 复盘 ----------
CREATE TABLE IF NOT EXISTS metrics (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  asset_id INTEGER REFERENCES assets(id) ON DELETE CASCADE,
  platform TEXT NOT NULL DEFAULT '',
  posted_at TEXT NOT NULL,
  impressions INTEGER NOT NULL DEFAULT 0,
  likes INTEGER NOT NULL DEFAULT 0,
  comments INTEGER NOT NULL DEFAULT 0,
  saves INTEGER NOT NULL DEFAULT 0,
  shares INTEGER NOT NULL DEFAULT 0,
  followers_delta INTEGER NOT NULL DEFAULT 0,
  conversions INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'manual', -- manual | api
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(asset_id, platform, posted_at)
);

CREATE TABLE IF NOT EXISTS reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  period TEXT NOT NULL,                  -- daily | weekly | monthly
  period_key TEXT NOT NULL,              -- 2026-12-11 / 2026-W50 / 2026-12
  summary TEXT NOT NULL DEFAULT '',
  learnings TEXT NOT NULL DEFAULT '',
  next_actions TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(period, period_key)
);

-- ---------- 10 模型与 Agent ----------
CREATE TABLE IF NOT EXISTS providers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'openai',   -- openai | deepseek | gemini | claude | ollama | custom
  base_url TEXT NOT NULL DEFAULT '',
  api_key_env TEXT NOT NULL DEFAULT '',  -- env var name, never the key itself
  default_model TEXT NOT NULL DEFAULT '',
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS agents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key TEXT NOT NULL UNIQUE,              -- feed | knowledge | factcheck | inspiration | writer | reviewer
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  provider_id INTEGER REFERENCES providers(id) ON DELETE SET NULL,
  model TEXT NOT NULL DEFAULT '',
  system_prompt TEXT NOT NULL DEFAULT '',
  token_budget INTEGER NOT NULL DEFAULT 4000,
  permissions TEXT NOT NULL DEFAULT 'read',  -- read | suggest | write_own_draft
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS ai_calls (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  agent_key TEXT NOT NULL,
  provider TEXT NOT NULL DEFAULT '',
  model TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'ok',     -- ok | error | cached | cancelled
  prompt_tokens INTEGER NOT NULL DEFAULT 0,
  completion_tokens INTEGER NOT NULL DEFAULT 0,
  latency_ms INTEGER NOT NULL DEFAULT 0,
  request_preview TEXT NOT NULL DEFAULT '',
  response_preview TEXT NOT NULL DEFAULT '',
  error TEXT,
  cache_key TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_ai_calls_created ON ai_calls(created_at DESC);

-- ---------- 后台任务 ----------
CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'queued', -- queued | running | done | error | cancelled
  progress INTEGER NOT NULL DEFAULT 0,
  result_json TEXT,
  error TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---------- 设置 ----------
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT ''
);

-- ---------- 全文搜索 (FTS5) ----------
CREATE VIRTUAL TABLE IF NOT EXISTS fts_knowledge USING fts5(
  title, one_liner, principle, use_cases, pitfalls,
  content='knowledge_nodes', content_rowid='id', tokenize='trigram'
);

CREATE VIRTUAL TABLE IF NOT EXISTS fts_feed USING fts5(
  title, summary, content,
  content='feed_items', content_rowid='id', tokenize='trigram'
);

CREATE VIRTUAL TABLE IF NOT EXISTS fts_inspiration USING fts5(
  raw_text, tags,
  content='inspirations', content_rowid='id', tokenize='trigram'
);

CREATE VIRTUAL TABLE IF NOT EXISTS fts_contents USING fts5(
  title, body,
  content='contents', content_rowid='id', tokenize='trigram'
);

CREATE VIRTUAL TABLE IF NOT EXISTS fts_assets USING fts5(
  title, body, tags,
  content='assets', content_rowid='id', tokenize='trigram'
);

-- ---------- FTS sync triggers ----------
CREATE TRIGGER IF NOT EXISTS trg_knowledge_ai AFTER INSERT ON knowledge_nodes BEGIN
  INSERT INTO fts_knowledge(rowid, title, one_liner, principle, use_cases, pitfalls)
  VALUES (new.id, new.title, new.one_liner, new.principle, new.use_cases, new.pitfalls);
END;
CREATE TRIGGER IF NOT EXISTS trg_knowledge_ad AFTER DELETE ON knowledge_nodes BEGIN
  INSERT INTO fts_knowledge(fts_knowledge, rowid, title, one_liner, principle, use_cases, pitfalls)
  VALUES ('delete', old.id, old.title, old.one_liner, old.principle, old.use_cases, old.pitfalls);
END;
CREATE TRIGGER IF NOT EXISTS trg_knowledge_au AFTER UPDATE ON knowledge_nodes BEGIN
  INSERT INTO fts_knowledge(fts_knowledge, rowid, title, one_liner, principle, use_cases, pitfalls)
  VALUES ('delete', old.id, old.title, old.one_liner, old.principle, old.use_cases, old.pitfalls);
  INSERT INTO fts_knowledge(rowid, title, one_liner, principle, use_cases, pitfalls)
  VALUES (new.id, new.title, new.one_liner, new.principle, new.use_cases, new.pitfalls);
END;

CREATE TRIGGER IF NOT EXISTS trg_feed_ai AFTER INSERT ON feed_items BEGIN
  INSERT INTO fts_feed(rowid, title, summary, content)
  VALUES (new.id, new.title, coalesce(new.summary,''), coalesce(new.content,''));
END;
CREATE TRIGGER IF NOT EXISTS trg_feed_ad AFTER DELETE ON feed_items BEGIN
  INSERT INTO fts_feed(fts_feed, rowid, title, summary, content)
  VALUES ('delete', old.id, old.title, coalesce(old.summary,''), coalesce(old.content,''));
END;
CREATE TRIGGER IF NOT EXISTS trg_feed_au AFTER UPDATE ON feed_items BEGIN
  INSERT INTO fts_feed(fts_feed, rowid, title, summary, content)
  VALUES ('delete', old.id, old.title, coalesce(old.summary,''), coalesce(old.content,''));
  INSERT INTO fts_feed(rowid, title, summary, content)
  VALUES (new.id, new.title, coalesce(new.summary,''), coalesce(new.content,''));
END;

CREATE TRIGGER IF NOT EXISTS trg_insp_ai AFTER INSERT ON inspirations BEGIN
  INSERT INTO fts_inspiration(rowid, raw_text, tags) VALUES (new.id, new.raw_text, new.tags);
END;
CREATE TRIGGER IF NOT EXISTS trg_insp_ad AFTER DELETE ON inspirations BEGIN
  INSERT INTO fts_inspiration(fts_inspiration, rowid, raw_text, tags) VALUES ('delete', old.id, old.raw_text, old.tags);
END;
CREATE TRIGGER IF NOT EXISTS trg_insp_au AFTER UPDATE ON inspirations BEGIN
  INSERT INTO fts_inspiration(fts_inspiration, rowid, raw_text, tags) VALUES ('delete', old.id, old.raw_text, old.tags);
  INSERT INTO fts_inspiration(rowid, raw_text, tags) VALUES (new.id, new.raw_text, new.tags);
END;

CREATE TRIGGER IF NOT EXISTS trg_content_ai AFTER INSERT ON contents BEGIN
  INSERT INTO fts_contents(rowid, title, body) VALUES (new.id, new.title, new.body);
END;
CREATE TRIGGER IF NOT EXISTS trg_content_ad AFTER DELETE ON contents BEGIN
  INSERT INTO fts_contents(fts_contents, rowid, title, body) VALUES ('delete', old.id, old.title, old.body);
END;
CREATE TRIGGER IF NOT EXISTS trg_content_au AFTER UPDATE ON contents BEGIN
  INSERT INTO fts_contents(fts_contents, rowid, title, body) VALUES ('delete', old.id, old.title, old.body);
  INSERT INTO fts_contents(rowid, title, body) VALUES (new.id, new.title, new.body);
END;

CREATE TRIGGER IF NOT EXISTS trg_asset_ai AFTER INSERT ON assets BEGIN
  INSERT INTO fts_assets(rowid, title, body, tags) VALUES (new.id, new.title, new.body, new.tags);
END;
CREATE TRIGGER IF NOT EXISTS trg_asset_ad AFTER DELETE ON assets BEGIN
  INSERT INTO fts_assets(fts_assets, rowid, title, body, tags) VALUES ('delete', old.id, old.title, old.body, old.tags);
END;
CREATE TRIGGER IF NOT EXISTS trg_asset_au AFTER UPDATE ON assets BEGIN
  INSERT INTO fts_assets(fts_assets, rowid, title, body, tags) VALUES ('delete', old.id, old.title, old.body, old.tags);
  INSERT INTO fts_assets(rowid, title, body, tags) VALUES (new.id, new.title, new.body, new.tags);
END;

-- ---------- 11 实时管道事件总线与入库暂存 (v3) ----------
CREATE TABLE IF NOT EXISTS pipeline_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,                      -- upload | inspiration | source_sync | feed_fetch | external_import | topic | content
  trigger TEXT NOT NULL DEFAULT 'manual',  -- manual | schedule | api
  status TEXT NOT NULL DEFAULT 'running',  -- running | succeeded | failed | partial
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  finished_at TEXT,
  summary_json TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS idx_runs_started ON pipeline_runs(started_at DESC);

CREATE TABLE IF NOT EXISTS pipeline_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id INTEGER NOT NULL REFERENCES pipeline_runs(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  ts TEXT NOT NULL,
  stage TEXT NOT NULL,                     -- INGEST|DEDUP|EXTRACT|CLEAN|PII_GATE|STRUCTURE|LINK|SCORE|STAGE|COMMIT|TOPIC|CONTENT|REVIEW_METRIC|ERROR
  status TEXT NOT NULL,                    -- start | ok | kept | dropped | blocked | warn | error
  item_ref TEXT,
  source TEXT,
  bytes_in INTEGER,
  bytes_out INTEGER,
  duration_ms INTEGER,
  message TEXT NOT NULL DEFAULT '',
  data_json TEXT NOT NULL DEFAULT '{}',
  UNIQUE(run_id, seq)
);
CREATE INDEX IF NOT EXISTS idx_events_run ON pipeline_events(run_id, seq);
CREATE INDEX IF NOT EXISTS idx_events_stage ON pipeline_events(stage);

CREATE TABLE IF NOT EXISTS ingest_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id INTEGER REFERENCES pipeline_runs(id) ON DELETE SET NULL,
  origin TEXT NOT NULL,                    -- upload | source_sync | inspiration | url | feed
  original_name TEXT,
  mime TEXT,
  sha256 TEXT NOT NULL UNIQUE,
  raw_path TEXT NOT NULL,
  cleaned_path TEXT,
  raw_bytes INTEGER NOT NULL,
  cleaned_bytes INTEGER,
  pii_findings_json TEXT NOT NULL DEFAULT '[]',
  structured_json TEXT NOT NULL DEFAULT '{}',
  suggested_links_json TEXT NOT NULL DEFAULT '[]',
  score_json TEXT NOT NULL DEFAULT '{}',
  state TEXT NOT NULL DEFAULT 'staged',    -- staged | approved | rejected | committed | blocked | dropped
  committed_ref TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_ingest_state ON ingest_items(state);
CREATE INDEX IF NOT EXISTS idx_ingest_run ON ingest_items(run_id);

-- ---------- 12 X 帖子采集、Style DNA 与外部知识库吸收 (v4) ----------
CREATE TABLE IF NOT EXISTS x_watch_sources (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  handle TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL DEFAULT '',
  feed_url TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'ai',
  enabled INTEGER NOT NULL DEFAULT 1,
  last_synced_at TEXT,
  last_status TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS x_posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tweet_id TEXT NOT NULL UNIQUE,
  author_handle TEXT NOT NULL DEFAULT '',
  author_name TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '',
  text TEXT NOT NULL,
  metrics_json TEXT NOT NULL DEFAULT '{}',
  extracted_urls_json TEXT NOT NULL DEFAULT '[]',
  style_dna_json TEXT NOT NULL DEFAULT '{}',
  tags TEXT NOT NULL DEFAULT '',
  relevance_score INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'collected', -- collected | starred | archived
  collected_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_x_posts_author ON x_posts(author_handle);
CREATE INDEX IF NOT EXISTS idx_x_posts_score ON x_posts(relevance_score DESC);

CREATE TABLE IF NOT EXISTS absorbed_kbs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id INTEGER REFERENCES pipeline_runs(id) ON DELETE SET NULL,
  source_type TEXT NOT NULL,                -- github_repo | folder_upload | local_archive
  source_uri TEXT NOT NULL,
  name TEXT NOT NULL,
  total_docs INTEGER NOT NULL DEFAULT 0,
  new_insights_count INTEGER NOT NULL DEFAULT 0,
  overlap_count INTEGER NOT NULL DEFAULT 0,
  blocked_count INTEGER NOT NULL DEFAULT 0,
  diff_summary_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'analyzed',  -- analyzed | absorbed | archived
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_absorbed_kbs_created ON absorbed_kbs(created_at DESC);
`;
