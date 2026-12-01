# Math Lesson Studio × Obsidian Prism 界面改版方案与完整变更记录

> [!NOTE]
> 本文档基于对参考项目 [RMvdesi/obsidian-prism](https://github.com/RMvdesi/obsidian-prism)（光学 UI、Smoked Obsidian 切面表面体系与阻尼弹簧动效套件）的深入调研，结合 **iOS 26 Liquid Glass 液态玻璃光学参数**，完整记录 **Math Lesson Studio（高中数学教学设计与互动课件工坊）** 本次全量 UI 重构的设计体系、技术实现、逐轮迭代改动、巡检修复及最终落地状态。

---

## 一、现状诊断与风格映射定位

### 1. 原界面 vs 最终落地光学风格对比

| 维度 | 原 Math Lesson Studio 风格 | Obsidian Prism × iOS 26 Liquid Glass 最终风格 | 改版收益 |
| :--- | :--- | :--- | :--- |
| **基底色温与层次** | 高饱和蓝紫渐变 Mesh（`#eff4fc` / `#0b1326`），视觉层次单一 | 极低饱和度中性黑曜石/水晶底色（`#09090B` → `#0E0E11` → `#141418`），通过 **5 级明度阶梯** 建立空间纵深 | 长时间备课与公式阅读更护眼，数学公式与函数图像成为绝对视觉主角 |
| **容器与按钮材质** | 常规半透明蓝色玻璃 + 统一大圆角 | **Smoked Obsidian 切面 × iOS 26 Liquid Glass**：`backdrop-filter: blur(16–20px) saturate(180–190%)` + 透明着色 + 双层镜面倒角（`inset 0 1px 1px` / `inset 0 -1px 1px`）+ `1px` 发光边框 | 兼具精密光学仪器质感与 iOS 原生液态玻璃通透度 |
| **色彩与主题定制** | 仅 2 态（蓝白亮色 / 深蓝暗色） | **4 套光学主题**（Obsidian Dark / Warm Charcoal / Daylight Crystal / Warm Alabaster）× **5 档强调色** × **3 档圆角** × **4 档环境光** × **3 档动效**，默认跟随系统深浅 | 兼顾极客夜备、暖色护眼阅读与教室明亮投影场景 |
| **排印与字体体系** | 多平台混杂回退字体，课件锁死最小 `18px/20px` 地板缺乏主次 | 全站 Studio、1280×720 播放器、离线 HTML 与 A4 打印统一优先使用 **微软雅黑（`"Microsoft YaHei UI", "Microsoft YaHei"`）**，采用编辑级层级排版突出重点 | 标题、核心公式、定义卡与辅助元信息层次分明，零元素遮挡 |
| **交互光学反馈** | 常规 hover 变色 + 基础缩放 | **光标追踪光谱棱镜描边**（纯 CSS Mask，静止零开销）、选中行左侧 `2.5px` 发光强调条、石墨键帽（Keycap）、内联文档芯片（Inline Chip） | 交互具备物理阻尼与光学折射反馈，层次清晰 |
| **课件控制与微调** | 控制栏含冗余按钮（体检/重播/动画/跳过），课件不可实时微调 | 精简播放器底部控制坞；新增 **3 栏实时「微调课件」** 面板（版式滑块 + 7 类页型内容编辑 + 页序调整 + 草稿/版本/导出全链路贯通） | 教师无需改源码即可对任意单页进行像素级排版与文案微调 |
| **趣味桌面彩蛋** | 无 | 复刻 Obsidian Prism `dual-mascot-rig` 趣味彩蛋：默认开启底部放养 **会自主漫步、多套像素表情、拖拽重力下坠弹跳的 Hello Kitty 宠物**（自主巡航漫步、静止打盹 `Zzz`、鼠标视线跟随、7 种像素表情、拎起抛掷重力自由落体 + 墙面/地面弹性回弹 + 地面动态阴影 + 落地烟尘 + 双击抛物线跳回右下角） | 兼顾专业备课体验与灵动有趣的桌面陪伴，可在外观面板一键开关 |

### 2. 整体样式与数据同步架构

```mermaid
flowchart TD
    A["外观状态引擎 (appearance.js)<br/>localStorage + 系统深浅追踪 + 宠物开关(默认开)"] --> B["HTML 根属性同步 + index.html 防闪白预加载<br/>data-studio-theme / data-prism-palette<br/>data-prism-accent / data-prism-corners<br/>data-prism-ambient / data-prism-motion"]
    B --> C["Studio 工作台 (theme.css)<br/>5 级中性色阶 + Smoked Obsidian + iOS Liquid Glass"]
    B --> D["光标棱镜引擎 (prism-rim.js)<br/>单指针委托 + rAF 节流 + 静止零开销"]
    B --> E["互动课件播放器 (player.css / player.js)<br/>4 主题同步 + 单页 slide.style 微调 + 高对比画布"]
    B --> F["离线导出 (html-exporter.mjs / studio-server.mjs / CLI)<br/>透传 theme / palette / accent + 保留单页微调参数"]
    C --> G["外观定制弹窗 (appearance-panel.jsx)"]
    C --> H["可拖动 Hello Kitty 宠物 (pixel-companion.jsx)"]
    E --> I["实时课件微调面板 (slide-tuner.jsx)"]
    I --> J["状态与版本引擎 (use-studio.js / diff.mjs)<br/>600ms 草稿防抖 + 版本发布 + style 差异追踪"]
    G --> A
```

---

## 二、完整 Design Token 与 iOS 26 Liquid Glass 光学体系

### 1. 四大光学主题色板（精确对齐 Obsidian Prism）

通过 `html[data-studio-theme]`（`dark` / `light`，兼容 Tailwind `@custom-variant dark`）与 `html[data-prism-palette]`（`obsidian` / `warm`）组合成四大预设：

#### 暗色双预设

| Token 角色 | **Obsidian Dark**（冷黑曜石 · 暗色默认） | **Warm Charcoal**（暖炭黑 · 护眼暗色） | 用途说明 |
| :--- | :--- | :--- | :--- |
| `--tonal-0` / `--sidebar` | `#09090B` | `#10100F` | 沉降式左侧课题库底色 |
| `--tonal-1` / `--background` | `#0B0B0E`（工作区 `#0E0E11`） | `#141413` | 主画布、页面底层与离线导出底色 |
| `--tonal-2` / `--card` | `#141418`（液态玻璃态 `rgba(30, 31, 38, 0.44–0.52)`） | `#1B1A18` | 教案分区、课件预览、历史版本切面卡 |
| `--tonal-3` / `--secondary` | `#1C1C22` | `#22201D` | 键帽底色、胶囊底、次级按钮、分段槽 |
| `--tonal-4` / `--popover` | `#17181EED` | `#191816ED` | 悬浮顶栏、下拉菜单、外观弹窗、对话框 |
| `--border` / `--card-border` | `#DAE4FF0D` / `rgba(255, 255, 255, 0.16)` | `#F5F0E60E` / `#F5F0E616` | 发丝级切面边界与液态玻璃发光边 |
| `--specular`（顶部高光） | `rgba(255, 255, 255, 0.30)` | `#FFF8EC26` | 卡片/顶栏顶部 `1px` 镜面反光边 |
| `--foreground` | `#F2F2F5` | `#F2EFE9` | 主标题与正文文字 |
| `--secondary-foreground` | `#C4C4CE` | `#CEC8BC` | 次级标签、按钮文字 |
| `--muted-foreground` | `#8A8A98` | `#A39E93` | 辅助元信息、时间、目录未激活项 |
| `--primary`（预设默认） | `#669DF6`（钴蓝） | `#D97757`（陶土暖铜） | 主题默认强调色 |
| `--success` / `--warning` / `--error` | `#50A37B` / `#F2B84B` / `#E5534B` | `#56A87E` / `#E5A93B` / `#E5534B` | 校验通过、提示、错误与 Diff 语义 |

#### 亮色双预设

| Token 角色 | **Daylight Crystal**（日光水晶 · 亮色默认） | **Warm Alabaster**（暖雪花石膏 · 纸感亮色） | 用途说明 |
| :--- | :--- | :--- | :--- |
| `--tonal-0` / `--sidebar` | `#E8EEF6` | `#EBE6DC` | 沉降式冷灰蓝 / 暖亚麻侧边栏 |
| `--tonal-1` / `--background` | `#F4F7FB` | `#F6F4EE` | 极净浅冷白 / 纸感米白主画布与离线导出底色 |
| `--tonal-2` / `--card` | `rgba(255, 255, 255, 0.62)`（课件卡 `0.48`） | `rgba(255, 253, 249, 0.64)` | 通透液态玻璃白卡片 |
| `--tonal-3` / `--secondary` | `#E9EFF8` | `#EFECE3` | 键帽、胶囊、分段轨道 |
| `--tonal-4` / `--popover` | `rgba(255, 255, 255, 0.56)` | `rgba(253, 251, 247, 0.60)` | 悬浮毛玻璃弹层 |
| `--border` / `--card-border` | `rgba(15, 23, 42, 0.10)` / `rgba(255, 255, 255, 0.66)` | `#2A20141D` / `rgba(255, 252, 246, 0.70)` | 液态玻璃亮边与发丝外廓 |
| `--specular`（顶部高光） | `rgba(255, 255, 255, 0.86–0.88)` | `rgba(255, 255, 255, 0.92)` | 顶部高光折射边 |
| `--foreground` | `#0F172A` | `#1C1814` | 深石板蓝 / 暖炭黑高对比正文 |
| `--secondary-foreground` | `#334155` | `#3F3830` | 次级交互文字 |
| `--muted-foreground` | `#4B5B73` | `#574F45` | 辅助说明文字 |
| `--primary`（预设默认） | `#2563EB`（钴蓝） | `#C25934`（暖赭陶） | 主题默认强调色 |
| `--success` / `--warning` / `--error` | `#059669` / `#D97706` / `#DC2626` | `#15803D` / `#D97706` / `#DC2626` | 校验与 Diff 语义色 |

---

### 2. 五档强调色系统（`data-prism-accent`）

| 强调色 ID | 名称 | 暗色主色 / 链接色 | 亮色主色 / 链接色 | 光谱棱镜四色梯度（`cobalt / iris / coral / amber`） |
| :--- | :--- | :--- | :--- | :--- |
| `auto` | **跟随主题**（默认） | 随 Obsidian(`#669DF6`) 或 Warm(`#D97757`) | 随 Crystal(`#2563EB`) 或 Alabaster(`#C25934`) | 全光谱四色：`#4285F4 → #9B72CB → #EA4335 → #FBBC04` |
| `cobalt` | **钴蓝 Cobalt** | `#669DF6` / `#8AB4F8` | `#2563EB` / `#1D4ED8` | `#3B82F6 → #60A5FA → #38BDF8 → #93C5FD` |
| `iris` | **鸢尾紫 Iris** | `#A58AF8` / `#BBA6FF` | `#7C3AED` / `#6D28D9` | `#8B5CF6 → #A78BFA → #C084FC → #DDD6FE` |
| `amber` | **琥珀金 Amber** | `#F2B84B` / `#F6CB75` | `#D97706` / `#B45309` | `#F59E0B → #FBBF24 → #EA580C → #FDE68A` |
| `mono` | **石墨单色 Mono** | `#D4D7E0` / `#E2E5EE`（字色 `#0E0F14`） | `#334155` / `#1E293B`（字色 `#F8FAFC`） | 银灰单色光谱，棱镜光强倍率自动衰减为 `0.32` |

---

### 3. 圆角比例、环境光、动效与无障碍降级

- **圆角比例（`data-prism-corners`）**：
  - `sharp`（利落）：`r-sm: 2px` / `r-md: 4px` / `r-lg: 8px` / `r-xl: 12px` / `r-2xl: 14px`
  - `balanced`（均衡默认）：`r-sm: 4px` / `r-md: 6px` / `r-lg: 10px` / `r-xl: 14px` / `r-2xl: 16px`
  - `soft`（柔润）：`r-sm: 6px` / `r-md: 10px` / `r-lg: 14px` / `r-xl: 18px` / `r-2xl: 22px`
- **环境光强度（`data-prism-ambient`）**：`0`（关闭）/ `0.35`（微弱）/ `0.7`（标准默认）/ `1`（明亮），统一调控地平线光晕与光标棱镜 `--prism-strength`。
- **动效档位（`data-prism-motion`）**：`standard`（阻尼弹簧）/ `subtle`（精简）/ `off`（关闭），自动遵守 `@media (prefers-reduced-motion: reduce)`。
- **降低透明度无障碍适配**：新增 `@media (prefers-reduced-transparency: reduce)` 媒体查询，当系统开启“降低透明度”时自动将玻璃面回退为高不透明度实体表面，避免文字可读性下降。

---

### 4. iOS 26 Liquid Glass × Smoked Obsidian 核心光学材质配方

1. **iOS 26 Liquid Glass 光学参数规范（Studio 与 Player 统一对齐）**：
   | 表面层级 | 亮色模式（Daylight Crystal / Warm Alabaster） | 暗色模式（Obsidian Dark / Warm Charcoal） |
   | :--- | :--- | :--- |
   | **高斯模糊与饱和度** | Chrome `blur(20px) saturate(180%)` · 卡片/按钮 `blur(16px) saturate(180%)` | Chrome `blur(20px) saturate(190%)` · 卡片 `blur(18px) saturate(190%)` · 按钮 `blur(16px) saturate(190%)` |
   | **液态玻璃按钮底色** | 默认 `rgba(255, 255, 255, 0.40–0.42)` · 悬停 `0.64–0.68` · 按压 `0.24` | 默认 `rgba(255, 255, 255, 0.11)` · 悬停 `0.19` · 按压 `0.065` |
   | **卡片 / 悬浮条底色** | 卡片 `rgba(255, 255, 255, 0.48–0.62)` · 悬浮条 `0.44–0.46` | 卡片 `rgba(30, 31, 38, 0.44–0.52)` · 悬浮条 `rgba(28, 29, 36, 0.50)` |
   | **1px 发光边框** | 常规 `rgba(255, 255, 255, 0.64–0.66)` · 悬停 `0.90–0.94` | 常规 `rgba(255, 255, 255, 0.16–0.24)` · 悬停 `0.42` |
   | **双层镜面倒角与外廓** | `inset 0 1px 1px rgba(255,255,255,0.86)` + `inset 0 -1px 1px rgba(15,23,42,0.06)` + `0 0 0 0.5px rgba(15,23,42,0.09)` | `inset 0 1px 1px rgba(255,255,255,0.30–0.34)` + `inset 0 -1px 1px rgba(0,0,0,0.22–0.28)` |
2. **光标追踪光谱棱镜描边（`[data-prism-rim]`）**：
   - 克制应用于悬浮顶栏、课堂安排 Banner、关键弹窗与空状态欢迎卡；排除 `fixed` 弹窗与悬浮顶栏的 `position: relative` 覆盖，防止定位偏移。
   - 纯 CSS `1px` 镂空 `mask` 实现，全页仅注册 1 个 `pointermove` 委托监听，按边界盒命中后单帧 `rAF` 更新 `--prism-px` / `--prism-py`，移出即归零休眠（**0 常驻 rAF、0 WebGL 上下文**）。
3. **排印与阻尼弹簧曲线**：
   - 正文字体：`"Microsoft YaHei UI", "Microsoft YaHei", "PingFang SC", "Noto Sans SC", "Inter", system-ui, sans-serif`
   - 等宽字体：`"JetBrains Mono", "Cascadia Code", "SF Mono", Consolas, "Microsoft YaHei UI", ui-monospace, monospace` + `font-variant-numeric: tabular-nums`
   - Studio 曲线：`--ease-out: cubic-bezier(0.16, 1, 0.3, 1)`、`--ease-spring: cubic-bezier(0.34, 1.4, 0.64, 1)`、`--ease-sidebar: cubic-bezier(0.22, 1.08, 0.36, 1)`
   - 课件动效曲线：`--mls-ease: cubic-bezier(0.19, 1, 0.22, 1)`、`--mls-spring: cubic-bezier(0.28, 1.32, 0.54, 1)`，单页动效总时长严格控制在 `[300ms, 800ms]` 预算内（`--mls-d1: 360ms`、`--mls-d2: 520ms`，stagger 步进 `42ms`、上限 `220ms`），全部使用 GPU 合成属性。

---

## 三、全界面逐模块落地实现

### 模块 1：双平面全局壳层、沉降侧边栏与防闪白初始化

- **首屏防闪白脚本（[index.html](../src/studio/index.html)）**：在 React 挂载之前同步读取 `localStorage["math-lesson-studio-appearance"]`（向下兼容旧键 `math-lesson-studio-theme`）与 `prefers-color-scheme`，立即写入 `<html>` 全部 6 个 `data-*` 属性，消除页面刷新瞬间的闪白。
- **沉降式侧边栏（[main.jsx](../src/studio/client/main.jsx)）**：最深一级 `--sidebar` 底色 + 右侧 `1px` 发丝边构成双平面结构；品牌区为切割棱镜徽标；搜索框内置石墨快捷键帽 `/`（按 `/` 聚焦、`Esc` 清空）；选中课题行左侧呈现 `2.5px` 垂直渐变发光指示条与径向光晕；底部固定「外观与光学设置」快捷入口与当前主题名展示。

### 模块 2：悬浮光学顶栏与「外观与光学设置」面板

- **悬浮顶栏（`.workbench-bar`）**：iOS 液态玻璃切面悬浮条 + 顶部镜面高光 + 光标棱镜描边；中央为 3 段视图切换器（教学设计 / 互动课件 / 历史与对比）；右侧集成明暗快切、外观设置入口、导出下拉组与 SSE 在线遥测指示点。
- **外观设置面板（[appearance-panel.jsx](../src/studio/client/appearance-panel.jsx)）**：
  - 2×2 主题微缩预览卡（Obsidian Dark / Warm Charcoal / Daylight Crystal / Warm Alabaster）+「跟随系统深浅」开关；
  - 5 枚强调色环（跟随主题 / 钴蓝 / 鸢尾紫 / 琥珀金 / 石墨单色）；
  - 圆角风格（利落 / 均衡 / 柔润）、环境光强（关闭 / 微弱 / 标准 / 明亮）、动效反馈（阻尼弹簧 / 精简 / 关闭）三组紧凑分段器；
  - **Hello Kitty 像素宠物开关**（默认开启，即时切换显示/隐藏）。

### 模块 3：教学设计视图（[lesson-design.jsx](../src/studio/client/lesson-design.jsx)）

- **课堂安排 Banner（`.lesson-banner`）**：Smoked Obsidian 切面卡 + 地平线环境光 + 光学分段**课堂节奏条（`.rhythm-track`）**（点击平滑滚动至对应教学环节）。
- **校验状态与正文切面卡**：校验遥测胶囊（`已通过校验` / `草稿已保存`）；教学环节序号 `01`、`02` 改为石墨键帽方块，课件跳转按钮 `P1`、`P2` 改为单框内联文档芯片（Inline Chip）。
- **右侧悬浮目录（`.outline-card`）**：接入 `IntersectionObserver` 滚动联动，当前阅读章节自动高亮左侧 `2px` 强调色光条。
- **教案编辑模式**：沉降微槽输入框 + 强调色聚焦光环 + `$…$` 键帽提示。

### 模块 4：互动课件工作区、1280×720 播放器与实时「微调课件」

- **Studio 课件工作区（[lesson-slides.jsx](../src/studio/client/lesson-slides.jsx)）**：
  - 左侧课件目录接入 `<RichText>` 渲染内联 KaTeX 数学公式（彻底消除原始 `$...$` 源码外露）；当前页缩略图配备强调色光框与左侧 `2.5px` 发光条；
  - `<GraphPreview>` 函数缩略图随当前 `theme + palette + accent` 动态适配坐标轴与曲线高对比配色；
  - 放映工具栏采用 `flex-wrap: wrap` + `white-space: nowrap` 防折行，集成「微调课件」切换按钮与「全屏放映 `F`」。
- **1280×720 互动课件播放器（[player.css](../src/player/player.css) / [player.js](../src/player/player.js)）**：
  - **4 主题 × 5 强调色同步**：新增 `setAppearance({ theme, palette, accent })`（完全兼容旧 `setTheme(theme)`）；7 类课件页型（`title`、`concept`、`graph`、`steps`、`quiz`、`table`、`summary`）全部升级为 iOS 26 Liquid Glass 无遮挡像素级版式；
  - **微软雅黑编辑级层级排版**：取消强制 `18px / 20px` 地板字号约束，强化主标题、展示公式（`.mls-formula-box` / `.mls-math-display`）与核心定义卡的视觉重心，辅助说明适度收束，杜绝溢出与重叠；
  - **精简底部控制坞（`.mls-bar`）**：移除「体检（`qa`）」「重播（`replay`）」「动画（`anim`）」「跳过」按钮与 `.mls-qa-pill`，仅保留纯净教学控制（上页 / 页码 / 下页、进度条、批注、重置、明亮/深色分段切换、离线冷调/暖调切换、全屏）；
  - **富文本公式混排修复**：`richHTML()` 先使用占位符隔离 `$...$` / `$$...$$` 数学片段，再执行 `**加粗**` 等富文本解析，修复 `**...$math$...**` 错乱；
  - **高对比画布算法**：更新 `readableChartColor(color, theme, palette)` 基准底色亮度适配 4 套主题，函数坐标画布不叠加高斯模糊滤镜，确保函数曲线锐利清晰。
- **实时手动「微调课件」（[slide-tuner.jsx](../src/studio/client/slide-tuner.jsx)）**：
  - 点击「微调课件」切换为 **3 栏联调布局**（左侧目录 + 中央实时 1280×720 舞台 + 右侧微调面板，`<=1040px` 自动堆叠）；
  - **「版式」分页（写入 `slide.style` 并由 `_applySlideStyle()` 实时映射为 CSS 变量）**：
    - 正文字号缩放：`85%–120%`（步进 `5%`）→ `--mls-text-scale`（安全钳制 `[0.8, 1.3]`）；
    - 公式字号缩放：`85%–130%`（步进 `5%`）→ `--mls-math-scale`（安全钳制 `[0.8, 1.4]`）；
    - 排版留白密度：`紧凑 (0.8)` / `标准 (1)` / `舒展 (1.22)` → `--mls-pad-scale`；
    - 双栏左右比例：`35%–65%`（步进 `1%`）→ `--mls-split`（安全钳制 `[32%, 68%]`，支持 `title`、`concept`、`graph`、`steps`、`summary` 五类双栏页型）；
    - 页序微调（上移一页 / 下移一页）与「恢复本页默认版式」一键复位。
  - **「内容」分页**：支持全部 7 类页型的标题、副标题、环节标签、核心素养、学习目标、问题情境、要点、核心定义、LaTeX 公式、思考题解析、函数图像引导与结论、例题与推导步骤、测验题干选项解析、表格表头与单元格、思维导图中心分支与分层作业实时编辑。
  - **草稿、版本 Diff 与导出贯通**：[use-studio.js](../src/studio/client/use-studio.js) 抽出 `queueLessonDraft()` 并新增 `updateSlides()`（600ms 防抖存草稿）；[diff.mjs](../src/core/diff.mjs) 新增 `literacy`（核心素养）、`center`（中心主题）、`style`（版式微调）差异字段追踪；离线 HTML 导出完整保留全部单页 `slide.style`。
- **离线 HTML 与 A4 打印导出**：
  - [api.js](../src/studio/client/api.js) `exportUrl()`、[studio-server.mjs](../src/server/studio-server.mjs) `/export/html`、[bin/math-lesson-studio.mjs](../bin/math-lesson-studio.mjs) CLI 与 [html-exporter.mjs](../src/exporters/html-exporter.mjs) `buildStandaloneSlideHtml()` 全链路支持 `theme`、`palette`、`accent` 透传；
  - 消除 `#eff4fd` 硬编码底色，按 4 套主题动态写入 `#0b0b0e` / `#141413` / `#f4f7fb` / `#f6f4ee`，单文件断网即开且零闪白；A4 打印版教案同步升级微软雅黑与预览顶栏。

### 模块 5：自主漫步、多表情与重力下坠的 Hello Kitty 像素宠物（[pixel-companion.jsx](../src/studio/client/pixel-companion.jsx)）

参考 `RMvdesi/obsidian-prism` 的 `dual-mascot-rig.js` 行为状态机与轻量化物理设计，实现完整桌面伴侣体验：

- **默认开启**：`DEFAULT_APPEARANCE.companion = true`（[appearance.js](../src/studio/client/appearance.js)），首次打开即停靠在视口底部右下角，可在外观面板随时开关（关闭时卸载且零资源占用）。
- **精细像素艺术与 7 种动态表情**：24×24 `crispEdges` SVG 像素画（雪白圆耳、右侧经典红色蝴蝶结、双侧三根胡须、红内搭 + 皇家蓝背带裤 + 黄色纽扣 + 独立左右白爪与小脚），支持 7 种实时切换的表情与像素特效：
  - `normal`（常态自然眨眼）与 `curious`（鼠标靠近 220px 内自动转头与眼神跟随）；
  - `happy`（点击互动、小跳或落地恢复：`^ ^` 弯弯笑眼 + 亮粉腮红 + 举起小爪 + 飘升 `♥` / `✦`）；
  - `surprised`（被拎起悬空或撞墙回弹：圆睁带高光 `O O` 眼 + 红色 `!` 气泡 + 悬垂踢蹬小脚）；
  - `falling`（高空重力下坠：纵向拉伸变形 + 惊慌张爪 + 动态地面投影缩放）；
  - `dizzy`（高空硬着陆 `impact > 740 px/s`：可爱 `> <` 晕眼 + 头顶绕转金色 `✦ ✧` 星星 + 左右晃头，约 1.15s 后微笑恢复）；
  - `sleepy`（安静无交互约 18s 后进入打盹：`– –` 闭合睡眼 + 蜷缩呼吸 + 飘浮 `z Z` 气泡，点击或拖拽 0ms 瞬时唤醒）。
- **自主漫步与零闲置能耗**：
  - 沿视口底部平面自主决策：随机水平漫步（桌面端自动避开左侧边栏底部按钮区域 `x >= 240`）、2 帧像素迈步与轻前倾、好奇张望、偶尔原地开心小跳或进入静音打盹；
  - `requestAnimationFrame` 物理循环仅在行走/跳跃/下落期间运行，进入 `idle` / `sleep` 后完全停止（**0 常驻 rAF**），帧内直接写 DOM `transform`（0 React 重渲染开销）。
- **真实抛掷、重力下坠与回弹物理**：
  - Pointer Capture 捕获拖拽，采样最近 95ms 指针轨迹计算松手初速度 `(vx, vy)`；
  - 松手进入 `GRAVITY = 2200 px/s²` 重力自由落体，支持左右墙面反弹（回弹系数 `0.56` + 转向）、顶部防越界、底部地面多次弹性回弹（`0.44`）+ 挤压拉伸（squash & stretch）+ 落地烟尘粒子（`.companion-dust`）+ 地面同步接触阴影（`.companion-floor-shadow`，随离地高度自动缩放淡化）；
  - 单击即时呈现笑眼并弹出 7 条数学备课寄语（iOS Liquid Glass 边界自适应气泡），**双击**取消单击延时起跳并沿精准抛物线跳回右下角小窝，落地坐标持久化至 `localStorage["math-lesson-studio-companion-x"]`；完整兼容 `prefers-reduced-motion` 与 `motion="off"`。

### 模块 6：历史版本、差异对比与空状态欢迎舞台

- **历史版本与 Diff（[lesson-history.jsx](../src/studio/client/lesson-history.jsx)）**：发丝时间轴 + 发光当前版本节点 + 低饱和语义红/绿切面 Diff 卡片；优化 `SummaryPair` 过滤空白变更项，新增内容标注为「新增内容」而非空对比框。
- **空状态欢迎舞台**：居中棱镜徽标、地平线微光与切面网格内置课例卡片（带光标棱镜悬停描边）。

---

## 四、本次对话迭代记录与巡检修复明细

### 1. 逐轮需求与改动演进

| 轮次 | 核心改动内容 | 涉及关键模块 |
| :--- | :--- | :--- |
| **第 1 轮** | 调研 [RMvdesi/obsidian-prism](https://github.com/RMvdesi/obsidian-prism)，产出架构方案并落地 4 套光学主题 × 5 档强调色 × 3 档圆角 × 4 档环境光 × 3 档动效、默认跟随系统深浅、光标棱镜描边、外观面板、离线 HTML 4 主题导出透传 | `appearance.js`、`appearance-panel.jsx`、`prism-rim.js`、`theme.css`、`main.jsx`、`index.html`、`player.css`、`player.js`、`html-exporter.mjs`、`studio-server.mjs`、`api.js`、`bin/math-lesson-studio.mjs` |
| **第 2 轮** | HTML 课件像素级精修：全站与课件统一微软雅黑排印、7 类页型无遮挡校准、指数缓出/阻尼弹簧动效预算 `[300ms, 800ms]`、函数画布隔离高斯模糊、修复目录原始 `$...$` 与 `**...$math$...**` 混排 | `player.css`、`player.js`、`lesson-slides.jsx`、`theme.css` |
| **第 3 轮** | 落地 iOS 26 Liquid Glass 光学参数规范与 `prefers-reduced-transparency` 降级；移除播放器「体检」「重播」「动画」「跳过」按钮与 `.mls-qa-pill`；取消 `18px/20px` 地板字号改用编辑级层级排版；新增 3 栏实时「微调课件」并打通草稿/Diff/版本/导出 | `theme.css`、`player.css`、`player.js`、`slide-tuner.jsx`、`lesson-slides.jsx`、`use-studio.js`、`diff.mjs`、`tests/mcp-and-exporters.test.mjs` |
| **第 4 轮** | 将右下角像素宠物重制为 24×24 像素风 **Hello Kitty**，实现 Pointer 自由拖拽、速度倾角、悬垂小爪、弹簧落地回弹、视口钳制、位置持久化、双击复位与自适应边界气泡 | `pixel-companion.jsx`、`theme.css` |
| **第 5 轮** | 推送核心改版提交 `7f1fe4b` 至 GitHub `origin/main`；将 Hello Kitty 宠物调整为**默认开启**（`DEFAULT_APPEARANCE.companion = true`）；并将完整方案与对话变更整理写入 `docs/obsidian_prism_ui_plan.md` | `appearance.js`、`src/studio/studio.js`、`docs/obsidian_prism_ui_plan.md` |
| **第 6 轮** | 深度复刻 Obsidian Prism `dual-mascot-rig` 桌面伴侣体验：为 Hello Kitty 新增自主漫步/打盹 `Zzz`/鼠标视线跟随、7 种像素表情（常态/好奇/开心/惊吓/下坠/晕眩/睡眠）+ 像素特效、真实抛掷重力下坠与墙面/地面弹性回弹物理、动态地面接触阴影、落地烟尘以及双击抛物线跳回右下角 | `pixel-companion.jsx`、`theme.css`、`appearance-panel.jsx`、`src/studio/studio.js`、`src/studio/studio.css`、`docs/obsidian_prism_ui_plan.md` |

### 2. 多端实机巡检中发现并修复的问题

1. **外观设置弹窗定位偏移屏外（`y = 3071px`）**：未分层 CSS `[data-prism-rim] { position: relative; }` 覆盖了 Tailwind `@layer utilities` 的 `fixed`。通过 `[data-prism-rim]:not([data-slot="dialog-content"], .workbench-bar)` 及显式居中固定定位彻底修复。
2. **移动端 `390×844` 课件页横向溢出（原 `1144px`）**：`.slide-index ol` 横向条撑破布局视口。为 `html, body, .studio-shell, .studio-workspace, .slides-layout, .projection` 增加 `overflow-x: clip; max-width: 100%`，并在 `max-width: 860px` 断点堆叠 `.slides-layout`。
3. **课件目录公式源码外露与 `**...$math$...**` 错乱**：`lesson-slides.jsx` 目录接入 `<RichText>` 并限定 `.slide-link-copy .mls-math { font-size: 1em; }`；`player.js` `richHTML()` 增加数学片段占位保护。
4. **单页内容边界微裁切与公式溢出**：收紧 `.mls-graph-side` 竖向间距消除第 3 页底部微裁切，微调 `.mls-formula-box`（`23px`）与 `.mls-math-display`（`23.5px`）消除第 4 页展示公式横向溢出。
5. **3 栏「微调课件」过早折行与工具栏竖排换行**：将 3 栏堆叠断点下调至 `@media (max-width: 1040px)`，并为 `.projection-toolbar` 增加 `flex-wrap: wrap` 与 `.projection-position` / `.plan-status` 的 `white-space: nowrap`。
6. **宠物双击跳回被第一次点击提前起跳打断**：首版单击 `pointerup` 立即触发垂直跳跃导致第 2 次点击落空。改为单击先即时反馈笑眼与爱心、230ms 后再起跳，并在 340ms 双击窗口内精准取消单击跳跃、改走抛物线回位；同时将自主漫步范围在桌面端限制在 `x >= 240` 以避开左侧底部「外观与光学」按钮，并区分主动跳跃（保持笑眼）与拖拽坠落（惊吓/晕眩表情）。

---

## 五、完整文件级变更清单

### 新增文件（6 个）

| 文件路径 | 职责说明 |
| :--- | :--- |
| [appearance.js](../src/studio/client/appearance.js) | 外观状态引擎：管理 `themeMode`（默认 `system`）、`palette`、`accent`、`corners`、`ambient`、`motion`、`companion`（默认 `true`），读写 `localStorage` 并同步 `<html>` 属性 |
| [appearance-panel.jsx](../src/studio/client/appearance-panel.jsx) | Obsidian Prism 风格「外观与光学设置」弹窗（4 主题预览卡、跟随系统开关、5 强调色环、圆角/环境光/动效分段器、Hello Kitty 宠物开关） |
| [prism-rim.js](../src/studio/client/prism-rim.js) | 光标追踪光谱棱镜描边引擎（单委托监听 + 边界盒命中 + 单帧 `rAF` 节流，静置与触屏零开销） |
| [slide-tuner.jsx](../src/studio/client/slide-tuner.jsx) | 实时手动「微调课件」面板（版式滑块、7 类页型内容与公式编辑、上下调序、一键恢复默认版式） |
| [pixel-companion.jsx](../src/studio/client/pixel-companion.jsx) | 默认开启的可拖动 24×24 像素风 Hello Kitty 桌面宠物（Pointer 拖拽倾角、悬垂小爪、弹簧落地、视口钳制、位置持久化、双击复位、边界自适应液态玻璃气泡） |
| [obsidian_prism_ui_plan.md](./obsidian_prism_ui_plan.md) | 本设计方案与全量变更记录文档 |

### 修改文件（23 个）

| 文件路径 | 核心改动内容 |
| :--- | :--- |
| [index.html](../src/studio/index.html) | 注入默认 `data-*` 属性与首屏内联防闪白外观预加载脚本 |
| [theme.css](../src/studio/client/theme.css) | 完整重构 Design Token、微软雅黑排印、4 主题 × 5 强调色 × 3 圆角 × 4 环境光 × 3 动效、iOS 26 Liquid Glass 材质、光标棱镜 Mask、3 栏微调布局、Hello Kitty 宠物动效与响应式防溢出 |
| [main.jsx](../src/studio/client/main.jsx) | 接入 `useAppearance`、`prism-rim`、`AppearancePanel`、`PixelCompanion`，升级双平面侧边栏、`/` 快捷键搜索、悬浮顶栏遥测与空状态欢迎舞台 |
| [use-studio.js](../src/studio/client/use-studio.js) | 抽离 `queueLessonDraft()` 并新增 `updateSlides()`，支持课件微调 600ms 防抖存草稿与版本发布 |
| [lesson-design.jsx](../src/studio/client/lesson-design.jsx) | 升级环节键帽、内联课件芯片，补充右侧教案目录 `IntersectionObserver` 当前章节滚动高亮 |
| [lesson-slides.jsx](../src/studio/client/lesson-slides.jsx) | 目录 `<RichText>` 公式渲染、`<GraphPreview>` 主题动态配色、接入 3 栏「微调课件」工作流与 `player.setAppearance()` 实时同步 |
| [lesson-history.jsx](../src/studio/client/lesson-history.jsx) | 升级版本时间线与 Diff 展示，`SummaryPair` 自动隐藏空字段并标注「新增内容」 |
| [button.jsx](../src/studio/client/components/ui/button.jsx)、[card.jsx](../src/studio/client/components/ui/card.jsx)、[dialog.jsx](../src/studio/client/components/ui/dialog.jsx)、[dropdown-menu.jsx](../src/studio/client/components/ui/dropdown-menu.jsx)、[input.jsx](../src/studio/client/components/ui/input.jsx)、[textarea.jsx](../src/studio/client/components/ui/textarea.jsx) | 清理与 Smoked Obsidian / iOS Liquid Glass 冲突的硬编码 ring、圆角与背景类，统一焦点环与蒙层透明度 |
| [player.css](../src/player/player.css) | 落地 iOS 26 Liquid Glass 光学材质、4 主题 × 5 强调色、微软雅黑编辑级排版层级、单页 `slide.style` CSS 变量钩子、无遮挡像素级版式与精简控制坞 |
| [player.js](../src/player/player.js) | 移除 `qa`/`replay`/`anim`/`skip` 控件；新增 `setAppearance()` 与 `_applySlideStyle()`；修复 `richHTML()` 公式混排；升级 `readableChartColor()` 4 主题画布对比度 |
| [api.js](../src/studio/client/api.js)、[studio-server.mjs](../src/server/studio-server.mjs)、[html-exporter.mjs](../src/exporters/html-exporter.mjs)、[bin/math-lesson-studio.mjs](../bin/math-lesson-studio.mjs) | 离线 HTML 导出全链路透传 `theme` / `palette` / `accent` 并保留单页微调参数，消除 `#eff4fd` 硬编码底色，同步更新 A4 打印模板排印与预览栏 |
| [diff.mjs](../src/core/diff.mjs) | 新增 `literacy`（核心素养）、`center`（中心主题）、`style`（版式微调）差异字段标签 |
| [mcp-and-exporters.test.mjs](../tests/mcp-and-exporters.test.mjs) | 新增 `dark + warm + amber` 离线 HTML 导出断言及 `qa` / `replay` / `anim` 按钮移除回归断言 |
| `src/studio/studio.css` & `src/studio/studio.js` | 通过 `npm run build:studio` 编译生成最新静态构建产物 |

---

## 六、验证结果与当前仓库状态

### 验收清单（全部通过）

- [x] **4 套主题 × 5 档强调色 × 3 档圆角 × 4 档环境光 × 3 档动效**：即时生效、刷新持久化、默认跟随系统深浅且首屏零闪白。
- [x] **iOS 26 Liquid Glass × Smoked Obsidian 质感一致**：Studio 工作台、1280×720 播放器与离线 HTML 导出视觉完全统一。
- [x] **课件排印、控制坞与实时微调达标**：全站与课件统一微软雅黑，重点突出且 7 类页型无遮挡；移除「体检」「重播」「动画」「跳过」按钮；3 栏「微调课件」支持版式与内容实时调整、草稿/版本 Diff 与离线导出保留。
- [x] **自主漫步、多表情与重力下坠 Hello Kitty 宠物**：默认开启，自主巡航漫步、静置打盹 `Zzz`、7 种像素表情与特效、拖拽松手重力下坠 + 墙面/地面弹性回弹 + 动态接触阴影 + 高空着陆晕眩星星 + 双击抛物线跳回右下角（且移除鼠标悬停文字提示）均经浏览器实机验证通过。
- [x] **自动化构建、测试与多端浏览器巡检**：`npm run build:studio` 构建成功；`npm test` **8/8 全部通过**；桌面端（`1440px` / `1280px` / `1152px`）与移动端（`390×844`）多主题、全页型实机渲染 **0 JS 报错、0 横向溢出**。

### 里程碑交付记录

- **阶段 A（提交 `7f1fe4b`）**：全量落地 Obsidian Prism × iOS 26 Liquid Glass 光学体系、微软雅黑排印、精简课件控制坞、3 栏实时「微调课件」、离线 HTML 4 主题导出与可拖动 Hello Kitty 像素宠物（28 个文件，+5739 / -1292 行）。
- **阶段 B（后续迭代提交）**：
  1. [appearance.js](../src/studio/client/appearance.js)：将 Hello Kitty 像素宠物设为默认开启（`DEFAULT_APPEARANCE.companion = true`）。
  2. [pixel-companion.jsx](../src/studio/client/pixel-companion.jsx)、[theme.css](../src/studio/client/theme.css)、[appearance-panel.jsx](../src/studio/client/appearance-panel.jsx) 及重编产物 `src/studio/studio.js` / `src/studio/studio.css`：升级 Hello Kitty 自主漫步、7 种像素表情、静置打盹与抛掷重力下坠回弹物理，并移除鼠标悬停 `title` 提示。
  3. [obsidian_prism_ui_plan.md](./obsidian_prism_ui_plan.md)：沉淀并同步完整设计方案与全量变更记录。
