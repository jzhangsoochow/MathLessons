/**
 * Semantic diff between two normalized Lesson JSON versions.
 * Produces structured design diffs, process diffs (by stable ID),
 * slide diffs (by stable ID), and a concise human-readable Chinese summary.
 */

import { DESIGN_LABELS, normalizeLesson } from './schema.mjs';

function deepEqual(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function briefVal(v) {
  if (v == null) return '';
  if (typeof v === 'string') return v.length > 80 ? v.slice(0, 77) + '…' : v;
  if (Array.isArray(v)) return `${v.length} 项`;
  return JSON.stringify(v).slice(0, 80);
}

function diffSlideFields(a, b) {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  const changed = [];
  const fieldNames = {
    title: '标题',
    section: '环节标签',
    subtitle: '副标题',
    lead: '引导语',
    points: '要点',
    definition: '核心定义',
    formula: '核心公式',
    think: '思考题',
    task: '探究任务',
    graph: '图像/参数配置',
    observe: '观察问题',
    problem: '例题题干',
    steps: '推导步骤',
    questions: '练习题目',
    headers: '表头',
    rows: '表格内容',
    branches: '思维导图',
    homework: '分层作业',
    objectives: '学习目标',
    literacy: '核心素养',
    center: '中心主题',
    style: '版式微调',
    cue: '教师提示',
    mode: '课堂练习模式',
    exit: '离堂题',
    progressive: '逐步揭示',
    optional: '机动页',
    lab: '数学实验',
  };
  for (const k of keys) {
    if (k === 'id') continue;
    if (!deepEqual(a[k], b[k])) {
      changed.push(fieldNames[k] || k);
    }
  }
  return changed;
}

export function diffLessons(lessonA, lessonB) {
  const a = normalizeLesson(lessonA);
  const b = normalizeLesson(lessonB);

  const metaChanges = [];
  for (const field of ['topic', 'textbook', 'grade', 'chapter', 'type', 'duration', 'variant', 'notes', 'planning', 'profile']) {
    if (!deepEqual(a[field], b[field])) {
      metaChanges.push({ field, before: a[field], after: b[field] });
    }
  }

  const designChanges = [];
  for (const field of ['textbook', 'students', 'objectives', 'literacy', 'keyPoints', 'difficulties', 'methods', 'resources', 'board', 'homework', 'reflection']) {
    if (!deepEqual(a.design[field], b.design[field])) {
      designChanges.push({
        field,
        label: DESIGN_LABELS[field] || field,
        before: a.design[field],
        after: b.design[field],
      });
    }
  }

  // Process diff by ID
  const procChanges = [];
  const procA = new Map(a.design.process.map((p, i) => [p.id, { ...p, index: i }]));
  const procB = new Map(b.design.process.map((p, i) => [p.id, { ...p, index: i }]));
  for (const [id, pb] of procB) {
    const pa = procA.get(id);
    if (!pa) {
      procChanges.push({ id, status: 'added', stage: pb.stage, after: pb });
    } else {
      const paClean = { ...pa }; delete paClean.index;
      const pbClean = { ...pb }; delete pbClean.index;
      if (!deepEqual(paClean, pbClean)) {
        procChanges.push({ id, status: 'modified', stage: pb.stage, before: paClean, after: pbClean });
      }
    }
  }
  for (const [id, pa] of procA) {
    if (!procB.has(id)) {
      const paClean = { ...pa }; delete paClean.index;
      procChanges.push({ id, status: 'removed', stage: pa.stage, before: paClean });
    }
  }

  // Slides diff by ID
  const slideChanges = [];
  const slideA = new Map(a.slides.map((s, i) => [s.id, { slide: s, page: i + 1 }]));
  const slideB = new Map(b.slides.map((s, i) => [s.id, { slide: s, page: i + 1 }]));
  for (const [id, sb] of slideB) {
    const sa = slideA.get(id);
    if (!sa) {
      slideChanges.push({
        id,
        status: 'added',
        pageAfter: sb.page,
        title: sb.slide.title,
        type: sb.slide.type,
        after: sb.slide,
      });
    } else if (!deepEqual(sa.slide, sb.slide)) {
      slideChanges.push({
        id,
        status: 'modified',
        pageBefore: sa.page,
        pageAfter: sb.page,
        title: sb.slide.title,
        type: sb.slide.type,
        changedFields: diffSlideFields(sa.slide, sb.slide),
        before: sa.slide,
        after: sb.slide,
      });
    } else if (sa.page !== sb.page) {
      slideChanges.push({
        id,
        status: 'moved',
        pageBefore: sa.page,
        pageAfter: sb.page,
        title: sb.slide.title,
        type: sb.slide.type,
      });
    }
  }
  for (const [id, sa] of slideA) {
    if (!slideB.has(id)) {
      slideChanges.push({
        id,
        status: 'removed',
        pageBefore: sa.page,
        title: sa.slide.title,
        type: sa.slide.type,
        before: sa.slide,
      });
    }
  }

  const summary = summarizeDiff({ metaChanges, designChanges, procChanges, slideChanges });
  return {
    identical: !metaChanges.length && !designChanges.length && !procChanges.length && !slideChanges.length,
    summary,
    metaChanges,
    designChanges,
    procChanges,
    slideChanges,
  };
}

export function summarizeDiff({ metaChanges = [], designChanges = [], procChanges = [], slideChanges = [] }) {
  const parts = [];
  if (metaChanges.length) {
    parts.push(`调整基本信息 ${metaChanges.length} 项`);
  }
  if (designChanges.length) {
    const names = designChanges.slice(0, 3).map((c) => c.label).join('、');
    parts.push(`修改教案（${names}${designChanges.length > 3 ? '等' : ''}）`);
  }
  if (procChanges.length) {
    parts.push(`调整教学过程 ${procChanges.length} 个环节`);
  }
  const added = slideChanges.filter((s) => s.status === 'added');
  const removed = slideChanges.filter((s) => s.status === 'removed');
  const modified = slideChanges.filter((s) => s.status === 'modified');
  const moved = slideChanges.filter((s) => s.status === 'moved');
  if (added.length) parts.push(`新增课件 ${added.length} 页`);
  if (removed.length) parts.push(`删除课件 ${removed.length} 页`);
  if (modified.length) {
    const pages = modified.map((s) => `P${s.pageAfter}`).join('、');
    parts.push(`修改课件 ${pages}`);
  }
  if (moved.length && !added.length && !removed.length) {
    parts.push(`调整课件顺序`);
  }
  return parts.length ? parts.join('；') : '无实质内容变化';
}

export function extractChangeRecordsFromDiff(diff, { actor = '老师', reason = '' } = {}) {
  const ts = new Date().toISOString();
  const records = [];
  for (const m of diff.metaChanges) {
    records.push({
      ts,
      path: `meta.${m.field}`,
      label: `基本信息 › ${m.field}`,
      op: 'replace',
      before: briefVal(m.before),
      after: briefVal(m.after),
      actor,
      reason,
    });
  }
  for (const d of diff.designChanges) {
    records.push({
      ts,
      path: `design.${d.field}`,
      label: `教案 › ${d.label}`,
      op: 'replace',
      before: briefVal(d.before),
      after: briefVal(d.after),
      actor,
      reason,
    });
  }
  for (const p of diff.procChanges) {
    records.push({
      ts,
      path: `design.process.${p.id}`,
      label: `教学过程 › ${p.stage}`,
      op: p.status === 'added' ? 'add' : p.status === 'removed' ? 'remove' : 'replace',
      before: p.before ? `${p.before.stage} (${p.before.minutes}′)` : '',
      after: p.after ? `${p.after.stage} (${p.after.minutes}′)` : '',
      actor,
      reason,
    });
  }
  for (const s of diff.slideChanges) {
    records.push({
      ts,
      path: `slides.${s.id}`,
      label: `课件 ${s.pageAfter ? `P${s.pageAfter}` : `原P${s.pageBefore}`} › ${s.title || s.id}`,
      op: s.status === 'added' ? 'add' : s.status === 'removed' ? 'remove' : s.status === 'moved' ? 'reorder' : 'replace',
      before: s.changedFields ? s.changedFields.join('、') : (s.before?.title || ''),
      after: s.after?.title || (s.status === 'moved' ? `P${s.pageBefore} → P${s.pageAfter}` : ''),
      actor,
      reason,
    });
  }
  return records;
}
