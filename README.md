# 数学备课工坊（Math Lesson Studio）

> **零依赖、纯 GitHub 分发的高中数学教案与互动课件 Agent 插件** —— 优先适配 **Codex 桌面版（Windows）**，同时内置 **Antigravity / Claude Code / Cursor** 通用插件清单与安装脚本。

老师只需在 Codex（或其他支持 MCP 的 Agent）中输入课题，即可生成**人教A版（2024）规范教案** + **与教案环节一一对应的 16:9 互动投影课件**，并自动为每个课题保存**最近 5 个版本**（加星版本永不清理）与细粒度修改记录。

---

## 核心特性

- **教案与课件同源**：同一份 Lesson JSON 驱动教案（9 大板块 + 彩色环节时间条）与互动课件，点击教学过程页码直达对应课件页。
- **7 类课件模板 + 6 类课堂互动组件**：
  - 坐标系网格（自适应刻度 / π 刻度 / 等比例坐标、拖拽缩放、悬停读数）
  - 鼠标手绘 / 擦除函数图像（笔迹按世界坐标保存，支持"显示答案"动画叠加比对）
  - 参数滑块联动（实时公式高亮 + 导出量读数 + 自动演示 + 留痕对比）
  - 步骤逐步显示与自动回放（支持演算区手写或每步联动图像）
  - 全局手写批注层（多色笔 / 荧光笔 / 橡皮 / 撤销，按页自动持久化）
  - 选择 / 多选 / 判断即时反馈（动效反馈 + 展开解析 + 得分统计）
  - 全部互动状态一键重置
- **投影级版式与教学动画**：1280×720 等比缩放，正文 ≥ 18px、公式 ≥ 20px、内容区填充率 ≥ 80%（内置 QA 体检尺）；动画严格控制在 `0.3–0.8s`，支持跳过（`S`）、重播（`R`）、一键关闭。
- **历史版本与修改记录**：
  - 统一存储在 `~/MathLessons`（Windows：`C:\Users\<用户名>\MathLessons`），多宿主共享
  - 每课题保留最近 **5 个未加星版本** + **无限加星保护版本**，Studio 编辑先存草稿不占名额
  - 支持逐段/逐页版本对比、整版恢复、**局部恢复**（单环节 / 单页）与细粒度修改记录流
- **全离线可用导出**：
  - 离线单文件 `课件.html`（教室电脑双击即可投影上课，不依赖 Codex 或网络）
  - 标准 `教案.docx`（纯 Node 生成，含原生可编辑 Word OMML 数学公式）与打印版 PDF
- **零外部运行依赖**：仅需 Node.js ≥ 18，**无需发包到 npm，无需 `npm install`**，克隆即用。

---

## 快速安装（纯 GitHub 分发）

### 方式一：本地克隆仓库安装（推荐）

```powershell
git clone https://github.com/<你的用户名>/MathLessons.git
cd MathLessons

# 安装到 Codex 桌面版 / CLI（写入 ~/.codex/config.toml、安装 Skill 与快捷指令）
node bin/math-lesson-studio.mjs install --target codex

# 自检
node bin/math-lesson-studio.mjs doctor
```

> 若希望把程序复制到 `%USERPROFILE%\.math-lesson-studio`（这样删除克隆目录也不影响 Codex），加 `--copy-to-home` 参数即可；若所用 Codex 版本较旧、不支持技能目录，可加 `--append-agents-md`。

### 方式二：Windows PowerShell 一行远程安装（发给同事用）

将仓库推送到 GitHub（并在推送 `v0.1.0` tag 后由 GitHub Actions 自动生成含离线 KaTeX `.woff2` 字体的 Release 包），其他老师只需运行：

```powershell
$env:MLS_REPO="<你的用户名>/MathLessons"
irm https://raw.githubusercontent.com/<你的用户名>/MathLessons/main/install.ps1 | iex
```

macOS / Linux：

```bash
MLS_REPO="<你的用户名>/MathLessons" curl -fsSL https://raw.githubusercontent.com/<你的用户名>/MathLessons/main/install.sh | bash
```

### 多 Agent 支持（Antigravity / Claude Code / Cursor）

```powershell
# Antigravity（安装到 ~/.gemini/config/plugins/math-lesson-studio/）
node bin/math-lesson-studio.mjs install --target antigravity

# Claude Code
node bin/math-lesson-studio.mjs install --target claude

# Cursor
node bin/math-lesson-studio.mjs install --target cursor

# 一次性全部安装
node bin/math-lesson-studio.mjs install --target all
```

卸载（**保留 `~/MathLessons` 课题数据**）：

```powershell
node bin/math-lesson-studio.mjs uninstall --target codex
```

---

## 在 Codex 桌面版中使用

重启 Codex 桌面版后，直接对话即可：

- **备新课**：`帮我备一节《函数的单调性》，45 分钟，学生基础一般`
- **定制已有课**：`把第 6 页例题换成含参数单调性讨论，并写明修改原因`
- **查看与回溯历史**：`对比一下《函数的单调性》最近两版变化，把第 5 页恢复到 v1`
- **直接打开本地可视化工作台**：`打开数学备课工作台`，或在终端独立运行 `node bin/math-lesson-studio.mjs studio`

### 内置 5 个精品课例（人教A版 2024）

1. 《函数的单调性》（必修第一册）
2. 《函数 $y=A\sin(\omega x+\varphi)$ 的图象》（必修第一册）
3. 《等差数列的概念》（选择性必修第二册）
4. 《导数的几何意义》（选择性必修第二册）
5. 《椭圆及其标准方程》（选择性必修第一册）

---

## 离线 KaTeX 字体（可选）

导出课件在有网时自动加载 KaTeX，无网时自动启用内置公式渲染器。若希望在完全断网的教室电脑上也呈现原生 KaTeX 排版，可在联网环境运行一次：

```powershell
node scripts/vendor-katex.mjs
```

该脚本只下载 `.woff2` 字体（约 350KB）到 `vendor/katex/`；之后导出的每个 `课件.html` 都会自动内嵌 KaTeX（单文件约 500–600KB）。通过 GitHub Actions 打 `v*` 标签发布的 Release 包已自动包含离线 KaTeX。

---

## 设计文档

完整的架构设计、互动组件规范、动画与版式标准、历史版本与修改记录设计见：[docs/platform_design.md](docs/platform_design.md)。

## 开发 Studio 界面

工作台使用 Glisse 液态玻璃组件。前端源文件位于 `src/studio/client/`。用 Node.js 22 或更新版本运行下面两条命令。

```powershell
npm ci
npm run build:studio
```

构建后会更新 `src/studio/studio.js` 和 `src/studio/studio.css`。发布包直接使用这两个静态文件，教室电脑可按原安装方式使用。

## 本地测试

```powershell
npm test
```

## 许可证

MIT License
