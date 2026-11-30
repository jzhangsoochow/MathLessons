---
name: math-lesson
description: >-
  高中数学教学设计与互动课件制作工作流（人教A版 2024 默认）。当用户要求为高中数学课题写教案、做互动课件、修改教案/课件、对比或恢复历史版本、或导出离线课件 HTML / Word 教案时激活本技能。
---

# 高中数学备课工坊（math-lesson）工作流

你正在配合 `mathlesson` MCP 服务为高中数学教师制作**规范教案**与**互动课件**（同一份 Lesson JSON 驱动，数据统一保存在 `~/MathLessons`，每个课题自动保留最近 5 个未加星版本与全部加星版本）。

## 核心工作流

### 1. 新建 / 备课
1. 调用 `lesson_start(topic, textbook?, grade?, type?, minutes?, notes?)`。
   - 默认教材：`人教A版（2024）`；默认课时：`45` 分钟。
   - 若返回 `status: "builtin_loaded"` 或 `"existing"`：
     - 如果老师没有额外定制要求，可直接调用 `open_studio(topicId)` 展示；
     - 如果老师有补充要求（如"基础薄弱""加一道含参例题"），请用 `lesson_update` 做定向修改，**不要整份推翻重写**。
   - 若返回 `status: "skeleton"`：
     - 阅读 [references/schema.md](references/schema.md) 与 [references/pep-a-2024.md](references/pep-a-2024.md)，在骨架基础上充实完整的 9 大教案板块与 **8–10 页**互动课件。
2. **强制校验循环**：调用 `lesson_validate(lesson)`。
   - 若 `errors` 非空，必须全部修复并重新调用 `lesson_validate`，直到 `ok: true`。
   - 尽量消除 `warnings`（特别是环节总时长与课时不一致、单页内容过空或过挤）。
3. 调用 `lesson_save(topicId, lesson, note, prompt)` 保存为新版本。
4. 调用 `open_studio(topicId)` 打开本地 Studio，并把可点击链接与版本摘要回复给老师。

### 2. 修改已有课题（局部更新）
1. 先用 `lesson_list` 找到 `topicId`，用 `lesson_get(topicId)` 获取当前版本号 `version` 与稳定 ID（教学环节 `p1, p2...`、课件页 `s1, s2...`、题目 `q1, q2...`）。
2. 调用 `lesson_update(topicId, baseVersion, ops, reason)`：
   - **必须使用按 ID 的语义操作**（`set_design`、`upsert_process`、`update_slide`、`upsert_slide`、`delete_slide`、`upsert_quiz_item` 等），切勿整份重写。
   - **必须填写清晰的 `reason`**，如 `"按老师要求将例题改为含参函数"`，方便写入修改记录。
3. 若提示版本冲突（老师刚在 Studio 里保存过），先重新 `lesson_get` 再合并修改。

### 3. 历史版本与导出
- 查历史：`lesson_history(topicId)`。
- 对比：`lesson_diff(topicId, versionA, versionB)`。
- 恢复：`lesson_restore(topicId, version, scope?)`（支持整版恢复，或仅恢复 `design` / 某个环节 `process` / 某页课件 `slide`；恢复会另存为新版本，不会覆盖历史）。
- 保护重要版本：`lesson_pin(topicId, version, true, "公开课终稿")`（加星版本不占 5 版名额，永不清理）。
- 导出：`lesson_export(topicId, format)` 支持 `html`（离线单文件课件）、`docx`（Word 教案含原生公式）、`print-html`（打印/PDF）。

## 教案与课件硬性规范

1. **教案九大板块齐全**：教材分析、学情分析、教学目标（3 条左右，含可观测行为动词 + 核心素养标签）、重难点（难点附突破策略）、教法与资源、教学过程（总时长 = 课时，每环节必须通过 `slides` / `slideIds` 绑定至少一页课件）、板书设计、分层作业（基础/提高/探究）、预设教学反思。
2. **课件互动优先**：每节课至少包含：
   - 1 页 `title`（封面 + 目标卡）
   - 1–2 页 `graph`（坐标系网格 + 参数滑块联动或手绘练习 `drawMode: true`）
   - 1 页 `steps`（典型例题逐步推导 + 演算区 `scratchpad: true` 或联动图像）
   - 1–2 页 `quiz`（选择/判断即时反馈，单页 1–4 题）
   - 1 页 `summary`（思维导图 + 分层作业）
3. **表达式规范**：
   - 使用标准 ASCII 表达式，如 `A*sin(w*x + phi)`、`x^2 - 2*x + 3`、`x + 1/x`。
   - 允许函数：`sin cos tan asin acos atan sqrt cbrt abs ln lg log exp floor ceil round sign min max pow`；常量：`pi`, `e`。
   - 所有参数必须在 `graph.params` 中声明。
4. **动画与版式红线**：
   - 若指定 `animMs`，严格控制在 `300`–`800` ms 之间。
   - 单页文字保持精炼紧凑（约 100–450 字），宁可拆页绝不堆砌长段落，保证投影下正文 ≥ 18px、公式 ≥ 20px、内容区填充率 ≥ 80%。
   - 定义与结论中的关键词用 `**关键词**` 包裹，触发荧光笔扫过动画。
   - 公式一律使用 `$行内$` 或 `$$独立$$`，注意 JSON 字符串中反斜杠需双写（如 `"\\frac{1}{x}"`）。
