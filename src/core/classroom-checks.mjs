import { graphModel as model } from './graph-model.mjs';
import { tryCompileExpr, ALLOWED_CONSTANTS, ALLOWED_FUNCTIONS } from './expr.mjs';

// Only test explicitly matching mathematical forms. A warning is a review
// prompt, not a proof of an error or of the correctness of arbitrary prose.
export function reviewGraph(slide, path, issues) {
  const g = slide.graph;
  if (!g || typeof g !== 'object') return;
  const error = (suffix, message) => issues.errors.push({ path: path + '.graph' + suffix, message });
  const warn = message => issues.warnings.push({ path, message });
  for (const key of ['params','curves','presets','constraints','bands','readouts']) {
    if (g[key] != null && (!Array.isArray(g[key]) || g[key].some(v => !v || typeof v !== 'object'))) {
      error('.' + key, key + ' 必须为对象数组');
      return;
    }
  }
  const params = g.params || [], curves = g.curves || [];
  const names = new Set();
  const reserved = new Set([...ALLOWED_CONSTANTS, ...ALLOWED_FUNCTIONS, '__proto__','constructor','prototype']);
  if (curves.some(c => (c.kind || 'fx') === 'fx')) reserved.add('x');
  if (curves.some(c => c.kind === 'param')) reserved.add('t');
  if (curves.some(c => c.kind === 'seq')) reserved.add('n');
  const before = issues.errors.length;
  for (const [i,p] of params.entries()) {
    const field = '.params[' + i + ']';
    if (names.has(p.name) || reserved.has(p.name)) {
      error(field, '参数名冲突或重复 ' + p.name);
    }
    if (!Number.isFinite(p.min) || !Number.isFinite(p.max) || p.max <= p.min) continue; // validateGraph reports invalid ranges
    if (p.step !== undefined && (!Number.isFinite(p.step) || p.step <= 0)) error(field, '滑块步长必须大于 0');
    if (p.value !== undefined && !Number.isFinite(p.value)) error(field, '参数初值必须是有限数');
    if (p.loopSec != null && !(Number.isFinite(p.loopSec) && p.loopSec > 0)) error(field, '自动演示周期必须大于 0');
    if (p.values != null && (!Array.isArray(p.values) || p.values.length < 2 ||
        p.values.some((v,k) => !Number.isFinite(v) || v < p.min || v > p.max || (k > 0 && v <= p.values[k-1])))) {
      error(field, '离散刻度应在范围内严格递增，至少两项');
    }
    names.add(p.name);
  }
  if (params.some(p=>!Number.isFinite(p.min) || !Number.isFinite(p.max) || p.max <= p.min)) return;
  if (g.focus && !names.has(g.focus)) error('.focus','当前聚焦参数不存在');
  if (g.zoomView) {
    const v = g.zoomView;
    if (![v.xmin,v.xmax,v.ymin,v.ymax].every(Number.isFinite) || v.xmin >= v.xmax || v.ymin >= v.ymax) {
      error('.zoomView','局部放大视窗范围无效');
    }
  }
  for (const [i,c] of (g.constraints || []).entries()) {
    if (!names.has(c.lower) || !names.has(c.upper) || c.lower === c.upper ||
        (c.gap != null && (!Number.isFinite(c.gap) || c.gap <= 0))) {
      error('.constraints[' + i + ']', '有序参数需引用两个不同参数，且最小间距须为正数');
    }
  }
  for (const c of curves) {
    if (c.drag && (!names.has(c.drag) || !['point','vline','hline','segment'].includes(c.kind))) {
      error('.curves', '拖动对象必须绑定有效参数 ' + c.drag);
    }
    if (c.showAtStep != null && (!Number.isInteger(c.showAtStep) || c.showAtStep < 0 || c.showAtStep > (slide.steps?.length || 0))) {
      error('.curves', '联动图形步骤超出范围');
    }
    if (c.kind === 'seq' && (!Number.isSafeInteger(c.nmin ?? 1) || !Number.isSafeInteger(c.nmax ?? 10) || (c.nmax ?? 10) < (c.nmin ?? 1) || (c.nmax ?? 10) - (c.nmin ?? 1) > 10000)) {
      error('.curves', '数列项范围无效或过大');
    }
  }
  if (g.display) {
    for (const [, name] of String(g.display).matchAll(/\{([a-zA-Z_]\w*)\}/g)) {
      if (!names.has(name) && !['x','n','t','e','pi'].includes(name) && !/\\(?:text|frac|sqrt|mathrm|mathbf)/.test(g.display)) {
        warn('请核对公式中未声明的占位符 {' + name + '}');
      }
    }
  }
  if (g.sine && (!['A','w','phi'].every(k => names.has(k)) || params.find(p=>p.name==='w')?.min <= 0)) {
    error('.sine','正弦实验需声明 A、w、phi，且 w 为正');
  }
  const reads = [];
  function expr(raw, suffix) {
    const res = tryCompileExpr(String(raw ?? ''));
    if (!res.ok || res.vars.some(v => !names.has(v))) {
      error(suffix, '请核对表达式和未定义变量 ' + String(raw));
    } else reads.push({ fn: res.fn, suffix });
  }
  for (const [i,r] of (g.readouts || []).entries()) {
    if (r.expr == null) error('.readouts[' + i + ']', '读数缺少 expr');
    else expr(r.expr, '.readouts[' + i + ']');
    const question = String(slide.task || '').replace(/[\s{}_]/g,'');
    const title = String(r.label || '').replace(/[\s{}_]/g,'');
    const formula = String(r.expr).replace(/\s/g,'');
    for (const [a,b] of [[1,2],[2,1]]) {
      for (const f of [n => 'x' + n, n => 'f(x' + n + ')']) {
        const forward = f(a)+'-'+f(b), reverse = f(b)+'-'+f(a);
        if (title.includes(reverse) && question.includes(forward) && !question.includes(reverse)) {
          warn('探究要求与读数的作差顺序相反，请统一 ' + forward + ' 与 ' + reverse);
        }
        if (title.includes(forward) && (formula === reverse || (f(1)==='f(x1)' && formula==='x'+b+'^2-x'+a+'^2' &&
             curves.some(c=>c.expr==='x^2')))) warn('读数标签与计算式可能颠倒了作差顺序 ' + forward);
      }
    }
  }
  if (g.record && g.comparison) error('.record','同一组情形只能显示一类读数记录');
  if (g.record) expr(g.record.expr, '.record.expr');
  if (g.comparison) {
    expr(g.comparison.left, '.comparison.left');
    expr(g.comparison.right, '.comparison.right');
  }
  for (const b of g.bands || []) {
    expr(b.from, '.bands.from'); expr(b.to, '.bands.to');
  }
  for (const c of curves) {
    for (const key of (c.kind === 'point' ? ['x','y'] : c.kind === 'segment' ? ['x1','y1','x2','y2'] :
         c.kind === 'vline' ? ['x'] : c.kind === 'hline' ? ['y'] : [])) expr(c[key], '.curves.' + key);
  }
  if (issues.errors.length !== before) return;
  const graph = model.forSlide(slide);
  const base = model.defaults(graph);
  function sample(scope, location, exact) {
    const violation = model.violation(graph, scope);
    if (violation) return error(location, violation);
    for (const r of reads) {
      if (!Number.isFinite(r.fn(scope))) {
        const message = '参数取值使读数或图形坐标无定义 ' + JSON.stringify(scope);
        if (exact) error(location + r.suffix, message);
        else warn(message);
        break;
      }
    }
  }
  sample(base, '', true);
  for (const [i,p] of (g.presets || []).entries()) {
    const location = '.presets[' + i + ']';
    if (p.focus && (!g.focus || !names.has(p.focus))) error(location,'预设应聚焦已声明的参数');
    if (!p.label || !p.values || typeof p.values !== 'object' || !Object.keys(p.values).length ||
        Object.keys(p.values).some(k => !names.has(k))) error(location, '预设需要名称和有效参数');
    else sample({ ...base, ...p.values }, location, true);
  }
  if (issues.errors.length !== before) return;
  for (const p of params) {
    for (const v of new Set([p.min, p.max, 0, ...(p.values || []).slice(0,64)])) {
      sample({ ...base, [p.name]: model.valueFor(graph, p, base, v) }, '.params', false);
    }
  }
}

export function reviewInteraction(slide, path, issues) {
  const error = message => issues.errors.push({ path, message });
  if (slide.type === 'lab') {
    const lab = slide.lab || {};
    if (!['section','probability'].includes(lab.kind)) error('实验类型应为 section 或 probability');
    if (lab.kind === 'section' && lab.level != null && !(Number.isFinite(lab.level) && lab.level > 0 && lab.level < 3)) error('截面参数须在 0 和 3 之间');
    if (lab.kind === 'probability' && lab.p != null && !(Number.isFinite(lab.p) && lab.p >= 0 && lab.p <= 1)) error('概率必须在 [0,1] 内');
  }
  if (slide.type === 'steps' && Array.isArray(slide.steps)) {
    if (slide.steps.some(s => !s || !s.body)) error('每步推导都需要 body');
    if (slide.startAt != null && (!Number.isInteger(slide.startAt) || slide.startAt < 0 || slide.startAt > slide.steps.length)) {
      error('初始展示步数超出范围');
    }
    if (slide.steps.some(s=>s?.blank && !s.prompt)) error('填空步骤需要展示前追问 prompt');
  }
  if (slide.type === 'quiz') {
    if (slide.perPage != null && ![1,2,4].includes(slide.perPage)) error('练习每组题数应为 1、2 或 4');
    if (slide.mode && !['quick','prompt','review'].includes(slide.mode)) error('练习模式应为 quick、prompt 或 review');
    if (Array.isArray(slide.questions)) for (const [i,q] of slide.questions.entries()) {
      if (q.feedback && (!Array.isArray(q.feedback) || q.feedback.length !== (q.kind === 'judge' ? 2 : q.options?.length))) {
        error('第 ' + (i+1) + ' 题反馈需与选项一一对应');
      }
      if (Array.isArray(q.options) && (new Set(q.options).size < q.options.length || q.options.some(o => !String(o ?? '').trim()))) {
        error('第 ' + (i+1) + ' 题存在重复或空白选项');
      }
      if (q.kind === 'multi' && Array.isArray(q.answer) && q.answer.length !== new Set(q.answer).size) error('多选答案不能重复');
    }
  }
}
