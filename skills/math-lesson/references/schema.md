# Lesson JSON Schema 与语义修改参考

## 1. 从讲课思路到课件

先把老师的讲法逐字传给 `lesson_start` 的 `outline`。可另外传 `flow`，每个元素含稳定的 `id`、`stage` 和已指定的 `minutes`，还可传 `teacher`、`student`、`intent`。有明确分段时以此为准。工具仅提供可修订的骨架、分镜与研讨建议，按原话核实。只有课题名时采用 `auto`，老师提供局部条件时用 `collaborative`，整堂课按指定流程执行时用 `teacher`。

`intent.questions` 最多三项，每项有问题、原因、建议。检查已有决定与原话，不要求教师重复确认。数学条件没有矛盾且思路成熟时直接完成。明确要求照做时设置 `discussion:false`。时间冲突会出现在 `intent.issues`，保留老师给定的时间，再商议改动。

以下片段说明数据关系，生成正式课件时须填写其余环节和页面。

```json
{
  "topic": "函数的单调性",
  "textbook": "人教A版（2024）",
  "grade": "必修第一册",
  "chapter": "3.2.1",
  "type": "新授课",
  "duration": 45,
  "profile": "daily",
  "planning": {
    "mode": "teacher",
    "outline": "先花5分钟看气温曲线，再用二次函数提炼定义，最后留一道独立检测。",
    "flow": [
      { "id": "t1", "stage": "观察气温", "minutes": 5 },
      { "id": "t2", "stage": "从二次函数归纳定义" },
      { "id": "t3", "stage": "独立检测" }
    ],
    "discussion": false,
    "decisions": ["先让学生尝试画反例"],
    "suggestions": ["若时间不足，课后再比较两种证法"]
  },
  "design": {
    "textbook": "教材分析...",
    "students": "学情分析...",
    "objectives": ["能通过...（数学抽象）"],
    "literacy": ["数学抽象", "直观想象", "逻辑推理"],
    "keyPoints": ["..."],
    "difficulties": ["...（突破策略：...）"],
    "methods": "问题驱动、数形结合...",
    "resources": "互动课件、任务单",
    "process": [
      {
        "id": "p1",
        "sourceId": "t1",
        "stage": "情境引入",
        "minutes": 5,
        "teacher": "...",
        "student": "...",
        "intent": "...",
        "slides": [2],
        "slideIds": ["s2"]
      }
    ],
    "board": ["【概念区】...", "【方法区】...", "【例题区】..."],
    "homework": ["【基础必做】...", "【能力提升】...", "【探究思考】..."],
    "reflection": "..."
  },
  "slides": []
}
```

`profile` 可为 `daily` 日常授课、`showcase` 公开课或 `practice` 习题讲评。`design.process[].sourceId` 指向原始主线。一个原始环节可拆为多个教学环节，指定时长按其合计核对。`slideIds` 保存对应页面，优先于从 1 开始的 `slides` 页码。调整顺序后按 ID 重新计算页码。指定回看时可跨环节复用同一页。

任意页面可加 `optional:true` 设为机动页，常规前后翻页会跳过，可从目录或教师视图进入。有意留白可设 `allowBlank:true`。`cue` 只供教师使用，各字段均可省略。教师活动与学生任务缺省时沿用教案环节。

```json
{
  "cue": {
    "teacher": "先请学生各选一对点。",
    "student": "比较横坐标与函数值的大小关系。",
    "watch": "可能用有限组样本代替一般性证明。",
    "followUp": "只给三个上升的点，能断定中间都上升吗？",
    "reveal": "收齐猜想后再展示读数。",
    "board": "圈出“任意”。",
    "transition": "能否把刚才的比较写成符号语言？"
  }
}
```

## 2. 八类课件页面模板

### 2.1 `title`（封面）
```json
{
  "id": "s1",
  "type": "title",
  "section": "人教A版（2024）· 必修第一册",
  "title": "函数的单调性",
  "subtitle": "新授课 · 45 分钟",
  "objectives": ["目标1", "目标2", "目标3"],
  "literacy": ["数学抽象", "逻辑推理", "直观想象"]
}
```

### 2.2 `concept`（概念与辨析）
```json
{
  "id": "s4",
  "type": "concept",
  "section": "环节三 · 概念形成",
  "title": "增函数与减函数的严格定义",
  "progressive": true,
  "lead": "问题引入...",
  "points": ["要点 1（**关键词**高亮）", "要点 2"],
  "definition": { "label": "增函数定义", "text": "一般地，设函数 $f(x)$ 的定义域为 $I$，区间 $D \\subseteq I$：如果对于区间 $D$ 上**任意**两个自变量的值 $x_1, x_2$..." },
  "formula": "\\forall x_1, x_2 \\in D, \\quad x_1 < x_2 \\Rightarrow f(x_1) < f(x_2)",
  "think": { "q": "辨析思考题？", "a": "点击后显示的解析" }
}
```

### 2.3 `graph`（坐标系图像探究 / 手绘练习）
```json
{
  "id": "s3",
  "type": "graph",
  "section": "环节二 · 探究新知",
  "title": "横坐标变大，函数值一定变大吗？",
  "task": "在 $f(x)=x^2$ 上保持 $x_1<x_2$。预测后再比较两个函数值。",
  "graph": {
    "view": { "xmin": -4, "xmax": 4, "ymin": -1, "ymax": 10 },
    "params": [
      { "name": "x1", "tex": "x_1", "min": -3, "max": 3, "step": 0.1, "value": 1 },
      { "name": "x2", "tex": "x_2", "min": -3, "max": 3, "step": 0.1, "value": 2 }
    ],
    "constraints": [{ "lower": "x1", "upper": "x2", "gap": 0.1 }],
    "bands": [{ "from": "x1", "to": "x2" }],
    "curves": [
      { "kind": "fx", "expr": "x^2", "label": "y = x²" },
      { "kind": "point", "x": "x1", "y": "x1^2", "label": "P₁", "drag": "x1" },
      { "kind": "point", "x": "x2", "y": "x2^2", "label": "P₂", "drag": "x2" }
    ],
    "presets": [
      { "label": "右侧", "values": { "x1": 1, "x2": 2 } },
      { "label": "左侧", "values": { "x1": -2, "x2": -1 } },
      { "label": "跨原点", "values": { "x1": -2, "x2": 2 } }
    ],
    "comparison": { "question": "比较两个函数值", "left": "x1^2", "right": "x2^2", "hint": "观察到纵轴的距离。" },
    "readouts": [{ "label": "$f(x_1)-f(x_2)$", "expr": "x1^2-x2^2" }]
  },
  "observe": [{ "q": "跨原点能否直接判断？", "a": "需比较两个横坐标的绝对值。" }]
}
```

- `expr` 是数学表达式，用 `*` 显式相乘，用 `^` 表示幂。`display` 是含参数占位符的裸 TeX，例如 `"f(x)={a}x^2"`。正文中的公式用美元符号包裹。读数的标签、式子和问题必须用同一作差方向。
- 还支持参数曲线 `{"kind":"param","x":"2*cos(t)","y":"sin(t)","tmin":"0","tmax":"2*pi"}`，离散数列 `{"kind":"seq","expr":"2*n-1","nmin":1,"nmax":8}`，`segment` 线段（`x1,y1,x2,y2`，`measure:true` 显示长度），`vline` 竖线与 `hline` 水平线。点、线段和横竖线可设 `drag` 绑定参数。竖向移动线段加 `dragAxis:"y"`。
- `values` 在参数中表示升序离散数值，可排除使分母为零的点。滑块、拖动和自动演示都受 `constraints` 限制。预设中的 `values` 是覆盖初始值的对象。`focus` 指定当前研究参数，预设可切换焦点。`record` 如 `{"expr":"2+h","digits":3,"prefix":"斜率 "}` 为各预设保留读数，与 `comparison` 二选一。
- 三角函数实验用 `piScale:true`、参数或读数 `format:"pi"`。`sine:true` 联动 `A,w,phi` 的正弦公式，要求 `w>0`。`format:"shift"` 配合 `expr:"-phi/w"` 显示水平位移。圆与椭圆用 `equalAspect:true`，局部放大用与 `view` 结构相同的 `zoomView`。
- 手绘练习设 `drawMode:true`，把初始隐藏的标准图形标记为 `answer:true`。先保留学生草图，再叠加参考图形。


### 2.4 `steps`（逐步推导与例题）
```json
{
  "id": "s6",
  "type": "steps",
  "section": "环节四 · 例题讲解",
  "title": "定义法证明单调性",
  "problem": "证明函数 $f(x)=x+\\frac{1}{x}$ 在 $(1,+\\infty)$ 上单调递增。",
  "scratchpad": true,
  "startAt": 0,
  "steps": [
    { "tag": "1. 取值", "title": "任取两点", "prompt": "两点满足什么条件？", "pause": true, "blank": true, "mistake": "只选两个具体数。", "body": "任取 $x_1, x_2 \\in (1,+\\infty)$，且 $x_1 < x_2$。" }
  ]
}
```
- `startAt` 默认为 0，先给题干。`prompt` 在相应步骤前展示，`blank:true` 需要 `prompt`。`pause` 或追问使连续回放在该步前停下。`mistake` 在步骤揭示后可展开。完整板书用于回顾。
- 可选附加 `"graph"` 字段替代演算区；曲线上设 `"showAtStep": 2` 即可在揭示第 2 步时同步画出对应曲线。

### 2.5 `quiz`（提问、检测与讲评）
```json
{
  "id": "s5",
  "type": "quiz",
  "section": "环节三 · 概念辨析",
  "title": "概念辨析快问快答",
  "mode": "quick",
  "perPage": 2,
  "questions": [
    { "id": "q1", "kind": "judge", "stem": "判断题干", "answer": false, "feedback": ["检查定义域", "再说明依据"], "explain": "解析" },
    { "id": "q2", "kind": "single", "stem": "单选题干", "options": ["A内容", "B内容", "C内容", "D内容"], "answer": 1, "explain": "解析" },
    { "id": "q3", "kind": "multi", "stem": "多选题干", "options": ["A", "B", "C", "D"], "answer": [0, 2], "explain": "解析" }
  ]
}
```

`prompt` 用于课堂提问，教师控制公布答案。`quick` 为快速检测，单选与判断即时反馈，多选手动提交。`review` 一次讲评一题，先提示再揭示。未指定模式时习题讲评版式采用 `review`，其余默认 `quick`。`perPage` 可选 1、2、4，四题仅适合短题，复杂题自动分组。`answer` 采用从 0 开始的选项索引。`feedback` 与选项一一对应，判断题按正确、错误排列。`hint` 提供通用提示。可在某一题添加 `graph`，解析时展示。

### 2.6 `table`（逐行揭示对比表）
```json
{
  "id": "s4",
  "type": "table",
  "section": "性质归纳",
  "title": "分类对比",
  "headers": ["情形", "特征", "示例"],
  "rows": [["$a>0$", "开口向上", "$y=x^2$"]]
}
```

### 2.7 `summary`（思维导图 + 分层作业）
```json
{
  "id": "s9",
  "type": "summary",
  "section": "环节六 · 课堂小结",
  "title": "知识结构与分层作业",
  "center": "函数的单调性",
  "progressive": true,
  "exit": { "q": "只验证三组点够吗？", "a": "不够，定义要求区间内任意有序点对都满足条件。", "seconds": 60 },
  "branches": [{ "title": "核心概念", "items": ["增函数", "减函数"] }],
  "homework": [{ "level": "基础必做", "content": "..." }]
}
```

`progressive:true` 逐项展示知识分支。`exit` 在作业前展示，计时与公布参考答案分别由教师控制。

### 2.8 `lab`（立体几何与随机试验）

```json
{
  "id": "s10",
  "type": "lab",
  "title": "正方体截面有几条边？",
  "task": "在单位正方体中移动平面 $x+y+z=k$，观察交点。",
  "lab": { "kind": "section", "level": 1.5 }
}
```

截面实验要求 `0 < level < 3`。概率实验用 `{"kind":"probability","p":0.5}`，其中 `p` 属于闭区间 [0,1]。从 `mathlesson://activities` 可读取完整的反例手绘、抛物线、圆与弦、正方体截面、重复试验五种活动。插入前分配唯一 ID、设置是否机动，并用 `upsert_process` 绑定环节。

## 3. `lesson_update` 语义操作速查

| `op` | 参数示例 | 说明 |
|---|---|---|
| `set_meta` | `{ "op": "set_meta", "field": "duration", "value": 40 }` | 修改基本信息 |
| `set_planning` | `{ "op": "set_planning", "value": { "decisions": ["学生先试画反例"] } }` | 合并备课字段，传入数组时以新数组替换原数组 |
| `set_design` | `{ "op": "set_design", "field": "objectives", "value": [...] }` | 修改教案板块 |
| `upsert_process` | `{ "op": "upsert_process", "id": "p4", "data": { "minutes": 12 } }` | 修改或新增教学环节 |
| `reorder_process` | `{ "op": "reorder_process", "ids": ["p1","p3","p2"] }` | 按全部环节 ID 排序 |
| `delete_process` | `{ "op": "delete_process", "id": "p5" }` | 删除教学环节 |
| `update_slide` | `{ "op": "update_slide", "id": "s6", "patch": { "problem": "..." } }` | 局部更新某页字段 |
| `upsert_slide` | `{ "op": "upsert_slide", "afterId": "s4", "data": { ... } }` | 替换或插入课件页 |
| `delete_slide` | `{ "op": "delete_slide", "id": "s7" }` | 删除课件页（自动同步环节引用） |
| `reorder_slides` | `{ "op": "reorder_slides", "ids": ["s1","s2",...] }` | 调整课件页顺序 |
| `upsert_quiz_item` | `{ "op": "upsert_quiz_item", "slideId": "s5", "id": "q2", "data": {...} }` | 改题或加题 |
| `delete_quiz_item` | `{ "op": "delete_quiz_item", "slideId": "s5", "id": "q2" }` | 删题 |

## 4. 校验、草稿与导出

`lesson_validate` 通过后返回 `storyboard`。逐页复核任务、所属环节和时间、揭示时机、教师活动与学生操作。静态检查只采样部分参数，不替代教师审题。用 Studio 的「放映检查」查看真实排版、答案和板书展开后的显示情况。

修改已有版本传 `baseVersion`。若有工作台草稿，先用 `lesson_get` 传 `preferDraft:true`，保留手改内容。只有完成合并并重新校验，才用 `lesson_save` 同时传 `baseVersion` 与 `draftUpdatedAt`。遇到冲突需重新读取。`lesson_export` 的 `audience:"student"` 仅用于 HTML，剔除备课原文、教案、教师提示及批注，仍含交互所需答案。Word 与打印版均为教师材料。
