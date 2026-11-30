# Lesson JSON Schema 与语义修改参考

## 1. 顶层结构

```json
{
  "topic": "函数的单调性",
  "textbook": "人教A版（2024）",
  "grade": "必修第一册",
  "chapter": "3.2.1",
  "type": "新授课",
  "duration": 45,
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

## 2. 七类课件页面模板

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
  "title": "参数联动探究",
  "task": "拖动滑块观察曲线与读数变化",
  "graph": {
    "view": { "xmin": -5, "xmax": 5, "ymin": -4, "ymax": 6 },
    "piScale": false,
    "equalAspect": false,
    "drawMode": false,
    "xLabel": "x",
    "yLabel": "y",
    "params": [
      { "name": "a", "tex": "a", "min": -2, "max": 3, "step": 0.1, "value": 1, "animate": true }
    ],
    "curves": [
      { "kind": "fx", "expr": "a*x^2", "label": "f(x)=ax²", "domain": ["-4", "4"] },
      { "kind": "param", "x": "2*cos(t)", "y": "sin(t)", "tmin": "0", "tmax": "2*pi" },
      { "kind": "seq", "expr": "2*n - 1", "nmin": 1, "nmax": 8, "label": "a_n" },
      { "kind": "point", "x": "1", "y": "a", "label": "P" },
      { "kind": "segment", "x1": "0", "y1": "0", "x2": "1", "y2": "a", "dashed": true },
      { "kind": "vline", "x": "0", "dashed": true }
    ],
    "display": "f(x) = {a}x^2",
    "readouts": [
      { "label": "$f(1)$", "expr": "a", "digits": 2 }
    ]
  },
  "observe": [{ "q": "观察问题", "a": "归纳结论" }]
}
```
- 手绘练习模式：设置 `"drawMode": true`，把标准答案曲线标记 `"answer": true`，学生手绘后点击"👁 显示答案"即可动画叠加对比。

### 2.4 `steps`（逐步推导与例题）
```json
{
  "id": "s6",
  "type": "steps",
  "section": "环节四 · 例题讲解",
  "title": "定义法证明单调性",
  "problem": "证明函数 $f(x)=x+\\frac{1}{x}$ 在 $(1,+\\infty)$ 上单调递增。",
  "scratchpad": true,
  "steps": [
    { "tag": "1. 取值", "title": "任取两点", "body": "任取 $x_1, x_2 \\in (1,+\\infty)$，且 $x_1 < x_2$。" }
  ]
}
```
- 可选附加 `"graph"` 字段替代演算区；曲线上设 `"showAtStep": 2` 即可在揭示第 2 步时同步画出对应曲线。

### 2.5 `quiz`（即时反馈练习，每页 1–4 题）
```json
{
  "id": "s5",
  "type": "quiz",
  "section": "环节三 · 概念辨析",
  "title": "概念辨析快问快答",
  "questions": [
    { "id": "q1", "kind": "judge", "stem": "判断题干", "answer": false, "explain": "解析" },
    { "id": "q2", "kind": "single", "stem": "单选题干", "options": ["A内容", "B内容", "C内容", "D内容"], "answer": 1, "explain": "解析" },
    { "id": "q3", "kind": "multi", "stem": "多选题干", "options": ["A", "B", "C", "D"], "answer": [0, 2], "explain": "解析" }
  ]
}
```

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
  "branches": [{ "title": "核心概念", "items": ["增函数", "减函数"] }],
  "homework": [{ "level": "基础必做", "content": "..." }]
}
```

## 3. `lesson_update` 语义操作速查

| `op` | 参数示例 | 说明 |
|---|---|---|
| `set_meta` | `{ "op": "set_meta", "field": "duration", "value": 40 }` | 修改基本信息 |
| `set_design` | `{ "op": "set_design", "field": "objectives", "value": [...] }` | 修改教案板块 |
| `upsert_process` | `{ "op": "upsert_process", "id": "p4", "data": { "minutes": 12 } }` | 修改或新增教学环节 |
| `delete_process` | `{ "op": "delete_process", "id": "p5" }` | 删除教学环节 |
| `update_slide` | `{ "op": "update_slide", "id": "s6", "patch": { "problem": "..." } }` | 局部更新某页字段 |
| `upsert_slide` | `{ "op": "upsert_slide", "afterId": "s4", "data": { ... } }` | 替换或插入课件页 |
| `delete_slide` | `{ "op": "delete_slide", "id": "s7" }` | 删除课件页（自动同步环节引用） |
| `reorder_slides` | `{ "op": "reorder_slides", "ids": ["s1","s2",...] }` | 调整课件页顺序 |
| `upsert_quiz_item` | `{ "op": "upsert_quiz_item", "slideId": "s5", "id": "q2", "data": {...} }` | 改题或加题 |
| `delete_quiz_item` | `{ "op": "delete_quiz_item", "slideId": "s5", "id": "q2" }` | 删题 |
