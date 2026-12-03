# 数学备课工坊

面向高中数学教师的 AI 备课插件。用同一份教案生成互动课件，在 Studio 中预览、编辑和对比历史版本，也可导出 Word 教案与离线 HTML 课件。

## AI 安装

把下面这段提示词复制给能执行终端命令的 Codex、Antigravity、Claude Code 或 Cursor。

```text
请帮我安装数学备课工坊（https://github.com/jzhangsoochow/MathLessons.git），检查 Git 和 Node.js 18+，克隆或复用仓库，在仓库根目录按当前 AI 客户端选择 codex、antigravity、claude 或 cursor，执行 node bin/math-lesson-studio.mjs install --target <目标> 安装技能并注册 MCP，再运行 node bin/math-lesson-studio.mjs doctor 自检，并用 node bin/math-lesson-studio.mjs studio 打开工作台验证。
```

## 项目演示

以下截图和下载课件均使用「黑曜石深色」主题。

[下载《函数的单调性》互动课件演示](./assets/demo/monotonicity-demo.zip?raw=true)。解压后用浏览器打开 `monotonicity-demo.html`，即可离线翻页、调整图像参数和批注。

### 教学设计

![数学备课工坊教学设计页面，展示课题库、课堂安排和教案目录](./assets/demo/studio-lesson-obsidian.jpg)

### 互动课件

![函数的单调性互动课件，展示坐标图、参数滑块和课件目录](./assets/demo/studio-slides-obsidian.jpg)
