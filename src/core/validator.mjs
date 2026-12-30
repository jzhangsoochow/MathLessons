/**
 * Lesson quality validator (runs in Node.js MCP server & tests).
 * Checks:
 *  1. Structure & required fields
 *  2. Teaching process duration sum & slide bindings
 *  3. Math expressions compilation & sampling within graph view
 *  4. LaTeX delimiter & brace balance
 *  5. Animation duration compliance (300–800 ms)
 *  6. Task visibility, approximate length, interaction settings and teaching intent
 */

import { reviewGraph, reviewInteraction } from './classroom-checks.mjs';
import { reviewTeaching } from './teaching.mjs';
import { tryCompileExpr } from './expr.mjs';
import { normalizeLesson, SLIDE_TYPES, PROFILES } from './schema.mjs';

function checkLatex(text, path, issues) {
  if (typeof text !== 'string' || !text.includes('$')) return;
  // Remove escaped \$ before scanning
  const clean = text.replace(/\\\$/g, '');
  let i = 0;
  while (i < clean.length) {
    if (clean[i] === '$') {
      const isDisplay = clean[i + 1] === '$';
      const delim = isDisplay ? '$$' : '$';
      const start = i + delim.length;
      const end = clean.indexOf(delim, start);
      if (end < 0) {
        issues.errors.push({ path, message: `公式分隔符 "${delim}" 未闭合`, suggestion: '请检查成对的 $ 或 $$' });
        return;
      }
      const tex = clean.slice(start, end);
      let depth = 0;
      for (let k = 0; k < tex.length; k++) {
        if (tex[k] === '\\') { k++; continue; }
        if (tex[k] === '{') depth++;
        else if (tex[k] === '}') {
          depth--;
          if (depth < 0) {
            issues.errors.push({ path, message: `公式花括号不匹配：${tex.slice(0, 40)}`, suggestion: '检查多余的 }' });
            break;
          }
        }
      }
      if (depth > 0) {
        issues.errors.push({ path, message: `公式缺少 ${depth} 个右花括号 "}"：${tex.slice(0, 40)}`, suggestion: '补全花括号' });
      }
      i = end + delim.length;
    } else {
      i++;
    }
  }
}

function collectStrings(obj, prefix, out) {
  if (typeof obj === 'string') {
    out.push([prefix, obj]);
  } else if (Array.isArray(obj)) {
    obj.forEach((v, i) => collectStrings(v, `${prefix}[${i}]`, out));
  } else if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) {
      if (k === 'expr' || k === 'x' || k === 'y' || k === 'x1' || k === 'y1' || k === 'x2' || k === 'y2') continue;
      collectStrings(v, `${prefix}.${k}`, out);
    }
  }
}

function validateGraph(graph, slidePath, issues) {
  if (!graph || typeof graph !== 'object') {
    issues.errors.push({ path: `${slidePath}.graph`, message: '缺少 graph 配置对象' });
    return;
  }
  for (const key of ['params','curves','readouts']) if (graph[key] != null && (!Array.isArray(graph[key]) || graph[key].some(v=>!v || typeof v !== 'object'))) return;
  const view = graph.view || { xmin: -6, xmax: 6, ymin: -4, ymax: 4 };
  if (!(Number.isFinite(view.xmin) && Number.isFinite(view.xmax) && view.xmax > view.xmin)) {
    issues.errors.push({ path: `${slidePath}.graph.view`, message: '坐标系 x 轴范围无效（需 xmax > xmin）' });
  }
  if (!(Number.isFinite(view.ymin) && Number.isFinite(view.ymax) && view.ymax > view.ymin)) {
    issues.errors.push({ path: `${slidePath}.graph.view`, message: '坐标系 y 轴范围无效（需 ymax > ymin）' });
  }

  const baseScope = {};
  const paramNames = new Set();
  if (Array.isArray(graph.params)) {
    graph.params.forEach((p, i) => {
      const pPath = `${slidePath}.graph.params[${i}]`;
      if (!p?.name || !/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(p.name)) {
        issues.errors.push({ path: pPath, message: `参数名 "${p?.name}" 非法，请使用英文字母/数字/下划线` });
        return;
      }
      if (!(Number.isFinite(p.min) && Number.isFinite(p.max) && p.max > p.min)) {
        issues.errors.push({ path: pPath, message: `参数 "${p.name}" 的范围 [min, max] 无效` });
      }
      const val = Number.isFinite(p.value) ? p.value : (Number(p.min) + Number(p.max)) / 2;
      baseScope[p.name] = val;
      paramNames.add(p.name);
    });
  }

  const curves = Array.isArray(graph.curves) ? graph.curves : [];
  if (!curves.length && !graph.drawMode) {
    issues.warnings.push({ path: `${slidePath}.graph.curves`, message: '图像页未定义任何曲线或图形对象' });
  }

  const checkExprField = (exprStr, path, allowedVars) => {
    if (typeof exprStr === 'number') return { ok: true, fn: () => exprStr };
    const res = tryCompileExpr(String(exprStr ?? ''));
    if (!res.ok) {
      issues.errors.push({ path, message: `表达式编译失败 (${exprStr})：${res.error}`, suggestion: '请检查函数名、括号与显式运算符' });
      return res;
    }
    const unknown = res.vars.filter((v) => !allowedVars.has(v));
    if (unknown.length) {
      issues.errors.push({
        path,
        message: `表达式 "${exprStr}" 包含未定义变量：${unknown.join(', ')}`,
        suggestion: `请在 graph.params 中声明该参数，或检查拼写`,
      });
      return { ok: false };
    }
    return res;
  };

  curves.forEach((c, i) => {
    const cPath = `${slidePath}.graph.curves[${i}]`;
    const kind = c?.kind || 'fx';
    if (kind === 'fx') {
      const allowed = new Set([...paramNames, 'x']);
      const compiled = checkExprField(c.expr, `${cPath}.expr`, allowed);
      if (compiled.ok && Number.isFinite(view.xmin) && Number.isFinite(view.xmax)) {
        let lo = view.xmin;
        let hi = view.xmax;
        if (c.domain != null && (!Array.isArray(c.domain) || c.domain.length !== 2)) {
          issues.errors.push({ path: cPath + '.domain', message: '函数图象的 domain 需要两个端点' });
          return;
        }
        if (Array.isArray(c.domain)) {
          const d0 = checkExprField(c.domain[0], `${cPath}.domain[0]`, paramNames);
          const d1 = checkExprField(c.domain[1], `${cPath}.domain[1]`, paramNames);
          if (d0.ok) lo = Math.max(lo, d0.fn(baseScope));
          if (d1.ok) hi = Math.min(hi, d1.fn(baseScope));
        }
        let validCount = 0;
        let inViewCount = 0;
        const steps = 60;
        if (hi > lo) {
          for (let k = 0; k <= steps; k++) {
            const x = lo + ((hi - lo) * k) / steps;
            const y = compiled.fn({ ...baseScope, x });
            if (Number.isFinite(y)) {
              validCount++;
              if (y >= view.ymin && y <= view.ymax) inViewCount++;
            }
          }
        }
        if (validCount === 0) {
          issues.errors.push({ path: cPath, message: `曲线 "${c.expr}" 在当前定义域内无有效采样点`, suggestion: '请检查视窗或定义域设置' });
        } else if (inViewCount === 0 && !c.hidden) {
          issues.warnings.push({ path: cPath, message: `曲线 "${c.expr}" 默认参数下完全落在视窗外`, suggestion: '建议调整 view 的 ymin/ymax' });
        }
      }
    } else if (kind === 'param') {
      const allowed = new Set([...paramNames, 't']);
      const cx = checkExprField(c.x, `${cPath}.x`, allowed);
      const cy = checkExprField(c.y, `${cPath}.y`, allowed);
      const tmin = c.tmin !== undefined ? checkExprField(c.tmin, `${cPath}.tmin`, paramNames) : { ok: true, fn: () => 0 };
      const tmax = c.tmax !== undefined ? checkExprField(c.tmax, `${cPath}.tmax`, paramNames) : { ok: true, fn: () => 2 * Math.PI };
      if (cx.ok && cy.ok && tmin.ok && tmax.ok) {
        const lo = tmin.fn(baseScope);
        const hi = tmax.fn(baseScope);
        if (!Number.isFinite(lo) || !Number.isFinite(hi) || lo === hi) {
          issues.errors.push({ path: cPath, message: '参数曲线的 tmin 与 tmax 应为不同的有限值' });
          return;
        }
        let valid = 0;
        for (let k = 0; k <= 40; k++) {
          const t = lo + ((hi - lo) * k) / 40;
          const x = cx.fn({ ...baseScope, t });
          const y = cy.fn({ ...baseScope, t });
          if (Number.isFinite(x) && Number.isFinite(y)) valid++;
        }
        if (valid === 0) {
          issues.errors.push({ path: cPath, message: '参数曲线在 [tmin, tmax] 内无有效采样点' });
        }
      }
    } else if (kind === 'seq') {
      const allowed = new Set([...paramNames, 'n']);
      const compiled = checkExprField(c.expr, `${cPath}.expr`, allowed);
      const nmin = Number.isInteger(c.nmin) ? c.nmin : 1;
      const nmax = Number.isInteger(c.nmax) ? c.nmax : 10;
      if (compiled.ok && Number.isSafeInteger(nmin) && Number.isSafeInteger(nmax) && nmax-nmin <= 10000) {
        let valid = 0;
        for (let n = nmin; n <= nmax; n++) {
          if (Number.isFinite(compiled.fn({ ...baseScope, n }))) valid++;
        }
        if (valid === 0) issues.errors.push({ path: cPath, message: `数列 "${c.expr}" 无有效项` });
      }
    } else if (kind === 'point') {
      checkExprField(c.x, `${cPath}.x`, paramNames);
      checkExprField(c.y, `${cPath}.y`, paramNames);
    } else if (kind === 'segment') {
      checkExprField(c.x1, `${cPath}.x1`, paramNames);
      checkExprField(c.y1, `${cPath}.y1`, paramNames);
      checkExprField(c.x2, `${cPath}.x2`, paramNames);
      checkExprField(c.y2, `${cPath}.y2`, paramNames);
    } else if (kind === 'vline') {
      checkExprField(c.x, `${cPath}.x`, paramNames);
    } else if (kind === 'hline') {
      checkExprField(c.y, `${cPath}.y`, paramNames);
    } else {
      issues.errors.push({ path: cPath, message: `不支持的图形类型 "${kind}"` });
    }
  });

  if (Array.isArray(graph.readouts)) {
    graph.readouts.forEach((r, i) => {
      if (r?.expr != null) {
        checkExprField(r.expr, `${slidePath}.graph.readouts[${i}].expr`, paramNames);
      }
    });
  }
}

function estimateSlideDensity(slide) {
  const strings = [];
  const { cue, teacherNotes, notes, ...shown } = slide;
  collectStrings(shown, 's', strings);
  const chars = strings.reduce((acc, [, s]) => acc + s.length, 0);

  // A short prompt or deliberate blank is meaningful. Character counts are
  // heuristics only. Actual overflow is checked in the rendered player.
  switch (slide.type) {
    case 'title': {
      const objCount = Array.isArray(slide.objectives) ? slide.objectives.length : 0;
      return {
        chars,
        sparse: !slide.title && !objCount,
        overflow: chars > 520,
      };
    }
    case 'concept': {
      const blocks =
        (Array.isArray(slide.points) && slide.points.length ? 1 : 0) +
        (slide.definition ? 1 : 0) +
        (slide.formula ? 1 : 0) +
        (slide.think ? 1 : 0) +
        (slide.lead ? 1 : 0);
      return {
        chars,
        sparse: !blocks,
        overflow: chars > 620,
      };
    }
    case 'graph': {
      const hasControls =
        (Array.isArray(slide.graph?.params) && slide.graph.params.length > 0) ||
        (Array.isArray(slide.observe) && slide.observe.length > 0) ||
        Boolean(slide.graph?.drawMode);
      return {
        chars,
        sparse: !hasControls && chars < 25,
        overflow: chars > 550,
      };
    }
    case 'steps': {
      const count = Array.isArray(slide.steps) ? slide.steps.length : 0;
      return {
        chars,
        sparse: !count && !slide.problem,
        overflow: count > 7 || chars > 780,
      };
    }
    case 'quiz': {
      const qCount = Array.isArray(slide.questions) ? slide.questions.length : 0;
      return {
        chars,
        sparse: qCount === 0,
        overflow: Array.isArray(slide.questions) && slide.questions.some(({graph, ...question}) => JSON.stringify(question).length > 850),
      };
    }
    case 'table': {
      const rows = Array.isArray(slide.rows) ? slide.rows.length : 0;
      return {
        chars,
        sparse: !rows,
        overflow: rows > 7 || chars > 720,
      };
    }
    case 'summary': {
      const branches = Array.isArray(slide.branches) ? slide.branches.length : 0;
      const hw = Array.isArray(slide.homework) ? slide.homework.length : 0;
      return {
        chars,
        sparse: !branches && !hw && !slide.exit,
        overflow: chars > 680,
      };
    }
    case 'lab':
      return { chars, sparse: !slide.task, overflow: chars > 520 };
    default:
      return { chars, sparse: false, overflow: false };
  }
}

export function validateLesson(rawLesson) {
  const issues = { errors: [], warnings: [] };
  if (!rawLesson || typeof rawLesson !== 'object') {
    return {
      ok: false,
      errors: [{ path: '$', message: '课程数据必须是一个 JSON 对象' }],
      warnings: [],
      metrics: { totalMinutes: 0, slideCount: 0, slideContent: [] },
    };
  }

  const lesson = normalizeLesson(rawLesson);
  reviewTeaching(lesson, issues);
  const groups = [['slides',rawLesson.slides], ['design.process',rawLesson.design?.process], ['planning.flow',rawLesson.planning?.flow]];
  if (Array.isArray(rawLesson.slides)) rawLesson.slides.forEach((s,i)=>{
    if (s?.type === 'quiz') groups.push(['slides['+i+'].questions',s.questions]);
  });
  for (const [key, items] of groups) {
    if (!Array.isArray(items)) continue;
    const ids = items.map(s => String(s?.id || '').trim()).filter(Boolean);
    if (ids.length !== new Set(ids).size) issues.errors.push({ path:key, message:'稳定 ID 重复，可能导致内容关联错误' });
  }
  if (rawLesson.duration != null && !(Number.isFinite(Number(rawLesson.duration)) && Number(rawLesson.duration)>0)) {
    issues.errors.push({path:'duration',message:'课时必须为正数'});
  }
  if (rawLesson.planning?.mode && !['auto','collaborative','teacher'].includes(rawLesson.planning.mode)) {
    issues.errors.push({path:'planning.mode',message:'未知的备课模式'});
  }
  if (rawLesson.profile != null && !PROFILES.includes(rawLesson.profile)) {
    issues.errors.push({path:'profile',message:'未知的课件放映版式'});
  }
  if (lesson.slides.some(s=>/（待填|（待替换|（待补充/.test(JSON.stringify(s)))) {
    issues.warnings.push({path:'slides',message:'尚有课件占位内容，完成制作后再用于正式授课'});
  }

  if (!lesson.topic || lesson.topic === '未命名课题') {
    issues.errors.push({ path: 'topic', message: '缺少课题名称 topic' });
  }
  if (!(lesson.duration >= 20 && lesson.duration <= 120)) {
    issues.warnings.push({ path: 'duration', message: `课时 ${lesson.duration} 分钟不在常规高中范围（40–45 分钟）` });
  }

  // Design checks
  const d = lesson.design;
  if (!d.textbook.trim()) issues.warnings.push({ path: 'design.textbook', message: '教材分析为空' });
  if (!d.students.trim()) issues.warnings.push({ path: 'design.students', message: '学情分析为空' });
  if (!d.objectives.length) issues.errors.push({ path: 'design.objectives', message: '教学目标不能为空（建议 3 条）' });
  if (!d.keyPoints.length) issues.warnings.push({ path: 'design.keyPoints', message: '教学重点为空' });
  if (!d.difficulties.length) issues.warnings.push({ path: 'design.difficulties', message: '教学难点为空' });
  if (!d.process.length) issues.errors.push({ path: 'design.process', message: '教学过程不能为空' });

  const totalMinutes = d.process.reduce((sum, st) => sum + (Number(st.minutes) || 0), 0);
  if (d.process.length && Math.abs(totalMinutes - lesson.duration) > 1e-6) {
    issues.warnings.push({
      path: 'design.process',
      message: `教学过程总时长为 ${totalMinutes} 分钟，与课时 ${lesson.duration} 分钟不一致`,
      suggestion: '请调整各环节时长使其总和等于课时',
    });
  }

  const slideIdSet = new Set(lesson.slides.map((s) => s.id));
  d.process.forEach((st, idx) => {
    const pPath = `design.process[${idx}]`;
    if (!st.stage) issues.errors.push({ path: pPath, message: '教学环节缺少名称 stage' });
    if (!(st.minutes > 0)) issues.warnings.push({ path: pPath, message: `环节「${st.stage}」时长应大于 0` });
    if (!st.slideIds.length && !st.slides.length) {
      issues.warnings.push({ path: pPath, message: `环节「${st.stage}」未绑定任何课件页` });
    }
    for (const sid of st.slideIds) {
      if (!slideIdSet.has(sid)) {
        issues.errors.push({ path: pPath, message: `环节「${st.stage}」引用了不存在的课件 ID "${sid}"` });
      }
    }
    for (const num of st.slides) {
      if (num < 1 || num > lesson.slides.length) {
        issues.errors.push({ path: pPath, message: `环节「${st.stage}」引用了越界的课件页码 ${num}` });
      }
    }
  });

  // Slides checks
  if (!lesson.slides.length) {
    issues.errors.push({ path: 'slides', message: '课件至少需要包含 1 页' });
  }

  const slideContent = [];
  lesson.slides.forEach((slide, idx) => {
    const sPath = `slides[${idx}](${slide.id})`;
    if (!SLIDE_TYPES.includes(slide.type)) {
      issues.errors.push({
        path: `${sPath}.type`,
        message: `不支持的课件页面类型 "${slide.type}"`,
        suggestion: `可选类型：${SLIDE_TYPES.join(', ')}`,
      });
      return;
    }
    if (!slide.title || !String(slide.title).trim()) {
      issues.errors.push({ path: `${sPath}.title`, message: '课件页缺少标题 title' });
    }

    // Animation duration guardrails (300-800ms)
    if (slide.animMs !== undefined) {
      const ms = Number(slide.animMs);
      if (!Number.isFinite(ms) || ms < 300 || ms > 800) {
        issues.errors.push({ path: `${sPath}.animMs`, message: `动画时长 ${slide.animMs}ms 超出规范区间 [300, 800]ms` });
      }
    }

    for (const key of ['points','branches','homework','objectives','observe','literacy']) {
      if (slide[key] != null && (!Array.isArray(slide[key]) || slide[key].some(row=>row==null))) {
        issues.errors.push({path:sPath+'.'+key, message: key+' 应为有效数组'});
      }
    }
    if (Array.isArray(slide.branches) && slide.branches.some(b=>b?.items != null && !Array.isArray(b.items))) {
      issues.errors.push({path:sPath+'.branches',message:'知识分支 items 应为数组'});
    }
    reviewInteraction(slide, sPath, issues);
    if (slide.type === 'graph' || (slide.type === 'steps' && slide.graph)) reviewGraph(slide, sPath, issues);
    if (slide.type === 'graph') {
      validateGraph(slide.graph, sPath, issues);
    } else if (slide.type === 'steps') {
      if (!Array.isArray(slide.steps) || !slide.steps.length) {
        issues.errors.push({ path: `${sPath}.steps`, message: '逐步推导页 (steps) 缺少步骤数组 steps' });
      }
      if (slide.graph) {
        validateGraph(slide.graph, sPath, issues);
      }
    } else if (slide.type === 'quiz') {
      if (!Array.isArray(slide.questions) || !slide.questions.length) {
        issues.errors.push({ path: `${sPath}.questions`, message: '练习页 (quiz) 至少需要 1 道题目' });
      } else {
        slide.questions.forEach((q, qi) => {
          const qPath = `${sPath}.questions[${qi}]`;
          if (q.graph) {
            reviewGraph({ graph:q.graph, task:q.stem }, qPath, issues);
            validateGraph(q.graph,qPath,issues);
          }
          if (!q.stem) issues.errors.push({ path: qPath, message: '题目缺少题干 stem' });
          const kind = q.kind || 'single';
          if (kind === 'judge') {
            if (typeof q.answer !== 'boolean') {
              issues.errors.push({ path: qPath, message: '判断题 answer 必须是 true 或 false' });
            }
          } else if (kind === 'single') {
            if (!Array.isArray(q.options) || q.options.length < 2) {
              issues.errors.push({ path: qPath, message: '单选题至少需要 2 个选项' });
            } else if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer >= q.options.length) {
              issues.errors.push({ path: qPath, message: '单选题 answer 索引越界' });
            }
          } else if (kind === 'multi') {
            if (!Array.isArray(q.options) || q.options.length < 2) {
              issues.errors.push({ path: qPath, message: '多选题至少需要 2 个选项' });
            } else if (!Array.isArray(q.answer) || !q.answer.length || q.answer.some((a) => !Number.isInteger(a) || a < 0 || a >= q.options.length)) {
              issues.errors.push({ path: qPath, message: '多选题 answer 必须是合法的选项索引数组' });
            }
          } else {
            issues.errors.push({ path: qPath, message: `不支持的题型 "${kind}"` });
          }
        });
      }
    } else if (slide.type === 'table') {
      if (!Array.isArray(slide.headers) || !slide.headers.length) {
        issues.errors.push({ path: `${sPath}.headers`, message: '对比表格页缺少表头 headers' });
      }
      if (!Array.isArray(slide.rows) || !slide.rows.length) {
        issues.errors.push({ path: `${sPath}.rows`, message: '对比表格页缺少数据行 rows' });
      } else if (slide.rows.some(r=>!Array.isArray(r) || r.length !== slide.headers?.length)) {
        issues.errors.push({ path: `${sPath}.rows`, message: '对比表各行的列数须与表头一致' });
      }
    } else if (slide.type === 'summary') {
      if (!Array.isArray(slide.branches) || !slide.branches.length) {
        issues.warnings.push({ path: `${sPath}.branches`, message: '小结页建议提供思维导图分支 branches' });
      }
    }

    // Projection content (no estimated percentage of pixels)
    const density = estimateSlideDensity(slide);
    slideContent.push({
      id: slide.id,
      page: idx + 1,
      title: slide.title,
      chars: density.chars,
      type: slide.type, optional: !!slide.optional,
    });
    if (density.sparse && !slide.scratchpad && !slide.graph?.drawMode && !slide.allowBlank) {
      issues.warnings.push({
        path: sPath,
        message: `第 ${idx + 1} 页「${slide.title}」缺少可见教学任务`,
        suggestion: '核对是否为有意的思考留白，可设置 allowBlank',
      });
    }
    if (density.overflow) {
      issues.warnings.push({
        path: sPath,
        message: `第 ${idx + 1} 页「${slide.title}」字数偏多（${density.chars} 字），在 18px/20px 字号下可能溢出`,
        suggestion: '建议精简表述或拆分为两页，切勿缩小字号',
      });
    }
  });

  // Check LaTeX syntax on all strings
  const allStrings = [];
  const { planning, notes, ...content } = lesson;
  collectStrings(content, '$', allStrings);
  for (const [p, str] of allStrings) {
    // These fields accept TeX directly, without the prose delimiters.
    const rawTex = /(?:\.formula|\.graph\.display|\.params\[\d+\]\.tex)$/.test(p);
    checkLatex(rawTex && !str.includes('$') ? '$$'+str+'$$' : str, p, issues);
  }

  return {
    ok: issues.errors.length === 0,
    errors: issues.errors,
    warnings: issues.warnings,
    metrics: {
      totalMinutes,
      duration: lesson.duration,
      slideCount: lesson.slides.length,
      slideContent,
    },
  };
}
