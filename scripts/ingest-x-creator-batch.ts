/**
 * Batch-ingest high-value curated posts from @fhwofjow51260 (娜美知识库)
 * through the real addXWatchSource() and ingestXPostRecord() pipeline so
 * Style DNA fingerprints and telemetry events are persisted cleanly in SQLite.
 */
import { closeDb } from "../src/db/index";
import { addXWatchSource, ingestXPostRecord } from "../src/lib/collectors/x-collector";

const POSTS = [
  {
    tweetId: "2133182841169350845",
    authorHandle: "fhwofjow51260",
    url: "https://x.com/fhwofjow51260/status/2133182841169350845",
    text: `太强了！现在不用安装 AutoCAD，直接用 AI 就能绘制、修改和审核 CAD 图纸。

GitHub 上发现一个开源项目「卖鱼佬看图王」，采用纯 Rust 开发，支持 Claude Code、Cursor、Codex 等 AI 工具。

直接解析 DWG/DXF 原始文件，支持：
- AI 绘图、改图、自动标注
- 自动计算面积、管线长度、材料清单
- 检查虚假尺寸、对比图纸修改差异
- 批量导出可搜索的矢量 PDF
- 识别天正建筑图纸及钢筋符号

免费开源，CAD 解析完全本地运行，支持 Windows、macOS、Linux。
搞建筑、机械设计、工程造价的朋友值得收藏！
https://github.com/daugf2527/maiy`,
  },
  {
    tweetId: "2132821169237889271",
    authorHandle: "fhwofjow51260",
    url: "https://x.com/fhwofjow51260/status/2132821169237889271",
    text: `有人把 Notion、Obsidian、Office、记账软件和 AI 助手，直接塞进了一个开源项目！

这个项目叫 Nowen Note（弄文笔记），支持 Markdown、富文本、Word、Excel、PPT、思维导图，还能管理任务、日记、财务和个人资产。

最狠的是，内置 AI 知识库问答和 MCP Server，能直接连接 Claude Code、Cursor，让 AI 帮你管理笔记和任务！

支持 Windows、macOS、Linux、Android，还能通过 Docker 部署到飞牛、绿联 NAS，离线可用，数据自己掌控。
想搭建私人知识库、摆脱一堆订阅软件的，建议收藏！
https://github.com/cropflre/nowen`,
  },
  {
    tweetId: "2132822303860035897",
    authorHandle: "fhwofjow51260",
    url: "https://x.com/fhwofjow51260/status/2132822303860035897",
    text: `PDF 转 Markdown 最头疼的就是表格错乱、数学公式丢失、双栏排版串行。

推荐一个开源工具 RapidDoc，支持 OCR、表格识别、数学公式提取，还能自动恢复阅读顺序。

无需独立显卡，普通 CPU 就能跑，适合整理论文、电子书和搭建 AI 知识库。
https://github.com/RapidAI/RapidD`,
  },
  {
    tweetId: "2132820629090935175",
    authorHandle: "fhwofjow51260",
    url: "https://x.com/fhwofjow51260/status/2132820629090935175",
    text: `GitHub 上一个狂揽 8.7K Stars 的动画 Skill，居然能让梵高、莫奈的名画真正动起来！

项目叫 huashu-art-motion，给 Claude Code、Codex 等 AI 编程工具装上后，就能用代码生成艺术动画。

内置 36 种艺术风格、9 种科普解说动画模板，支持梵高油画、莫奈印象派、水墨画、像素风，甚至能制作类似 3Blue1Brown、Kurzgesagt 的知识动画。
还能分析参考视频的转场和运动节奏，生成镜头、运镜、动画及配乐。
做科普视频、知识博主、AI 动画的，这个项目值得收藏！
https://github.com/alchaincyf/hua`,
  },
  {
    tweetId: "2132818032267579734",
    authorHandle: "fhwofjow51260",
    url: "https://x.com/fhwofjow51260/status/2132818032267579734",
    text: `受够了 AI 生成的千篇一律的设计？这个开源 Skill 就是专门来治 AI 审美的！

GitHub 上一个拿下 1.4K Stars 的项目 AntiAlgorithm，让 AI 主动避开最常见、最套路化的设计方案。

做海报、Logo、UI、品牌命名甚至故事创作时，它会先识别最平庸的选择，再寻找更有创意的方向。
还内置随机创意种子、设计去重、SVG 手工质感处理和排版检查，减少 AI 作品的模板味。
https://github.com/mankidev/antia`,
  },
  {
    tweetId: "2133185045397709264",
    authorHandle: "fhwofjow51260",
    url: "https://x.com/fhwofjow51260/status/2133185045397709264",
    text: `期末考试救星！有人给 Claude Code 和 Codex 做了一个开源的 AI 备考教练。

把课件、作业和历年真题丢进去，AI 自动讲解知识点、拆解解题步骤、生成变式题、模拟阅卷、整理错题本。

每个知识点都标注资料出处和页码，还能跨会话记忆学习进度，下次打开接着学。
https://github.com/ZeKaiNie/unive`,
  },
];

function main() {
  const watch = addXWatchSource({
    handle: "@fhwofjow51260",
    label: "娜美知识库 (138K · 开源AI工具)",
  });
  console.log(`[x-batch] watch source ready: @${watch.handle} (id=${watch.id})`);

  let added = 0;
  let dup = 0;
  for (const p of POSTS) {
    const res = ingestXPostRecord(p);
    if (res.duplicate) {
      dup++;
      console.log(`  DUP   ${p.tweetId}`);
    } else if (res.ok && res.post) {
      added++;
      console.log(`  ADDED #${res.post.id} ${p.tweetId} · score=${res.post.relevance_score}`);
    } else {
      console.log(`  SKIP  ${p.tweetId}: ${res.message}`);
    }
  }
  console.log(`[x-batch] done: added=${added}, duplicate=${dup}`);
  closeDb();
}

main();
