/**
 * Seed: default feed sources, 6 logical agents, 3 providers, and a starter
 * knowledge skeleton. All content here is factual scaffolding (definitions),
 * never model-generated claims, and every card starts as "unverified".
 */
import { getDb, run, one, all } from "../src/db/index";
import { DEFAULT_SOURCES } from "../src/lib/feeds/sources";

const PROVIDERS = [
  { name: "OpenAI", kind: "openai", base_url: "https://api.openai.com/v1", api_key_env: "OPENAI_API_KEY", default_model: "gpt-4o-mini" },
  { name: "DeepSeek", kind: "deepseek", base_url: "https://api.deepseek.com/v1", api_key_env: "DEEPSEEK_API_KEY", default_model: "deepseek-chat" },
  { name: "Ollama 本地", kind: "ollama", base_url: "http://127.0.0.1:11434/v1", api_key_env: "", default_model: "qwen2.5:7b" },
];

const BASE_PROMPT =
  "你是「AI Creator Lab」的助手。使用者运营 X 和小红书 AI 科普账号，主张「以教代学」。\n" +
  "通用要求：全部使用简体中文；真诚自然；不堆砌术语；从真实问题出发；优先解释能解决什么问题；用具体案例；" +
  "不夸大、不制造焦虑；不编造数据、论文、人名或链接；不确定就明确说不确定。";

const AGENTS = [
  {
    key: "feed",
    name: "情报采集 Agent",
    description: "把采集到的原始条目压缩成可判断的信息摘要，保留来源。",
    permissions: "read",
    token_budget: 1200,
    system_prompt: `${BASE_PROMPT}\n你的任务是整理情报：给出「发生了什么」「为什么值得关注」「与 AI 科普的关系」三点，务必基于提供的原文，不要补充原文以外的信息。`,
  },
  {
    key: "knowledge",
    name: "知识整理 Agent",
    description: "帮助把零散资料整理成结构化知识卡片的草稿。",
    permissions: "suggest",
    token_budget: 2000,
    system_prompt: `${BASE_PROMPT}\n你的任务是整理知识卡片：一句话解释、零基础类比、技术原理、应用场景、常见误区。所有输出都视为待核验草稿，不得声称是事实。`,
  },
  {
    key: "factcheck",
    name: "事实核验 Agent",
    description: "对草稿中的可验证陈述逐条提出核验要求与可疑点。",
    permissions: "suggest",
    token_budget: 1600,
    system_prompt: `${BASE_PROMPT}\n你是严格的核验者。逐条列出文中的事实性陈述，标注「可核验/需来源/可能过时/表述过强」，并说明应如何核验。不要替作者补造来源。`,
  },
  {
    key: "inspiration",
    name: "灵感分析 Agent",
    description: "追问式分析灵感，帮作者想清楚而不是替他下结论。",
    permissions: "suggest",
    token_budget: 1400,
    system_prompt: `${BASE_PROMPT}\n你的任务是帮作者把模糊灵感想清楚：追问真实意图、指出不准确处、给出反例、关联知识点、判断普通人为何关心。不要改写原文。`,
  },
  {
    key: "writer",
    name: "内容创作 Agent",
    description: "按平台把选题写成初稿，保留作者观点。",
    permissions: "write_own_draft",
    token_budget: 2000,
    system_prompt: `${BASE_PROMPT}\n你的任务是写初稿：钩子要具体、结构要清晰、案例要真实可查。禁止编造引用与数据，禁止使用「震惊」「必看」等夸张营销词。`,
  },
  {
    key: "reviewer",
    name: "内容审查 Agent",
    description: "发布前检查：夸大、焦虑营销、术语堆砌、重复度。",
    permissions: "suggest",
    token_budget: 1200,
    system_prompt: `${BASE_PROMPT}\n你是发布前审查者。检查：是否有未经验证的断言、是否夸大或制造焦虑、术语是否过多、是否存在与他人高度重复的表述、结论是否给读者可执行的下一步。输出问题清单和修改建议。`,
  },
];

interface SkeletonNode {
  title: string;
  domain: string;
  level: number;
  one_liner: string;
  analogy: string;
  principle: string;
  use_cases: string;
  experiment: string;
  pitfalls: string;
  slug: string;
}

/**
 * Starter skeleton: intentionally minimal and definitional. Each card is a
 * scaffold for the user's own study — not a finished encyclopaedia entry.
 */
const SKELETON: SkeletonNode[] = [
  {
    slug: "what-is-token",
    title: "Token 是什么",
    domain: "token",
    level: 1,
    one_liner: "Token 是模型处理文本的最小单位，不等同于字或词。",
    analogy: "像把一句话切成乐高积木：模型只看积木，不看整句话。",
    principle: "分词器（tokenizer）按训练时学到的子词表把文本切分为 token，再映射为整数 ID。中文常见 1 字 1-2 token，英文常见 1 词 1-3 token。计费与上下文长度都按 token 计算。",
    use_cases: "估算 API 成本、判断上下文是否超限、理解为什么同样的字数效果不同。",
    experiment: "用任意开源 tokenizer（如 tiktoken）分别编码一段中文和一段英文，比较 token 数与字符数的比值。",
    pitfalls: "把 token 当字数；忽略中英文 token 效率差异导致成本估算错误。",
  },
  {
    slug: "what-is-embedding",
    title: "Embedding 是什么",
    domain: "token",
    level: 1,
    one_liner: "Embedding 是把文本映射成向量，使语义相近的内容在向量空间中距离更近。",
    analogy: "像给每句话在地图上标一个坐标，意思接近的句子坐标也接近。",
    principle: "通过神经网络把文本编码为固定维度向量，常用余弦相似度衡量接近程度。检索增强生成（RAG）的第一步就是为文档块生成 embedding 并建立索引。",
    use_cases: "语义搜索、去重、聚类、推荐、RAG 召回。",
    experiment: "对 10 句语义相近与不相近的句子分别计算 embedding 余弦相似度，观察分布差异。",
    pitfalls: "以为 embedding 能直接回答问题；忽略不同模型产出的向量不可混用。",
  },
  {
    slug: "what-is-attention",
    title: "Attention 机制在做什么",
    domain: "attention",
    level: 2,
    one_liner: "Attention 让模型在处理某个位置时，按相关性动态地从其他位置取信息。",
    analogy: "像读长文时用荧光笔：当前这句话该参考前面哪几句，由相关性决定。",
    principle: "以 Query 与 Key 的点积计算相关性权重，对 Value 加权求和。多头注意力并行学习多种相关性模式。计算量与序列长度平方相关，是长上下文昂贵的主因。",
    use_cases: "长文本理解、指代消解、跨段信息整合。",
    experiment: "实现一个单头 scaled dot-product attention，输入 3 个词向量，手算权重矩阵并与代码结果对照。",
    pitfalls: "把 attention 权重直接当成「模型解释」；忽略 softmax 前后数值范围。",
  },
  {
    slug: "what-is-rag",
    title: "RAG 是什么",
    domain: "rag",
    level: 2,
    one_liner: "RAG 是先从外部资料检索相关内容，再让模型基于检索结果作答。",
    analogy: "像开卷考试：先翻到对的章节，再动笔答题，而不是全靠记忆。",
    principle: "流程为：文档切块 → 向量化 → 建索引 → 查询改写 → 召回 → 重排 → 拼装上下文 → 生成。质量瓶颈通常在切块粒度与召回准确率，而非生成模型本身。",
    use_cases: "个人知识库问答、企业内部文档检索、客服知识支撑。",
    experiment: "用 20 篇自己收藏的文章建一个最小向量索引，问 5 个问题，记录每次召回的片段是否真的包含答案。",
    pitfalls: "只调 Prompt 不查召回；切块过大导致上下文噪声；把召回到的内容当权威事实。",
  },
  {
    slug: "what-is-finetune",
    title: "微调与提示工程的区别",
    domain: "training",
    level: 2,
    one_liner: "提示工程改输入，微调改模型参数；先试提示，再考虑微调。",
    analogy: "提示工程像给新人写更清楚的交接文档；微调像让新人去做一段时间专项训练。",
    principle: "微调（如 LoRA）在少量参数上做有监督训练，改变模型行为倾向；提示工程不改变权重，成本低、迭代快、可回滚。数据质量与任务稳定性是选择微调的主要理由。",
    use_cases: "固定格式输出、领域术语一致性、稳定风格，而非「补充知识」。",
    experiment: "同一个格式化任务，先写 3 版提示词测准确率，再判断是否值得投入微调数据标注。",
    pitfalls: "用微调去补事实知识（更容易幻觉）；忽略微调后的评测与回滚成本。",
  },
  {
    slug: "what-is-quantization",
    title: "量化为什么能让模型跑在本地",
    domain: "inference",
    level: 2,
    one_liner: "量化把权重从高精度压缩成低精度（如 4bit），用精度换显存与速度。",
    analogy: "像把无损音乐转成高压缩格式：文件小了、能随身带，但细节有损。",
    principle: "将 FP16 权重映射到 INT8/INT4 并保存缩放因子，推理时反量化参与计算。显存占用约按位宽线性下降，质量损失与位宽、量化方法（GPTQ/AWQ/GGUF）相关。",
    use_cases: "本地部署、显存受限的推理、边缘设备。",
    experiment: "同一模型分别用 FP16 与 4bit 量化版本跑同一组 20 个问题，比较显存占用、速度与答案差异。",
    pitfalls: "以为量化不损失质量；忽略不同量化格式的框架兼容性。",
  },
  {
    slug: "what-is-agent",
    title: "Agent 与普通对话的区别",
    domain: "agent",
    level: 2,
    one_liner: "Agent 会拆解目标、调用工具、根据结果继续行动，而不只是回一段话。",
    analogy: "普通对话像问路；Agent 像代驾，会自己看路、转弯、到地方。",
    principle: "核心是循环：规划 → 调用工具 → 观察结果 → 修正 → 再行动，直到达成目标或触发终止条件。可靠性取决于工具边界、状态管理与失败重试设计。",
    use_cases: "多步骤资料整理、自动化工作流、需要读写外部系统的任务。",
    experiment: "给模型两个工具（读文件、写文件），让它完成「统计目录下所有 md 文件的字数并汇总」，记录失败点。",
    pitfalls: "没有终止条件导致无限循环；工具权限过大；把中间推理当可信结论。",
  },
  {
    slug: "what-is-mcp",
    title: "MCP 解决什么问题",
    domain: "protocol",
    level: 2,
    one_liner: "MCP 用统一协议把「模型」和「外部工具/数据」连接起来，避免每个客户端重复适配。",
    analogy: "像 USB 接口：设备不用为每台电脑单独做一根线。",
    principle: "MCP（Model Context Protocol）定义客户端与服务器之间的标准消息与能力声明（工具、资源、提示）。服务器暴露能力，客户端按需调用，模型据此发起工具调用请求。",
    use_cases: "把本地文件、数据库、SaaS 能力接入不同 AI 客户端。",
    experiment: "实现一个只暴露一个工具（如当前时间）的最小 MCP 服务器，并从一个客户端调用验证。",
    pitfalls: "把 MCP 当模型能力；忽略工具返回内容属不可信输入（提示词注入风险）。",
  },
  {
    slug: "what-is-lora",
    title: "LoRA 为什么省显存",
    domain: "training",
    level: 3,
    one_liner: "LoRA 冻结原权重，只训练两个小矩阵，把可训练参数降到极小。",
    analogy: "不改整本书，只在页边贴很薄的便签，但便签足以改变读法。",
    principle: "对权重矩阵 W 做低秩分解 ΔW = A×B，只训练 A、B。可训练参数从数十亿降到数百万，显存与存储大幅下降，且可插拔切换。",
    use_cases: "消费级显卡微调、风格适配、多任务并行适配器。",
    experiment: "用 LoRA 在一个小数据集上微调小模型，对比全参微调的显存峰值与最终效果。",
    pitfalls: "秩设过小导致欠拟合；忽略合并（merge）后精度变化。",
  },
  {
    slug: "what-is-vector-db",
    title: "向量数据库和普通数据库的区别",
    domain: "rag",
    level: 2,
    one_liner: "普通数据库按精确条件查，向量库按「相似度」查。",
    analogy: "普通库像查字典找确切词条；向量库像问「有没有意思差不多的」。",
    principle: "向量库建立近似最近邻（ANN）索引（如 HNSW、IVF），在可接受的召回损失下换取查询速度。检索质量取决于 embedding 模型与索引参数，而非数据库品牌。",
    use_cases: "语义检索、以图搜图、推荐召回。",
    experiment: "把 1000 条文本同时存入 SQLite FTS5 与一个向量索引，比较关键词检索与语义检索在「换个说法」问题上的召回差异。",
    pitfalls: "以为向量库能替代全文检索；忽略 embedding 模型变更导致索引失效。",
  },
  {
    slug: "what-is-context-window",
    title: "上下文窗口与「记不住」的关系",
    domain: "transformer",
    level: 2,
    one_liner: "上下文窗口是单次能看到的 token 上限，超出部分不会被记住。",
    analogy: "像一张固定大小的桌面：放不下的资料这次就用不上。",
    principle: "Transformer 的注意力计算受序列长度限制，且长上下文中段信息利用率通常低于两端（「lost in the middle」现象）。因此关键信息应放在开头或结尾，并做摘要压缩。",
    use_cases: "长文档问答、多轮对话管理、代码库理解。",
    experiment: "把同一关键事实分别放在长文本开头、中间、结尾，各问一次，比较模型是否能稳定引用。",
    pitfalls: "把「支持 128K」等同于「能同等质量地使用 128K」。",
  },
  {
    slug: "what-is-hallucination",
    title: "幻觉是怎么产生的",
    domain: "engineering",
    level: 1,
    one_liner: "模型在缺乏依据时会生成看似合理但错误的内容，因为它优化的是「像真的」。",
    analogy: "像一个很会说话但不敢说「不知道」的人。",
    principle: "训练目标是预测下一个 token 的合理性，而非真值校验。缺乏检索依据、问题超出训练分布、要求过细的具体数据（页码、引用、数字）时风险显著上升。",
    use_cases: "设计核验流程、决定何时必须检索、如何写「不确定」的提示。",
    experiment: "让模型回答 10 个你不熟悉的细分事实问题，逐条人工核验，统计编造比例。",
    pitfalls: "用模型自评来判断真假；以为换更大模型就能消除幻觉。",
  },
];

function seed() {
  const db = getDb();

  // providers
  for (const p of PROVIDERS) {
    const exists = one<{ c: number }>("SELECT COUNT(*) AS c FROM providers WHERE name = ?", [p.name]);
    if (!exists || exists.c === 0) {
      run("INSERT INTO providers (name,kind,base_url,api_key_env,default_model) VALUES (?,?,?,?,?)", [
        p.name, p.kind, p.base_url, p.api_key_env, p.default_model,
      ]);
    }
  }
  const defaultProvider = one<{ id: number }>("SELECT id FROM providers WHERE kind = 'openai' ORDER BY id LIMIT 1");

  // agents
  for (const a of AGENTS) {
    const exists = one<{ c: number }>("SELECT COUNT(*) AS c FROM agents WHERE key = ?", [a.key]);
    if (!exists || exists.c === 0) {
      run(
        "INSERT INTO agents (key,name,description,provider_id,model,system_prompt,token_budget,permissions) VALUES (?,?,?,?,?,?,?,?)",
        [a.key, a.name, a.description, defaultProvider?.id ?? null, "", a.system_prompt, a.token_budget, a.permissions]
      );
    }
  }

  // feed sources
  //
  // Upsert by NAME, not by url. A default source's feed url can change upstream
  // (PyTorch moved /feed.xml -> /blog/feed/), and the unique index is on url, so
  // "INSERT OR IGNORE" would leave the dead url in place and insert a duplicate
  // row for the new one. Matching on name lets a re-run repair the url while
  // leaving user-added sources and per-source fetch state untouched.
  let addedSources = 0;
  let updatedSources = 0;
  for (const s of DEFAULT_SOURCES) {
    const existing = one<{ id: number; url: string }>(
      "SELECT id, url FROM feed_sources WHERE name = ?",
      [s.name]
    );
    if (!existing) {
      const info = run("INSERT OR IGNORE INTO feed_sources (name,url,kind,category) VALUES (?,?,?,?)", [
        s.name, s.url, s.kind, s.category,
      ]);
      addedSources += info.changes;
    } else if (existing.url !== s.url) {
      run("UPDATE feed_sources SET url = ?, kind = ?, category = ?, last_error = NULL WHERE id = ?", [
        s.url, s.kind, s.category, existing.id,
      ]);
      updatedSources += 1;
    }
  }

  // knowledge skeleton
  let addedNodes = 0;
  for (const n of SKELETON) {
    const exists = one<{ c: number }>("SELECT COUNT(*) AS c FROM knowledge_nodes WHERE slug = ?", [n.slug]);
    if (exists && exists.c > 0) continue;
    run(
      `INSERT INTO knowledge_nodes
        (slug,title,domain,level,one_liner,analogy,principle,use_cases,experiment,pitfalls,status,confidence,verified_note)
       VALUES (?,?,?,?,?,?,?,?,?,?,'todo','unverified',?)`,
      [
        n.slug, n.title, n.domain, n.level, n.one_liner, n.analogy,
        n.principle, n.use_cases, n.experiment, n.pitfalls,
        "初始骨架：定义性内容，需结合官方文档自行核验后再标记为已核验。",
      ]
    );
    addedNodes++;
  }

  // knowledge relations (prerequisite chain)
  const rel = (from: string, to: string, kind = "prerequisite") => {
    const a = one<{ id: number }>("SELECT id FROM knowledge_nodes WHERE slug = ?", [from]);
    const b = one<{ id: number }>("SELECT id FROM knowledge_nodes WHERE slug = ?", [to]);
    if (a && b) run("INSERT OR IGNORE INTO knowledge_relations (from_id,to_id,kind) VALUES (?,?,?)", [a.id, b.id, kind]);
  };
  rel("what-is-token", "what-is-embedding");
  rel("what-is-embedding", "what-is-rag");
  rel("what-is-embedding", "what-is-vector-db");
  rel("what-is-vector-db", "what-is-rag");
  rel("what-is-attention", "what-is-context-window");
  rel("what-is-context-window", "what-is-hallucination");
  rel("what-is-rag", "what-is-hallucination");
  rel("what-is-agent", "what-is-mcp");
  rel("what-is-finetune", "what-is-lora");
  rel("what-is-quantization", "what-is-context-window", "related");
  rel("what-is-rag", "what-is-agent", "related");

  run("INSERT INTO settings (key,value) VALUES ('seeded_at', datetime('now')) ON CONFLICT(key) DO UPDATE SET value=datetime('now')");
  run("INSERT INTO settings (key,value) VALUES ('schema_version','1') ON CONFLICT(key) DO UPDATE SET value='1'");

  console.log(
    JSON.stringify({
      ok: true,
      providers: all("SELECT COUNT(*) AS c FROM providers")[0],
      agents: all("SELECT COUNT(*) AS c FROM agents")[0],
      sourcesAdded: addedSources,
      sourcesUpdated: updatedSources,
      sourcesTotal: all("SELECT COUNT(*) AS c FROM feed_sources")[0],
      nodesAdded: addedNodes,
      nodesTotal: all("SELECT COUNT(*) AS c FROM knowledge_nodes")[0],
      relations: all("SELECT COUNT(*) AS c FROM knowledge_relations")[0],
    })
  );
  db.close();
}

seed();
