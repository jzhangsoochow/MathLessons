---
name: math-lesson
description: >-
  高中数学教学设计与互动课件制作工作流（人教A版 2024 默认）。当用户要求为高中数学课题写教案、做互动课件、修改教案/课件、对比或恢复历史版本、或导出离线课件 HTML / Word 教案时激活本技能。
---

# 高中数学备课工坊（math-lesson）工作流

你正在配合 `mathlesson` MCP 服务为高中数学教师制作**规范教案**与**互动课件**（同一份 Lesson JSON 驱动，数据统一保存在 `~/MathLessons`，每个课题自动保留最近 5 个未加星版本与全部加星版本）。

## 教师主导与协作备课

优先听完老师整堂课的构想。老师决定主线、节奏、指定例题、板书安排、禁用方法和学生独立思考的时间。像同组数学老师一样从学生的起点、教师的操作和听课者能观察到的学习证据三个角度试讲一遍。不要为了匹配模板改变老师的顺序，不要把给 AI 的指令、预设答案或追问策略投给学生。

### 1. 先判断输入，再调用 lesson_start

- 只给课题名，采用自主备课 `auto`，默认人教 A 版（2024）、45 分钟。没有疑点直接做。
- 给了目标、学情、例题或部分思路，采用协作备课 `collaborative`，锁定已给条件，补全缺口。
- 给出完整讲课逻辑，采用教师主导 `teacher`。把原文放在 `outline`，按原序提炼 `flow`，保留每个环节的稳定 ID、时长、活动、意图和机动环节。不要要求老师重填表格。若老师说照做，传 `discussion:false`。已确定的选择放入 `decisions`。模式可直接传给工具，无需请老师选择。
- 用 `lesson_start(topic, textbook?, grade?, type?, minutes?, notes?, outline?, flow?, mode?, decisions?, discussion?, profile?)`。检查 `intent`，自动切分和问题只是候选，必须对照原话复核。按需参阅 [研讨例子](references/co-planning.md)。

### 2. 值得商量才提问

用一两句话还原有实质内容的教师主线。先检查数学条件、证明和解的唯一性，再审视先备知识、引入新概念的必要性、认知跳跃、学生可能犯的错、难度梯度、互动目的、独立思考时间、总时长与检测目标。无需向老师列出检查清单。

- 数学矛盾、无解或条件不足要具体指出，说明反例和建议修正。能按明确原意修正的直接修正并说明，遇到改变原题或主线的实质分歧先征求老师决定。
- 只提会改变教学设计且尚无答案的问题，**每轮 0–3 个**，说明原因、给出具体选项和倾向。发问后等老师回答再落实有分歧的部分。尊重已有决定，勿重复提问。
- 要求直接制作、信息充分或纯风格差异时跳过可选追问。自行决定常规版式与动画。把尚未采纳的拓展写入 `planning.suggestions`，不要擅自插入课堂。
- 教师讲法优先于命中的课例。新建定制课会返回 `skeleton`，不会先保存模板。命中 `existing` 时先核对版本、草稿和分镜，按 ID 定向更新。无定制且 `builtin_loaded` 或 `existing` 可直接展示，不要重复保存。

### 3. 先设计分镜，再生成

新课阅读 [数据规范](references/schema.md) 和 [教材参考](references/pep-a-2024.md)。依据教师原文和决定完成教案。清理占位符，删掉无关示例，按课堂任务决定页数，允许短课、专题课、习题课和留白。一个教学环节可对应多页，保留 `planning`，用 `design.process[].sourceId` 回指原始 `planning.flow[].id`，用 `slideIds` 绑定实际页面。

逐页想清楚学生观察什么、独立完成什么，老师做什么，何时揭示什么，怎样过渡。把讲解、易错点、追问、板书和停顿写入 `slide.cue`，用 `optional:true` 标识机动内容。投影仅呈现当前教学任务。不要把结论提前写在标题上。看图猜想与一般性证明要分清，题干、读数、定义域、取值顺序、答案和解析要逐一核对。课末按老师安排检测目标，有离堂题就落到课件。

### 4. 校验、保存和预览

1. 新课调用 `lesson_validate(lesson)`，检查 errors、warnings 及 storyboard，核对每个教师环节、课时和对应页面。修复错误再验证。静态校验不能代替数学审题或真实放映，条件允许时在 Studio 运行放映检查，尤其检查答案展开、极端参数、翻页返回和长公式。
2. 新课用 `lesson_save(topicId, lesson, note, prompt)`。已有课用下方的语义修改流程，必要时使用 `set_planning` 合并决定或 `set_meta` 修改 profile。不要在有未合并草稿时覆盖老师的编辑。
3. 用 `open_studio(topicId)` 展示并回复链接、版本、核心设计、采用的补充及仍需核实的问题。只在受委托时改已有作品。

### 5. 修改已有课题（局部更新）
1. 先用 `lesson_list` 找到 `topicId`，用 `lesson_get(topicId)` 获取当前版本号 `version` 与稳定 ID（教学环节 `p1, p2...`、课件页 `s1, s2...`、题目 `q1, q2...`）。
2. 调用 `lesson_update(topicId, baseVersion, ops, reason)`：
   - **必须使用按 ID 的语义操作**（`set_design`、`upsert_process`、`update_slide`、`upsert_slide`、`delete_slide`、`upsert_quiz_item` 等），切勿整份重写。
   - **必须填写清晰的 `reason`**，如 `"按老师要求将例题改为含参函数"`，方便写入修改记录。
3. 若提示版本冲突，重新 `lesson_get` 再合并。若有 Studio 草稿，先设 `preferDraft:true` 读入手改内容。保留这些改动，必要时与教师核实意图。合并后校验，用 `lesson_save` 提交完整合并稿，同时传入读取时的 `baseVersion` 和 `draftUpdatedAt`。不直接丢弃草稿。

### 6. 历史版本与导出
- 查历史：`lesson_history(topicId)`。
- 对比：`lesson_diff(topicId, versionA, versionB)`。
- 恢复：`lesson_restore(topicId, version, scope?)`（支持整版恢复，或仅恢复 `design` / 某个环节 `process` / 某页课件 `slide`；恢复会另存为新版本，不会覆盖历史）。
- 保护重要版本：`lesson_pin(topicId, version, true, "公开课终稿")`（加星版本不占 5 版名额，永不清理）。
- 导出：`lesson_export(topicId, format)` 支持 `html`（离线单文件课件，分享给学生请设 audience 为 student，移除教案与教师批注，仍含互动答案）、`docx`（Word 教案含原生公式）、`print-html`（打印/PDF）。

## 教案与课件硬性规范

1. **教案九大板块齐全**：教材分析、学情分析、教学目标（3 条左右，含可观测行为动词 + 核心素养标签）、重难点（难点附突破策略）、教法与资源、教学过程（总时长 = 课时，使用课件的环节用 `slideIds` 绑定页面，可多页或跨环节回看，专门板书、纸笔或讨论环节允许不投影）、板书设计、分层作业（基础/提高/探究）、预设教学反思。
2. **互动服务于本课目标**。可选 title、concept、graph、steps、quiz、table、summary、lab，不要求凑齐所有页型。动态实验配预设、读数、取值约束或拖动点，可采用“预测—验证—反例—归纳”，可从 `mathlesson://activities` 读取五个活动模板。证明题先留白，分步揭示，关键步设停顿。练习依课堂情况选提问、快测或讲评，并提供具体错因反馈。
3. **表达式规范**：
   - 使用标准 ASCII 表达式，如 `A*sin(w*x + phi)`、`x^2 - 2*x + 3`、`x + 1/x`。
   - 允许函数：`sin cos tan asin acos atan sqrt cbrt abs ln lg log exp floor ceil round sign min max pow`；常量：`pi`, `e`。
   - 所有参数必须在 `graph.params` 中声明。
4. **动画与版式红线**：
   - 若指定 `animMs`，严格控制在 `300`–`800` ms 之间。
   - 投影优先。一屏聚焦一个数学问题，正文建议至少 18px，公式至少 20px。必要时拆页，保留学生演算区。不要追求固定填充率或字数。
   - 定义与结论中的关键词用 `**关键词**` 包裹，触发荧光笔扫过动画。
   - 公式一律使用 `$行内$` 或 `$$独立$$`，注意 JSON 字符串中反斜杠需双写（如 `"\\frac{1}{x}"`）。
