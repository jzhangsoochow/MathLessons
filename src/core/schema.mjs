/**
 * Canonical Lesson JSON schema, stable ID normalization, skeleton factory,
 * and semantic patch engine (ID-based so LLMs never suffer index-shift bugs).
 */

import { normalizePlanning, distributeMinutes } from './teaching.mjs';

export const DEFAULT_TEXTBOOK = '人教A版（2024）';
export const PROFILES = ['daily', 'showcase', 'practice'];
export const DEFAULT_DURATION = 45;
export const SLIDE_TYPES = Object.freeze([
  'title',
  'concept',
  'graph',
  'steps',
  'quiz',
  'table',
  'summary',
  'lab',
]);

export const CORE_LITERACIES = Object.freeze([
  '数学抽象',
  '逻辑推理',
  '数学建模',
  '直观想象',
  '数学运算',
  '数据分析',
]);

export const DESIGN_LABELS = Object.freeze({
  textbook: '教材分析',
  students: '学情分析',
  objectives: '教学目标',
  literacy: '核心素养',
  keyPoints: '教学重点',
  difficulties: '教学难点',
  methods: '教法与学法',
  resources: '教学资源',
  process: '教学过程',
  board: '板书设计',
  homework: '作业布置',
  reflection: '教学反思',
});

export function clone(obj) {
  return obj === undefined ? undefined : JSON.parse(JSON.stringify(obj));
}

export function slugifyTopic(topic, textbook = DEFAULT_TEXTBOOK, grade = '', variant = '') {
  const parts = [textbook, grade, topic, variant]
    .map((s) => String(s || '').trim())
    .filter(Boolean)
    .join('-');
  const cleaned = parts
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
  return cleaned || `lesson-${Date.now().toString(36)}`;
}

function nextId(prefix, usedSet) {
  let n = 1;
  while (usedSet.has(`${prefix}${n}`)) n++;
  const id = `${prefix}${n}`;
  usedSet.add(id);
  return id;
}

export function normalizeLesson(raw) {
  const src = clone(raw && typeof raw === 'object' ? raw : {});
  const designSrc = src.design && typeof src.design === 'object' ? src.design : {};

  // Normalize slides first so process slideIds can also be resolved cleanly
  const usedSlideIds = new Set();
  const slides = (Array.isArray(src.slides) ? src.slides : []).map((sl) => {
    const item = sl && typeof sl === 'object' ? sl : {};
    let id = typeof item.id === 'string' && item.id.trim() ? item.id.trim() : '';
    if (!id || usedSlideIds.has(id)) id = nextId('s', usedSlideIds);
    else usedSlideIds.add(id);

    const out = { ...item, id };
    if (out.type === 'quiz' && Array.isArray(out.questions)) {
      const usedQ = new Set();
      out.questions = out.questions.map((q) => {
        const qObj = q && typeof q === 'object' ? q : {};
        let qid = typeof qObj.id === 'string' && qObj.id.trim() ? qObj.id.trim() : '';
        if (!qid || usedQ.has(qid)) qid = nextId('q', usedQ);
        else usedQ.add(qid);
        return { ...qObj, id: qid };
      });
    }
    return out;
  });

  const usedProcIds = new Set();
  const process = (Array.isArray(designSrc.process) ? designSrc.process : []).map((st) => {
    const item = st && typeof st === 'object' ? st : {};
    let id = typeof item.id === 'string' && item.id.trim() ? item.id.trim() : '';
    if (!id || usedProcIds.has(id)) id = nextId('p', usedProcIds);
    else usedProcIds.add(id);

    // Support both 1-based page numbers `slides: [2, 3]` and stable `slideIds: ['s2']`
    let slideNums = Array.isArray(item.slides)
      ? item.slides.map((x) => Number(x)).filter((n) => Number.isInteger(n) && n >= 1)
      : [];
    let slideIds = Array.isArray(item.slideIds)
      ? item.slideIds.map((x) => String(x)).filter(Boolean)
      : [];

    if (!slideIds.length && slideNums.length) {
      slideIds = slideNums
        .map((n) => slides[n - 1]?.id)
        .filter(Boolean);
    } else if (slideIds.length) {
      slideNums = slideIds
        .map((sid) => slides.findIndex((s) => s.id === sid) + 1)
        .filter((n) => n >= 1);
    }

    return {
      id,
      ...(item.sourceId ? { sourceId: String(item.sourceId) } : {}),
      stage: String(item.stage || '').trim(),
      minutes: Number.isFinite(Number(item.minutes)) ? Number(item.minutes) : 0,
      teacher: String(item.teacher || ''),
      student: String(item.student || ''),
      intent: String(item.intent || ''),
      slides: slideNums,
      slideIds,
    };
  });

  const asStrArr = (v) =>
    Array.isArray(v)
      ? v.map((x) => (typeof x === 'string' ? x : JSON.stringify(x)))
      : typeof v === 'string' && v.trim()
        ? [v.trim()]
        : [];

  return {
    schemaVersion: 1,
    topic: String(src.topic || '').trim() || '未命名课题',
    textbook: String(src.textbook || '').trim() || DEFAULT_TEXTBOOK,
    grade: String(src.grade || '').trim() || '必修第一册',
    chapter: String(src.chapter || '').trim(),
    type: String(src.type || '').trim() || '新授课',
    duration: Number.isFinite(Number(src.duration)) && Number(src.duration) > 0
      ? Number(src.duration)
      : DEFAULT_DURATION,
    variant: String(src.variant || '').trim(),
    notes: String(src.notes || '').trim(),
    profile: PROFILES.includes(src.profile) ? src.profile : 'daily',
    ...(src.planning && typeof src.planning === 'object' ? { planning: normalizePlanning(src.planning) } : {}),
    design: {
      textbook: String(designSrc.textbook || ''),
      students: String(designSrc.students || ''),
      objectives: asStrArr(designSrc.objectives),
      literacy: asStrArr(designSrc.literacy),
      keyPoints: asStrArr(designSrc.keyPoints),
      difficulties: asStrArr(designSrc.difficulties),
      methods: String(designSrc.methods || ''),
      resources: String(designSrc.resources || ''),
      process,
      board: asStrArr(designSrc.board),
      homework: asStrArr(designSrc.homework),
      reflection: String(designSrc.reflection || ''),
    },
    slides,
  };
}

export function createLessonSkeleton({
  topic,
  textbook = DEFAULT_TEXTBOOK,
  grade = '必修第一册',
  chapter = '',
  type = '新授课',
  duration = DEFAULT_DURATION,
  notes = '',
  variant = '',
  profile = 'daily',
} = {}) {
  const mins = Number(duration) || DEFAULT_DURATION;
  const [p1, p2, p3, p4, p5, p6] = distributeMinutes([11, 25, 18, 22, 15, 9], mins);

  return normalizeLesson({
    topic: topic || '新课题',
    textbook,
    grade,
    chapter,
    type,
    duration: mins,
    notes,
    variant,
    profile,
    design: {
      textbook: `（待补充）分析《${topic}》在${textbook}${grade}中的地位与前后知识联系。`,
      students: '（待补充）分析学生已有认知基础、思维障碍与易错点。',
      objectives: [
        `（待补充）能通过具体实例抽象概括《${topic}》的核心概念与符号表达（数学抽象）。`,
        `（待补充）会运用相关性质与方法解决典型问题（逻辑推理、数学运算）。`,
        `（待补充）借助函数/几何图象理解本质，体会数形结合思想（直观想象）。`,
      ],
      literacy: ['数学抽象', '直观想象', '逻辑推理'],
      keyPoints: [`（待补充）《${topic}》的核心概念与基本方法。`],
      difficulties: [`（待补充）核心难点及突破策略。`],
      methods: '问题驱动、数形结合、合作探究、讲练结合',
      resources: '互动数学课件、课堂学习任务单',
      process: [
        { id: 'p1', stage: '情境引入', minutes: p1, teacher: '创设情境，提出核心问题。', student: '观察现象，尝试用已有知识描述。', intent: '激发兴趣，建立直观感知。', slides: [2], slideIds: ['s2'] },
        { id: 'p2', stage: '探究新知', minutes: p2, teacher: '引导学生操作互动图像/参数滑块发现规律。', student: '动手观察数据与图像变化，归纳猜想。', intent: '经历从直观到抽象的探究过程。', slides: [3], slideIds: ['s3'] },
        { id: 'p3', stage: '概念形成', minutes: p3, teacher: '规范给出定义/定理，辨析关键词。', student: '结合反例理解条件与结论。', intent: '精准落实数学抽象与符号化表达。', slides: [4, 5], slideIds: ['s4', 's5'] },
        { id: 'p4', stage: '例题讲解', minutes: p4, teacher: '分步演示典型例题，规范板演过程。', student: '独立尝试并对照步骤反思。', intent: '提炼通性通法，突破难点。', slides: [6], slideIds: ['s6'] },
        { id: 'p5', stage: '巩固练习', minutes: p5, teacher: '组织变式训练与即时讲评。', student: '完成练习并订正易错点。', intent: '及时诊断学习效果。', slides: [7], slideIds: ['s7'] },
        { id: 'p6', stage: '课堂小结', minutes: p6, teacher: '引导学生梳理知识结构，布置分层作业。', student: '总结收获与思想方法。', intent: '形成结构化认知。', slides: [8], slideIds: ['s8'] },
      ],
      board: ['【概念与公式区】核心定义与关键符号', '【方法归纳区】一般解题步骤', '【例题板演区】例 1 规范解答'],
      homework: ['【基础必做】教材课后练习与习题基础题。', '【能力提升】含参/变式拓展题 2 道。', '【探究思考】结合生活或数学史撰写 150 字小反思。'],
      reflection: '预设学生易在概念限定条件或分类讨论边界处出错，课上需留足反例辨析时间。',
    },
    slides: [
      {
        id: 's1',
        type: 'title',
        section: `${textbook} · ${grade}`,
        title: topic || '新课题',
        subtitle: `${type} · ${mins} 分钟`,
        objectives: [
          `理解《${topic}》的核心概念与背景`,
          '掌握基本判断/求解步骤与图像特征',
          '体会数形结合与分类讨论思想',
        ],
        literacy: ['数学抽象', '直观想象', '逻辑推理'],
      },
      {
        id: 's2',
        type: 'concept',
        section: '环节一 · 情境引入',
        title: '从生活与直观出发',
        lead: `思考：本节核心对象《${topic}》在实际问题或已有数学知识中如何体现？`,
        points: ['观察变化特征，尝试用自然语言描述', '思考如何转化为精确的数学符号'],
        definition: { label: '核心问题', text: `如何从直观特征提炼出《${topic}》的严格数学刻画？` },
        think: { q: '能否举出一个正例和一个反例？', a: '请结合课堂探究给出具体函数或几何对象。' },
      },
      {
        id: 's3',
        type: 'graph',
        section: '环节二 · 探究新知',
        title: '动态图象探究',
        task: '拖动参数滑块观察曲线变化，归纳规律。',
        graph: {
          view: { xmin: -5, xmax: 5, ymin: -4, ymax: 6 },
          params: [{ name: 'a', tex: 'a', min: -2, max: 3, step: 0.25, value: 1 }],
          curves: [{ kind: 'fx', expr: 'a*x^2', label: 'f(x)=ax²' }],
          display: 'f(x) = {a}x^2',
          readouts: [{ label: '$f(1)$', expr: 'a' }, { label: '$f(2)$', expr: '4*a' }],
        },
        observe: [{ q: '参数 $a$ 变化时图象有何变化？', a: '$a$ 决定开口方向与宽窄。' }],
      },
      {
        id: 's4',
        type: 'concept',
        section: '环节三 · 概念形成',
        title: '严格定义与要点辨析',
        points: ['明确适用范围与前提条件', '关注定义中的**任意**、**存在**等量词'],
        definition: { label: '核心定义', text: '（待替换为本课严格数学定义）' },
        formula: 'y = f(x), \\quad x \\in D',
        think: { q: '去掉定义中的某个限定条件后结论还成立吗？', a: '不成立，需结合反例辨析。' },
      },
      {
        id: 's5',
        type: 'quiz',
        section: '环节三 · 概念辨析',
        title: '快速判断与辨析',
        questions: [
          {
            id: 'q1',
            kind: 'judge',
            stem: '（待替换）请根据本课核心定义判断下列命题是否正确。',
            answer: true,
            explain: '（待替换）结合定义逐条核对条件即可得出结论。',
          },
        ],
      },
      {
        id: 's6',
        type: 'steps',
        section: '环节四 · 例题讲解',
        title: '典型例题分步示范',
        problem: '（待替换）请填入本课核心例题题干，支持 $LaTeX$ 公式。',
        scratchpad: true,
        steps: [
          { tag: '第一步', title: '审题设元', body: '明确已知条件与求解目标。' },
          { tag: '第二步', title: '代数变形 / 推演', body: '运用核心公式进行等价转化。' },
          { tag: '第三步', title: '得出结论', body: '检验边界条件并规范作答。' },
        ],
      },
      {
        id: 's7',
        type: 'quiz',
        section: '环节五 · 巩固练习',
        title: '课堂达标检测',
        questions: [
          {
            id: 'q1',
            kind: 'single',
            stem: '（待替换）请选择符合题意的选项。',
            options: ['选项 A', '选项 B', '选项 C', '选项 D'],
            answer: 0,
            explain: '（待替换）给出关键解题思路。',
          },
        ],
      },
      {
        id: 's8',
        type: 'summary',
        section: '环节六 · 课堂小结',
        title: '知识梳理与分层作业',
        center: topic || '本课核心',
        branches: [
          { title: '核心概念', items: ['定义要点', '符号表达'] },
          { title: '通性通法', items: ['解题步骤', '易错警示'] },
          { title: '数学思想', items: ['数形结合', '分类讨论'] },
        ],
        homework: [
          { level: '基础必做', content: '教材课后练习题' },
          { level: '能力提升', content: '变式与含参拓展题' },
          { level: '探究思考', content: '结合生活实例提出一个开放问题' },
        ],
      },
    ],
  });
}

/**
 * Apply ID-based semantic operations cleanly and produce human-readable change records.
 *
 * Supported op types:
 *  - { op: 'set_meta', field, value }
 *  - { op: 'set_design', field, value }
 *  - { op: 'upsert_process', id?, data, afterId? }
 *  - { op: 'delete_process', id }
 *  - { op: 'reorder_process', ids: [...] }
 *  - { op: 'upsert_slide', id?, data, afterId?, index? }
 *  - { op: 'update_slide', id, patch: { ... } }
 *  - { op: 'delete_slide', id }
 *  - { op: 'reorder_slides', ids: [...] }
 *  - { op: 'upsert_quiz_item', slideId, id?, data }
 *  - { op: 'delete_quiz_item', slideId, id }
 */
export function applySemanticOps(lessonInput, ops, { actor = 'Codex', reason = '' } = {}) {
  if (!Array.isArray(ops) || !ops.length) {
    throw new Error('ops 必须是非空数组');
  }
  const lesson = normalizeLesson(lessonInput);
  const changes = [];
  const ts = new Date().toISOString();

  const record = (path, label, opName, before, after) => {
    changes.push({ ts, path, label, op: opName, before, after, actor, reason });
  };

  const syncProcessSlides = () => {
    const idToNum = new Map(lesson.slides.map((s, idx) => [s.id, idx + 1]));
    for (const st of lesson.design.process) {
      if (st.slideIds && st.slideIds.length) {
        st.slideIds = st.slideIds.filter((sid) => idToNum.has(sid));
        st.slides = st.slideIds.map((sid) => idToNum.get(sid));
      } else if (st.slides && st.slides.length) {
        st.slides = st.slides.filter((n) => n >= 1 && n <= lesson.slides.length);
        st.slideIds = st.slides.map((n) => lesson.slides[n - 1].id);
      }
    }
  };

  for (const item of ops) {
    if (!item || typeof item !== 'object' || !item.op) {
      throw new Error('每条操作必须包含 op 字段');
    }
    switch (item.op) {
      case 'set_meta': {
        const allowed = ['topic', 'textbook', 'grade', 'chapter', 'type', 'duration', 'variant', 'notes', 'profile'];
        if (item.field === 'profile' && !PROFILES.includes(item.value)) throw new Error('未知放映版式');
        if (!allowed.includes(item.field)) {
          throw new Error(`不支持修改基本字段 "${item.field}"`);
        }
        const before = lesson[item.field];
        lesson[item.field] = item.field === 'duration' ? Number(item.value) : String(item.value ?? '');
        record(`meta.${item.field}`, `基本信息 › ${item.field}`, 'replace', before, lesson[item.field]);
        break;
      }

      case 'set_planning': {
        const before = lesson.planning;
        lesson.planning = normalizePlanning({ ...before, ...item.value });
        record('meta.planning', '教师主线与备课决定', 'replace', before, lesson.planning);
        break;
      }

      case 'set_design': {
        const allowed = ['textbook', 'students', 'objectives', 'literacy', 'keyPoints', 'difficulties', 'methods', 'resources', 'board', 'homework', 'reflection'];
        if (!allowed.includes(item.field)) {
          throw new Error(`不支持通过 set_design 修改 "${item.field}"（教学过程请用 upsert_process）`);
        }
        const before = clone(lesson.design[item.field]);
        lesson.design[item.field] = clone(item.value);
        record(
          `design.${item.field}`,
          `教案 › ${DESIGN_LABELS[item.field] || item.field}`,
          'replace',
          before,
          lesson.design[item.field]
        );
        break;
      }

      case 'upsert_process': {
        const data = item.data && typeof item.data === 'object' ? clone(item.data) : {};
        const targetId = item.id || data.id;
        const idx = targetId ? lesson.design.process.findIndex((p) => p.id === targetId) : -1;
        if (idx >= 0) {
          const before = clone(lesson.design.process[idx]);
          lesson.design.process[idx] = { ...before, ...data, id: before.id };
          if ('slides' in data && !('slideIds' in data)) lesson.design.process[idx].slideIds = [];
          if ('slideIds' in data && !('slides' in data)) lesson.design.process[idx].slides = [];
          record(
            `design.process.${before.id}`,
            `教学过程 › ${lesson.design.process[idx].stage || before.id}`,
            'replace',
            before,
            clone(lesson.design.process[idx])
          );
        } else {
          const used = new Set(lesson.design.process.map((p) => p.id));
          const newId = targetId && !used.has(targetId) ? targetId : nextId('p', used);
          const created = {
            id: newId,
            ...(data.sourceId ? { sourceId: data.sourceId } : {}),
            stage: data.stage || '新环节',
            minutes: Number(data.minutes) || 5,
            teacher: data.teacher || '',
            student: data.student || '',
            intent: data.intent || '',
            slides: Array.isArray(data.slides) ? data.slides : [],
            slideIds: Array.isArray(data.slideIds) ? data.slideIds : [],
          };
          const afterIdx = item.afterId
            ? lesson.design.process.findIndex((p) => p.id === item.afterId)
            : -1;
          if (afterIdx >= 0) lesson.design.process.splice(afterIdx + 1, 0, created);
          else lesson.design.process.push(created);
          record(`design.process.${newId}`, `教学过程 › 新增「${created.stage}」`, 'add', null, clone(created));
        }
        syncProcessSlides();
        break;
      }

      case 'delete_process': {
        const idx = lesson.design.process.findIndex((p) => p.id === item.id);
        if (idx < 0) throw new Error(`未找到教学环节 "${item.id}"`);
        const [removed] = lesson.design.process.splice(idx, 1);
        record(`design.process.${removed.id}`, `教学过程 › 删除「${removed.stage}」`, 'remove', removed, null);
        break;
      }

      case 'reorder_process': {
        const ids = Array.isArray(item.ids) ? item.ids : [];
        const byId = new Map(lesson.design.process.map((p) => [p.id, p]));
        if (ids.length !== lesson.design.process.length || new Set(ids).size !== ids.length || ids.some((id) => !byId.has(id))) {
          throw new Error('reorder_process 的 ids 必须与现有环节一一对应');
        }
        const before = lesson.design.process.map((p) => p.id);
        lesson.design.process = ids.map((id) => byId.get(id));
        record('design.process.order', '教学过程 › 调整环节顺序', 'reorder', before, ids);
        break;
      }

      case 'upsert_slide': {
        const data = item.data && typeof item.data === 'object' ? clone(item.data) : {};
        const targetId = item.id || data.id;
        const idx = targetId ? lesson.slides.findIndex((s) => s.id === targetId) : -1;
        if (idx >= 0) {
          const before = clone(lesson.slides[idx]);
          lesson.slides[idx] = { ...data, id: before.id };
          record(
            `slides.${before.id}`,
            `课件第 ${idx + 1} 页（${lesson.slides[idx].title || before.id}）`,
            'replace',
            before,
            clone(lesson.slides[idx])
          );
        } else {
          const used = new Set(lesson.slides.map((s) => s.id));
          const newId = targetId && !used.has(targetId) ? targetId : nextId('s', used);
          const created = { ...data, id: newId };
          let insertAt = lesson.slides.length;
          if (item.afterId) {
            const afterIdx = lesson.slides.findIndex((s) => s.id === item.afterId);
            if (afterIdx >= 0) insertAt = afterIdx + 1;
          } else if (Number.isInteger(item.index)) {
            insertAt = Math.max(0, Math.min(lesson.slides.length, item.index));
          }
          lesson.slides.splice(insertAt, 0, created);
          record(
            `slides.${newId}`,
            `课件第 ${insertAt + 1} 页 › 新增「${created.title || newId}」`,
            'add',
            null,
            clone(created)
          );
        }
        syncProcessSlides();
        break;
      }

      case 'update_slide': {
        const idx = lesson.slides.findIndex((s) => s.id === item.id);
        if (idx < 0) throw new Error(`未找到课件页 "${item.id}"`);
        const before = clone(lesson.slides[idx]);
        const patch = item.patch && typeof item.patch === 'object' ? clone(item.patch) : {};
        delete patch.id;
        lesson.slides[idx] = { ...before, ...patch, id: before.id };
        record(
          `slides.${before.id}`,
          `课件第 ${idx + 1} 页（${lesson.slides[idx].title || before.id}）`,
          'replace',
          before,
          clone(lesson.slides[idx])
        );
        break;
      }

      case 'delete_slide': {
        const idx = lesson.slides.findIndex((s) => s.id === item.id);
        if (idx < 0) throw new Error(`未找到课件页 "${item.id}"`);
        const [removed] = lesson.slides.splice(idx, 1);
        record(
          `slides.${removed.id}`,
          `课件第 ${idx + 1} 页 › 删除「${removed.title || removed.id}」`,
          'remove',
          removed,
          null
        );
        syncProcessSlides();
        break;
      }

      case 'reorder_slides': {
        const ids = Array.isArray(item.ids) ? item.ids : [];
        const byId = new Map(lesson.slides.map((s) => [s.id, s]));
        if (ids.length !== lesson.slides.length || new Set(ids).size !== ids.length || ids.some((id) => !byId.has(id))) {
          throw new Error('reorder_slides 的 ids 必须与现有课件页一一对应');
        }
        const before = lesson.slides.map((s) => s.id);
        lesson.slides = ids.map((id) => byId.get(id));
        record('slides.order', '课件 › 调整页面顺序', 'reorder', before, ids);
        syncProcessSlides();
        break;
      }

      case 'upsert_quiz_item': {
        const sIdx = lesson.slides.findIndex((s) => s.id === item.slideId);
        if (sIdx < 0) throw new Error(`未找到练习页 "${item.slideId}"`);
        const slide = lesson.slides[sIdx];
        if (slide.type !== 'quiz') throw new Error(`课件页 "${item.slideId}" 不是练习页 (quiz)`);
        if (!Array.isArray(slide.questions)) slide.questions = [];
        const data = clone(item.data || {});
        const qid = item.id || data.id;
        const qIdx = qid ? slide.questions.findIndex((q) => q.id === qid) : -1;
        if (qIdx >= 0) {
          const before = clone(slide.questions[qIdx]);
          slide.questions[qIdx] = { ...before, ...data, id: before.id };
          record(
            `slides.${slide.id}.questions.${before.id}`,
            `课件第 ${sIdx + 1} 页 › 题目 ${qIdx + 1}`,
            'replace',
            before,
            clone(slide.questions[qIdx])
          );
        } else {
          const used = new Set(slide.questions.map((q) => q.id));
          const newQid = qid && !used.has(qid) ? qid : nextId('q', used);
          const created = { ...data, id: newQid };
          slide.questions.push(created);
          record(
            `slides.${slide.id}.questions.${newQid}`,
            `课件第 ${sIdx + 1} 页 › 新增题目 ${slide.questions.length}`,
            'add',
            null,
            clone(created)
          );
        }
        break;
      }

      case 'delete_quiz_item': {
        const sIdx = lesson.slides.findIndex((s) => s.id === item.slideId);
        if (sIdx < 0) throw new Error(`未找到练习页 "${item.slideId}"`);
        const slide = lesson.slides[sIdx];
        if (!Array.isArray(slide.questions)) throw new Error('该页无题目');
        const qIdx = slide.questions.findIndex((q) => q.id === item.id);
        if (qIdx < 0) throw new Error(`未找到题目 "${item.id}"`);
        const [removed] = slide.questions.splice(qIdx, 1);
        record(
          `slides.${slide.id}.questions.${removed.id}`,
          `课件第 ${sIdx + 1} 页 › 删除题目 ${qIdx + 1}`,
          'remove',
          removed,
          null
        );
        break;
      }

      default:
        throw new Error(`不支持的操作类型 "${item.op}"`);
    }
  }

  return { lesson: normalizeLesson(lesson), changes };
}
