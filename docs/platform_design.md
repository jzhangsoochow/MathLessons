# 数学备课工坊（Math Lesson Studio）· 设计方案（定稿）

> 老师可以只说课题、提供部分学情，也可以讲完一整堂课的思路。AI 按原话、已定例题与授课顺序备课，只在确有教学分歧时提出 0–3 个附理由与建议的问题。明确要求直接做时跳过可选讨论。工作台和离线课件支持课堂试讲、放映、批注与复盘。
>
> 本文保留原平台规划。当前安装、使用方式见 [README](../README.md)，数据格式以 [备课规范](../skills/math-lesson/references/schema.md) 和实际工具定义为准。

---

## 0. 已确定的决策

| 事项 | 决定 |
|---|---|
| 产品形态 | Agent 插件（Skill + MCP 服务 + 本地 Studio 界面），**不做独立网页版** |
| 优先宿主 | **Codex 桌面版（Windows）**；同时内置 Antigravity、Claude Code、Cursor、Gemini CLI 适配配置 |
| 分发方式 | **GitHub 仓库 / GitHub Releases 分发（不发 npm）**；运行时零外部依赖，拉取即可用 |
| 默认教材 | **人教A版（2024）**，可在设置或对话中切换为北师大版、苏教版、湘教版 |
| 首批精品课例 | 《函数的单调性》《$y=A\sin(\omega x+\varphi)$ 的图象》《等差数列的概念》《导数的几何意义》《椭圆及其标准方程》 |
| 学生端 | **不做**扫码答题；课堂练习在老师端投影互动完成 |
| 内容生成 | 由 **Codex 自带的大模型**生成，插件负责规范、校验、渲染、存档；无需另配 API Key |
| 历史版本 | 每个课题保留**最近 5 个版本**，加星版本不清理 |
| 数据位置 | 用户目录统一管理：`~/MathLessons`（Windows 为 `C:\Users\<用户名>\MathLessons`） |

---

## 1. 用户与使用方式

| 场景 | 老师怎么用 |
|---|---|
| 备课 | 在 Codex 桌面版中输入"备一节《函数的单调性》，45 分钟，学生基础一般"（教材默认人教A版 2024，可不写） |
| 修改 | 继续对话："例题换成含参数的""第 5 页加一道判断题""难度降一点" |
| 预览/编辑 | Codex 自动打开本地 Studio 页面：左边是教案，右边是课件，可直接改文字 |
| 上课 | Studio 全屏演示，或直接双击导出的 `课件.html`（离线可用） |
| 上交/打印 | 导出 `教案.docx` |
| 回溯 | "对比一下今天和昨天的版本""把第 6 页恢复成第 3 版" |

---

## 2. 总体架构

```mermaid
flowchart TB
  T["老师"] -->|"对话"| CX["Codex 桌面版<br/>（Windows）"]
  CX -->|"读取"| SK["Skill：math-lesson<br/>教案规范、课件编排、数据格式、工作流"]
  CX -->|"调用工具"| MCP["MCP 服务：mathlesson<br/>校验 / 存档 / 渲染 / 导出 / 历史"]
  MCP --> CORE["核心库 core<br/>数据模型、表达式解析器、质量自检、版本存储"]
  CORE --> DATA[("~/MathLessons<br/>课题库 + 历史版本")]
  CORE --> OUT["导出文件<br/>课件.html（离线单文件）/ 教案.docx"]
  MCP -->|"open_studio"| ST["本地 Studio<br/>http://127.0.0.1:端口"]
  T -->|"浏览器"| ST
  ST <-->|"读写同一份数据、实时刷新"| MCP
```

**关键设计决策**

1. **模型负责写，插件负责管**：教学内容由 Codex 的模型撰写；排版、动画、交互、校验、存档全部由插件确定性完成，质量稳定。
2. **教案与课件同源**：同一份 `Lesson JSON` 驱动两者，教学过程每个环节绑定课件页码。
3. **课件声明式生成**：模型只输出"页面类型 + 参数"（函数表达式、滑块范围、步骤文本……），由内置组件渲染，不会出现模型生成的错乱代码。
4. **对话与界面双通道编辑**：Codex 对话改、Studio 界面改都写入同一份数据，并统一记录到修改历史。

---

## 3. 核心流程

```mermaid
sequenceDiagram
  participant T as 老师
  participant C as Codex（模型）
  participant M as MCP 服务
  participant S as Studio（浏览器）
  T->>C: 备一节《函数的单调性》45 分钟
  C->>C: 读取 Skill（规范 + 数据格式）
  C->>M: lesson_start(课题, 教材, 课型…)
  M-->>C: 命中精品课例 / 返回骨架与编写要求
  C->>C: 编写教案与课件内容
  C->>M: lesson_validate(内容)
  M-->>C: 问题清单（如：第 6 页字数超限、表达式错误）
  C->>C: 修复
  C->>M: lesson_save → 生成版本 v1
  C->>M: open_studio
  M-->>S: 打开浏览器展示教案 + 课件
  T->>S: 手动改了教学目标
  S->>M: 保存 → 修改记录
  T->>C: 例题换成含参数的
  C->>M: lesson_update(补丁, 原因) → v2
  M-->>S: 实时刷新
```

---

## 4. GitHub 分发与多 Agent 接入方案（Codex 优先）

### 4.1 安装方式（纯 GitHub 分发，不依赖 npm）

> [!NOTE]
> 运行时采用**零外部依赖的纯 Node.js（ESM）实现**，用户无需 `npm install` 或发包到 npm，只需本机有 Node.js ≥ 18 即可直接运行。Codex 桌面版与 Codex CLI 共用 `C:\Users\<用户名>\.codex\config.toml`。

**方式 A：克隆仓库后一键安装（开发自用 & 通用推荐）**

```powershell
git clone https://github.com/<你的用户名>/MathLessons.git
cd MathLessons
node bin/math-lesson-studio.mjs install --target codex
```

**方式 B：Windows 一行命令从 GitHub 远程安装（发给其他老师用）**

```powershell
irm https://raw.githubusercontent.com/<你的用户名>/MathLessons/main/install.ps1 | iex
```

macOS / Linux：`curl -fsSL https://raw.githubusercontent.com/<你的用户名>/MathLessons/main/install.sh | bash`

> [!TIP]
> 远程脚本优先下载 GitHub Release 的预打包压缩包（已内嵌 KaTeX `.woff2` 字体，完全离线），其次回退到 `git clone`，安装到 `%USERPROFILE%\.math-lesson-studio\` 后再执行注册与自检，后续启动全程不联网。

**安装脚本自动完成以下动作并自检：**
1. **注册 MCP 服务**（写入 `~/.codex/config.toml`，直接调用本地 `node`，无需 `npx`）：
   ```toml
   [mcp_servers.mathlesson]
   command = "node"
   args = ["C:\\Users\\<用户名>\\.math-lesson-studio\\bin\\math-lesson-studio.mjs", "mcp", "--data-dir", "C:\\Users\\<用户名>\\MathLessons"]
   startup_timeout_sec = 30
   tool_timeout_sec = 120
   ```
2. **安装 Skill**：复制 `skills/math-lesson/` 到 `~/.codex/skills/math-lesson/`；若检测到旧版 Codex 不支持技能目录，可追加精简指引到 `~/.codex/AGENTS.md`。
3. **安装快捷指令**：复制 `adapters/codex/prompts/`（备课 / 改课件 / 看历史）到 `~/.codex/prompts/`。
4. **多 Agent 一键切换**：`--target` 同时支持 `codex`、`antigravity`、`claude`、`cursor`、`all`；仓库根目录提供 `plugin.json`（Antigravity 规范）、`.claude-plugin/plugin.json`、`mcp_config.json` 与 `skills/math-lesson/SKILL.md`，其他 Agent 也可直接按仓库导入。
5. **卸载**：`node bin/math-lesson-studio.mjs uninstall --target codex`，仅移除配置和技能，`~/MathLessons` 课题数据完整保留。

### 4.2 Skill 内容（`SKILL.md`）

| 部分 | 内容 |
|---|---|
| 工作流 | `lesson_start` 接收原始思路和决定，按需研讨，写分镜与课件，`lesson_validate` 校验后保存。已有课件按稳定 ID 修改，先保留并合并教师草稿 |
| 教案规范 | 九大板块要求、教学目标写法（可观测行为动词 + 核心素养）、环节时长分配 |
| 课件编排 | 用问题引导探究，保留思考留白和演算区，按任务选择八类页面与三种放映版式 |
| 数据格式 | `references/schema.md`：Lesson JSON 完整字段说明 + 各页面类型示例 |
| 表达式规则 | 显式乘号 `*`、`^` 乘方、白名单函数、参数命名 |
| 学科参考 | `references/` 下按人教A版（2024）章节整理的课程标准要求、教学要点、常见易错点；其他教材版本作为补充映射 |

### 4.3 本地 Studio（单实例复用，防多会话冲突）

- **单实例复用**：在 `~/MathLessons/.studio.json` 记录正在运行的 Studio `{ pid, port, token }`。Codex 桌面版同时打开多个会话时，所有 MCP 进程先探测 `/api/health`；已有实例存活时直接复用并通知其刷新（SSE），不会端口打架，关闭单个会话也不会轻易中断浏览。
- **独立启动**：除 `open_studio` 外，也支持手动执行 `node bin/math-lesson-studio.mjs studio` 随时打开工作台。
- **核心功能**：课题库 · 教案编辑（草稿不占版本名额）· 课件预览与全屏演示 · 历史时间线 / 逐段逐页对比 / 整版与单页恢复 · 导出离线 `课件.html`、`教案.docx` 及浏览器打印 PDF。
- **离线可用**。HTML 可直接打开。教师版附备课资料，学生版保留交互答案，剔除教师提示、手写批注、原始讲法和教案。

---

## 5. MCP 工具清单

| 工具 | 作用 |
|---|---|
| `lesson_start(topic, outline?, flow?, decisions?, discussion?, …)` | 自动识别备课方式。定制备课返回未保存的骨架或已有课题，保留教师安排。仅在没有定制要求时直接导入对应示例 |
| `lesson_get(topicId, version?, preferDraft?)` | 读取版本或工作台草稿、分镜和时间戳 |
| `lesson_validate(lesson)` | 检查结构、参数联动、表达式、版面风险、教学主线和环节时间，返回问题及分镜 |
| `lesson_save(topicId, lesson, note, source?)` | 校验通过后保存为新版本（自动清理超出 5 版的最早未加星版本） |
| `lesson_update(topicId, baseVersion, ops[], reason)` | **按稳定 ID 语义局部修改**（如 `set_planning`、`set_design`、`upsert_process`、`upsert_slide`、`delete_slide`、`reorder_slides`、`set_meta`），自动生成可读修改记录；`baseVersion` 过期时拒绝以防冲突 |
| `lesson_list(query?)` | 课题列表（按关键词、教材、册次筛选） |
| `lesson_history(topicId)` | 版本列表（含加星状态、清理摘要）+ 修改记录 |
| `lesson_diff(topicId, a, b)` | 版本差异（教案逐段对比、课件按 ID 逐页对比） |
| `lesson_restore(topicId, version, scope?)` | 恢复整版，或局部恢复某个环节/某页课件（另存为新版本，不丢原记录） |
| `lesson_pin(topicId, version, pinned, note?)` | 加星/取消加星、写备注 |
| `lesson_export(topicId, version?, format, outputDir?)` | 导出 `html`（离线单文件课件）/ `docx`（Word 教案，含原生公式）/ `print-html`（打印版 PDF 模板），默认存入 `exports/` |
| `open_studio(topicId?)` | 启动或复用本地 Studio 并在默认浏览器打开，返回可点击链接 |

---

## 6. 教学设计（教案）结构

| 板块 | 内容要点 |
|---|---|
| 基本信息 | 课题、教材、册次、课型、课时 |
| 教材分析 | 本节地位、前后联系、素养载体 |
| 学情分析 | 已有基础、认知障碍、易错点 |
| 教学目标 | 3 条左右，可观测行为动词 + 核心素养标签（数学抽象/逻辑推理/数学建模/直观想象/数学运算/数据分析） |
| 重点 / 难点 | 分列，难点附"突破策略" |
| 教法与资源 | 问题驱动、数形结合；互动课件、任务单 |
| **教学过程** | 环节 × 时长 × 教师活动 × 学生活动 × 设计意图 × **对应课件页（可点击跳转）**；时间条展示时长分配，自动校验总时长 |
| 板书设计 | 分区板书（定义区/方法区/例题区） |
| 作业布置 | 基础 / 提高 / 探究 三层 |
| 教学反思（预设） | 可能的生成性问题与应对 |

---

## 7. 互动课件

### 7.1 页面模板

| 页面类型 | 用途 | 版式（16:9） |
|---|---|---|
| `title` 封面 | 课题 + 本课目标 | 左：大标题/教材信息；右：学习目标卡（避免封面空白） |
| `concept` 概念 | 情境、定义、公式、思考题 | 左右双栏：左"情境/要点"，右"定义卡 + 公式框 + 思考卡" |
| `graph` 图像探究 | 动态探索和手绘练习 | 拖动对象、标示区间、切换预设、比较读数，按需要先预测再验证 |
| `steps` 逐步推导 | 例题、公式推导 | 左：题目 + 演算区（或联动图像）；右：步骤列表 + 控制条 |
| `quiz` 练习 | 单选、判断或多选 | 提问、快测或讲评，可按组选题，逐项反馈，揭示解析时配图 |
| `table` 对比 | 性质归纳、分类讨论 | 表格逐行揭示 |
| `summary` 小结 | 知识结构、离堂题与分层作业 | 逐项揭示，独立思考计时，手动公布答案 |
| `lab` 实验 | 正方体截面、独立重复试验 | 旋转视角与移动截平面，或改变概率并查看频率曲线 |

### 7.2 互动组件

| 需求 | 设计 | 交互细节 |
|---|---|---|
| **坐标系网格** | Canvas 画板，自适应刻度（1/2/5 进制），三角函数用 **π 刻度**，圆锥曲线用**等比例坐标** | 拖拽平移、滚轮缩放、⌂ 复位；悬停曲线显示坐标 |
| **鼠标手绘/擦除** | 笔迹按**坐标系坐标**存储，平移缩放后仍贴合网格 | ✏️手绘 / 🧽擦除 / 🗑清空；手绘练习页可"👁显示答案"，标准曲线以描绘动画叠加在学生草图上 |
| **参数滑块联动** | 参数 → 曲线 → 公式 → 读数 实时联动；滑块颜色与公式中数值颜色一致 | ▶ 自动演示（往返/循环扫描）；📌留痕（保留旧曲线淡色副本对比）；读数区实时显示周期、斜率等 |
| **步骤逐步显示与回放** | 可先只展示题干 | 学生填空、教师演算、按步显示联动图形，回放遇到设定的追问和停顿会停止，可查看完整板书 |
| **手写批注计算过程** | ① 全局批注层（按页保存）；② 例题页"演算区"（横格纸背景） | 红/蓝/绿/黑笔、荧光笔、按笔画擦除、撤销、清空；关闭批注后笔迹保留 |
| **选择与判断反馈** | 选择题与判断题 | 可先提问再公布答案，也可即时判题或先分析错误选项再讲解 |
| **可重置** | 每个组件实现 `reset()` | "↺重置本页"恢复参数、视图、笔迹、答题、步骤 |

播放器：`←/→/空格` 先走步骤再翻页，`R` 重播，`S` 跳过，`P` 批注，`F` 全屏；进度条可点击跳页；全屏时工具栏自动隐藏。

---

## 8. 动画规范（炫酷但服务教学）

| 动画 | 时长 | 教学作用 |
|---|---|---|
| 函数曲线"描绘"入场（带发光笔尖） | 0.65s | 展现图象自左向右的变化 |
| 单位圆点 P 旋转 → 正弦曲线同步生成 | 参数驱动 | 揭示三角函数的几何来源 |
| 割线随 $\Delta x\to0$ 逼近切线 | 参数驱动 | 直观呈现"极限位置" |
| 椭圆"拉绳画图"轨迹逐渐生成 | 参数驱动 | 体会 $\lvert PF_1\rvert+\lvert PF_2\rvert=2a$ 不变 |
| 数列散点逐个弹出 | 0.65s | 强调离散性 |
| 卡片错峰上浮入场 | 0.5s，错峰 55ms，延迟上限 0.3s | 引导阅读顺序 |
| 关键词荧光笔扫过 | 0.5s | 强调"任意""都有"等关键词 |
| 步骤滑入 + 当前步高亮 | 0.5s | 聚焦当前推理 |
| 答对涟漪 / 答错轻抖 | 0.45–0.6s | 即时反馈 |
| 思维导图连线生长 | 0.5s | 呈现知识结构 |
| 翻页平移 + 淡入 | 0.45s | 方向感 |

**硬性规则**
- 时长统一钳制在 **0.3–0.8s**；整页入场总时长 ≤ 0.8s。
- 只动画 `transform / opacity`；Canvas 单循环 `requestAnimationFrame`；滑块拖动不加过渡，保证跟手。
- 不遮挡：动画只在元素原位发生；反馈和解析内嵌在题卡中；不使用全屏遮罩、飘屏、粒子雨。
- 可控：点击画面或按 `S` 跳到终态；`R` 重播；"✨动画"一键关闭；系统"减少动态效果"时默认关闭。
- 禁止与内容无关的旋转、闪烁、3D 翻转、循环背景动画。

---

## 9. 版式规范（投影可读）

- 逻辑画布 **1280×720（16:9）**，等比缩放适配任意屏幕；Canvas 按"设备像素比 × 缩放比"重绘，大屏不模糊。

| 元素 | 字号（逻辑像素） | 1080p 投影实际 |
|---|---|---|
| 页标题 | 32px | ≈48px |
| 正文 / 选项 | 22–23px（下限 18px） | ≈33px |
| 公式 | 行内 ≈25px，独立 26–30px（下限 20px） | ≈38–45px |
| 坐标刻度 / 标签 | 18px | ≈27px |

- 页眉 62px，内边距 14–20px，卡片间距 14px → 内容区约占画面 92%；卡片拉伸填满，每列最后一张卡吸收剩余空间。
- 内容超量时**拆页**而不是缩小字号。
- 主题：**明亮（投影推荐）** 与 **深色（炫酷）** 两套，对比度 ≥ 4.5:1。

---

## 10. 历史记录与修改记录

### 10.1 三层概念

| 概念 | 含义 | 产生时机 |
|---|---|---|
| **课题** Topic | 如"人教A版·必修一·函数的单调性"；可建"变体"（如"实验班版"），各自独立计数 | 首次 `lesson_start` |
| **版本** Version | 教案 + 课件的完整快照 | Codex 生成或修改一轮、老师在 Studio 点"保存"、恢复旧版、导入 |
| **修改记录** Change | 版本之间的细粒度改动 | 每次编辑；同一字段 2 分钟内的连续修改合并为一条 |

### 10.2 只保留 5 个版本，要防止好版本被挤掉

- 每个课题保留**最近 5 个版本**，超出时清理最早的**未加星**版本。
- **加星（📌）版本不占 5 个名额、永不清理**（建议最多加星 5 个，例如"公开课终稿"）。
- **Studio 中的零碎编辑先进入"草稿"**（自动保存，不算版本），老师点"保存"或关闭页面时才合并成一个版本，避免 5 个名额被琐碎改动占满。
- Codex 同一轮对话里的多次小改合并为一个版本（版本摘要列出全部改动）。
- 被清理的版本只保留一行摘要（时间、来源、摘要），时间线不断档。

### 10.3 记录内容

- **版本**：版本号、时间、来源（精品库 / Codex 生成 / Codex 修改 / 手动编辑 / 恢复 / 导入）、触发指令（如"例题换成含参数的"）、**自动摘要**（"修改教学目标 1 处；课件第 3、6 页；新增 1 道判断题"）、备注、是否加星。
- **修改**：位置（如"教学过程 › 例题讲解 › 教师活动""课件第 6 页 › 步骤 3"）、修改前后内容、修改人（老师 / Codex）、原因（Codex 修改时必须填写）。

### 10.4 界面与操作

| 功能 | 说明 |
|---|---|
| 历史时间线 | 每个版本一张卡片：来源图标、摘要、时间、加星、备注 |
| 版本对比 | 教案逐段对比（红删绿增）；课件按页缩略图标注"新增/删除/修改"，点击左右对照 |
| 修改记录 | 按时间列出每处改动，可按"教案 / 课件 / 某一页"筛选 |
| 恢复 | 整版恢复，或**局部恢复**（某环节/某页/某题）；恢复另存为新版本，原记录不丢 |
| 冲突保护 | Codex 与 Studio 同时修改时，用版本号检测冲突并提示合并 |
| 对话查询 | "对比今天和上周的版本""把第 6 页恢复成第 3 版" |

---

## 11. 数据模型与存储

### 11.1 目录结构

```text
~/MathLessons/
├── config.json                      # 全局设置：默认教材、保留数量(5)、主题、动画
├── index.json                       # 课题索引（加速列表与搜索）
└── 人教A版-必修一-函数的单调性/
    ├── topic.json                   # 课题信息、当前版本号、加星列表
    ├── draft.json                   # Studio 未保存的草稿
    ├── versions/
    │   ├── v0011.json               # 完整快照
    │   └── … 最多 5 个 + 加星版本
    ├── changes.jsonl                # 修改记录（一行一条）
    ├── annotations/                 # 课件手写批注（按版本、按页）
    └── exports/                     # 课件.html、教案.docx
```

- 写入采用"先写临时文件再替换"，避免中途崩溃损坏数据；进程间加文件锁，防止 Codex 与 Studio 同时写。
- 纯文件格式，可直接用网盘同步或手动备份整个文件夹。

### 11.2 Lesson JSON（摘要）

```json
{
  "topic": "函数的单调性",
  "textbook": "人教A版（2024）", "grade": "必修第一册", "type": "新授课", "duration": 45,
  "design": {
    "textbook": "教材分析…", "students": "学情分析…",
    "objectives": ["…"], "literacy": ["数学抽象", "逻辑推理"],
    "keyPoints": ["…"], "difficulties": ["…"],
    "methods": "…", "resources": "…",
    "process": [
      { "stage": "情境引入", "minutes": 5, "teacher": "…", "student": "…", "intent": "…", "slides": [1] }
    ],
    "board": ["…"], "homework": ["…"], "reflection": "…"
  },
  "slides": [
    { "type": "graph", "section": "环节二 · 探究新知", "title": "从图象到符号",
      "task": "拖动 $x_1,x_2$，比较 $f(x_1)$ 与 $f(x_2)$",
      "graph": {
        "view": { "xmin": -4, "xmax": 4, "ymin": -1, "ymax": 9 },
        "params": [{ "name": "x1", "tex": "x_1", "min": -3, "max": 3, "step": 0.1, "value": 0.5 }],
        "curves": [
          { "expr": "x^2", "label": "f(x)=x²" },
          { "kind": "point", "x": "x1", "y": "x1^2", "label": "P₁" }
        ],
        "display": "x_1={x1}",
        "readouts": [{ "label": "$f(x_1)$", "expr": "x1^2" }]
      },
      "observe": [{ "q": "只验证几个点够吗？", "a": "不够，必须对**任意**两点成立" }]
    }
  ]
}
```

曲线类型：`fx` 函数、`param` 参数方程、`seq` 数列散点、`point` 点、`segment` 线段、`vline` 竖线；支持 `answer`（答案隐藏）、`dashed`、`domain`（可含参数，实现轨迹逐步生成）。

---

## 12. 内容生成与校验

- 按教师原意提炼 `planning.flow`，用 `sourceId` 关联教案，用 `slideIds` 关联页面。主线有变化要标明，未采纳的建议只留在备课记录中。`cue` 容纳预判、可用追问、揭示时机、过渡和板书。
- **校验**（`lesson_validate`，模型必须调用直到通过）：
  1. 结构校验：必填字段、页面类型、环节与页码绑定；
  2. 表达式：用**自研安全解析器**编译并在视窗内试算（不使用 `eval`），报告无有效点的曲线；
  3. 静态检查公式分隔符与分组。实际公式排版和展开后的滚动由 Studio 放映检查核对。
  4. 识别缺少任务或内容过长的页面，允许有目的的留白。
  5. 核对总时长、主线、环节引用和离堂任务，数学正确性和教学意图仍需人工复核。
- **局部修改**：模型只提交改动补丁，不重写整份内容，节省时间，也让修改记录更精确。

---

## 13. 技术选型与 GitHub 插件仓库结构

| 层 | 方案 | 理由 |
|---|---|---|
| 运行时与 MCP 服务 | 纯 Node.js ≥ 18（ESM），**零外部运行依赖**，原生实现 MCP JSON-RPC stdio 协议 | GitHub 克隆即用、免 `npm install`、启动 < 50ms、全平台通用 |
| 课件运行时 | 原生 JS + Canvas 2D + KaTeX（支持本地 `vendor/katex/` `.woff2` 内嵌 / 在线 CDN / 离线公式降级），打包为**单文件 HTML** | 教室电脑断网秒开，双击即播 |
| 本地 Studio | 轻量前端（纯 ESM + CSS，免构建），由 MCP 内置单实例 HTTP 服务提供 + SSE 实时同步 | 无需构建工具链，改完即生效 |
| 存储 | 文件型 JSON + 原子写（临时文件替换）+ 文件锁 | 透明、防并发损坏、便于网盘同步 |
| 导出 | 纯 Node 生成标准 `.docx`（OOXML ZIP + 原生 Word OMML 公式）；PDF 走 Studio 专用 `@media print` 样式调用浏览器打印 | 无需安装 Word/Pandoc 或百兆浏览器内核 |
| GitHub 分发 | 仓库根部内置多 Agent 清单 + `install.ps1` / `install.sh` + GitHub Actions 自动打包 Release（内嵌 KaTeX `.woff2`） | 不发 npm 也能一行命令安装，全离线可用 |

```text
MathLessons/
├── README.md                  # 中文主说明：一键安装（Codex/Antigravity/Claude/Cursor）与使用示例
├── LICENSE                    # MIT
├── package.json               # 仅声明 ESM 与 bin 入口（无 runtime dependencies）
├── plugin.json                # Antigravity 插件清单（直接作为插件根目录兼容）
├── mcp_config.json            # 通用 MCP 配置模板（使用 ${PLUGIN_ROOT}）
├── .claude-plugin/
│   └── plugin.json            # Claude Code 插件清单
├── install.ps1                # Windows PowerShell 一行远程安装脚本
├── install.sh                 # macOS / Linux 一行远程安装脚本
├── .github/workflows/
│   └── release.yml            # 自动测试 + 拉取 KaTeX woff2 打包离线 Release ZIP
├── bin/
│   └── math-lesson-studio.mjs # CLI 总入口：mcp / studio / install / uninstall / export / doctor
├── src/
│   ├── core/                  # Schema、稳定 ID 语义更新、表达式安全解析器、质量自检、版本存储、Diff
│   ├── exporters/             # 单文件离线 HTML 打包器、纯 Node OOXML (.docx + OMML) 导出器、打印版 HTML
│   ├── player/                # 互动课件运行时（8 类模板 + 互动组件 + 动画系统 + 批注层 + 播放器）
│   ├── studio/                # 本地可视化工作台（课题库、教案编辑、课件预览演示、历史对比与恢复）
│   ├── server/                # MCP stdio 服务 + 单实例 Studio HTTP/SSE 服务
│   └── installer/             # 多 Agent 安装/卸载/自检逻辑（codex/antigravity/claude/cursor）
├── skills/math-lesson/
│   ├── SKILL.md               # 通用 Agent Skill（Codex / Antigravity / Claude Code 等直接读取）
│   └── references/            # schema.md、页面模板示例、人教A版(2024)学科要点
├── lessons/                   # 5 个内置精品课例 JSON（人教A版 2024）
├── adapters/
│   ├── codex/                 # prompts（备课/改课件/看历史）、AGENTS.md 片段、config.toml 示例
│   ├── antigravity/           # 使用说明与配置示例
│   ├── claude/                # Claude Code MCP 配置示例
│   └── cursor/                # Cursor MCP 与 rules 示例
├── scripts/
│   └── vendor-katex.mjs       # 可选脚本：下载 KaTeX + .woff2 到 vendor/katex/ 以支持完全离线 KaTeX
└── tests/                     # Node 内置 test runner 单元测试 + MCP 集成测试
```

---

## 14. 示例：《函数的单调性》课件分镜（45 分钟）

| 页 | 课堂任务 | 操作 |
| --- | --- | --- |
| 1 | 明确学习目标 | 封面 |
| 2 | 怎样描述一天的气温变化 | 拖动时刻，找上升和下降时段 |
| 3 | 横坐标增大时，平方值是否增大 | 保持 $x_1<x_2$，预测同侧和跨原点的结果，再验证五组情形 |
| 4 | 有限样本能说明递增吗 | 机动页，手绘反例，再叠加参考图形 |
| 5 | 怎样说清“始终上升” | 先提问，再揭示定义，辨析反比例函数的两个区间 |
| 6 | 概念辨析 | 四题分组，逐项反馈 |
| 7 | 证明 $f(x)=x+\frac1x$ 在 $(1,+\infty)$ 上递增 | 先独立尝试，取值、作差、变形、定号、结论分步展示 |
| 8 | 手绘 $f(x)=-x^2+2x+3$ 图象 | 对比顶点与单调区间 |
| 9 | 含参问题能否取到端点 | 先分析错因，再结合图象讲评 |
| 10 | 一分钟独立作答 | 回忆要点、离堂题、分层作业 |

按上表，情境引入 5 分钟，探究新知 10 分钟，概念形成 10 分钟，例题讲解 10 分钟，巩固练习 6 分钟，课堂小结 4 分钟。机动页不单独增加课时。

---

## 15. 质量自检清单

- [ ] 正文 ≥ 18px、公式 ≥ 20px（1280×720 逻辑尺寸）
- [ ] 初始、揭示答案、边界参数和完整板书均可读，允许有意留白。翻页返回保留课堂操作
- [ ] 教师备课提示与学生投影分开，学生分享版移除教师资料及批注
- [ ] 动画时长 ∈ [0.3s, 0.8s]，可跳过/关闭/重播
- [ ] 表达式全部可编译，且视窗内有有效点
- [ ] 所有互动页可重置
- [ ] 教学过程总时长符合课时，教师指定的环节、顺序、例题、对应页面与离堂任务一致

---

## 16. 迭代路线

```mermaid
flowchart LR
  M1["一期 MVP（当前实现）<br/>零依赖 GitHub 插件（Codex 优先 + 多 Agent 适配）<br/>12 个 MCP 工具 + Skill + 单实例 Studio<br/>7 类页面 + 6 类互动组件 + 动画规范<br/>教案编辑 / 历史 5 版 / 对比与局部恢复<br/>离线 HTML 课件 + Word(.docx) 原生公式导出<br/>5 个精品课例"] --> M2["二期<br/>Studio 课件可视化属性与拖拽编辑器<br/>新数学组件：尺规几何作图 / 立体几何 3D / 概率模拟"]
  M2 --> M3["三期<br/>Antigravity MCP App 内嵌界面升级<br/>更多精品课例与跨版本教材映射"]
```

---

## 17. 一期开发计划与验收标准

| 阶段 | 内容 | 验收标准 |
|---|---|---|
| ① 核心库 | Lesson Schema（含稳定 ID）、语义局部更新、表达式安全解析器、质量自检、版本存储（5 版 + 加星 + 草稿 + 修改记录 + Diff） | 单元测试覆盖保留/清理/恢复/冲突/Diff/表达式边界；原子写防损坏 |
| ② 课件运行时与导出器 | 7 类页面、6 类互动组件、播放器、动画系统（0.3–0.8s）、批注层；单文件离线 HTML 导出器 + 纯 Node Word（`.docx` + OMML 公式）导出器 | 离线可播放；动画时长 ∈ [0.3s, 0.8s]；正文 ≥18px、公式 ≥20px；填充率 ≥80%；导出 `.docx` 结构合法可打开 |
| ③ MCP 服务 + 本地 Studio | 12 个 MCP 工具（stdio）、单实例 Studio HTTP + SSE、课题库、教案编辑（草稿）、课件预览与全屏演示、历史时间线/对比/整版与单页恢复 | MCP 集成测试全通过；浏览器验证 Studio 全流程与实时刷新 |
| ④ Skill + 精品课例 | `SKILL.md` + 参考资料 + Codex 快捷指令；5 个人教A版（2024）精品课例 | 5 课全部通过 `lesson_validate` 零错误、可导出 HTML 与 Word |
| ⑤ GitHub 插件发布配套 | `plugin.json`、`.claude-plugin/plugin.json`、`mcp_config.json`、`install.ps1` / `install.sh`、多 Agent CLI 安装/卸载/自检、GitHub Actions Release 流程、完整 README | 本机测试安装/自检/卸载全链路（沙盒目录验证），零外部依赖直接运行 |

> [!IMPORTANT]
> 高中数学人教A版现行课标版为 2019 审定版（含 2024 修订印次）；精品课例与参考资料均按**人教A版（2024）**标注，具体章节号与例题措辞建议你对照手头原书复核。
