import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { compileExpr, tryCompileExpr } from '../src/core/expr.mjs';
import { createLessonSkeleton, normalizeLesson } from '../src/core/schema.mjs';
import { validateLesson } from '../src/core/validator.mjs';
import { LessonStore } from '../src/core/store.mjs';
import { listBuiltinLessons, matchBuiltinLesson } from '../src/core/builtin-lessons.mjs';

test('expr: safe compilation, implicit mul, power associativity, functions & rejection', () => {
  const f1 = compileExpr('2x^2 - 3x + 1');
  assert.equal(f1({ x: 3 }), 10);

  const f2 = compileExpr('2^3^2');
  assert.equal(f2({}), 512);

  const f3 = compileExpr('A*sin(w*x + phi)');
  assert.ok(Math.abs(f3({ A: 2, w: 1, x: Math.PI / 2, phi: 0 }) - 2) < 1e-9);

  const f4 = compileExpr('log(2, 8) + ln(e) + lg(100)');
  assert.ok(Math.abs(f4({}) - 6) < 1e-9);

  // Reject unsafe or malformed expressions
  assert.equal(tryCompileExpr('process.exit(1)').ok, false);
  assert.equal(tryCompileExpr('sin(x').ok, false);
  assert.equal(tryCompileExpr('unknownFn(x)').ok, false);
  assert.equal(tryCompileExpr('').ok, false);
});

test('builtin lessons: all 5 PEP-A (2024) lessons exist and pass strict validation with 0 errors', () => {
  const list = listBuiltinLessons();
  assert.equal(list.length, 5, 'Should ship exactly 5 built-in lessons');

  for (const item of list) {
    assert.equal(item.lesson.textbook, '人教A版（2024）');
    const res = validateLesson(item.lesson);
    assert.equal(
      res.ok,
      true,
      `Lesson "${item.lesson.topic}" failed validation: ${JSON.stringify(res.errors)}`
    );
    assert.equal(res.metrics.totalMinutes, item.lesson.duration, `Duration mismatch on ${item.lesson.topic}`);
    assert.ok(item.lesson.slides.length >= 8, `Expected >= 8 slides for ${item.lesson.topic}`);
  }

  assert.ok(matchBuiltinLesson('函数的单调性'));
  assert.ok(matchBuiltinLesson('椭圆'));
  assert.ok(matchBuiltinLesson('导数的几何意义'));
  assert.ok(matchBuiltinLesson('等差数列'));
  assert.ok(matchBuiltinLesson('三角函数图象变换'));
});

test('validator: detects bad expression, unclosed LaTeX, bad animMs, and unknown param', () => {
  const sk = createLessonSkeleton({ topic: '测试课题' });
  sk.slides[2].graph.curves[0].expr = 'unknownVar * x + 1';
  sk.slides[0].title = '未闭合公式 $x^2';
  sk.slides[1].animMs = 1500; // exceeds 800ms limit

  const res = validateLesson(sk);
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.message.includes('未定义变量')));
  assert.ok(res.errors.some((e) => e.message.includes('公式分隔符')));
  assert.ok(res.errors.some((e) => e.message.includes('动画时长')));
});

test('store: 5-version retention, pinned protection, draft quota isolation, semantic update, conflict & scoped restore', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mls-store-'));
  try {
    const store = new LessonStore(tmpDir);
    assert.equal(store.getConfig().keepVersions, 5);

    const base = normalizeLesson(matchBuiltinLesson('函数的单调性').lesson);
    const v1 = store.saveVersion(null, base, { source: 'builtin', actor: '精品库', note: '初始版' });
    assert.equal(v1.version, 1);

    // Pin v1 so it must NEVER be pruned even after 7 versions!
    store.pinVersion(v1.topicId, 1, { pinned: true, note: '公开课终稿' });

    // Create 6 more versions via semantic updates (v2..v7)
    for (let k = 2; k <= 7; k++) {
      const prev = store.getLesson(v1.topicId);
      const upd = store.updateLesson(
        v1.topicId,
        prev.version,
        [{ op: 'update_slide', id: 's1', patch: { subtitle: `第 ${k} 版副标题` } }],
        { reason: `迭代到第 ${k} 版` }
      );
      assert.equal(upd.version, k);
    }

    // Check retention: v1 (pinned) + v3, v4, v5, v6, v7 (latest 5 unpinned) kept; v2 pruned!
    const hist = store.getHistory(v1.topicId);
    const v1Entry = hist.versions.find((v) => v.no === 1);
    const v2Entry = hist.versions.find((v) => v.no === 2);
    const v3Entry = hist.versions.find((v) => v.no === 3);
    assert.equal(v1Entry.pinned, true);
    assert.equal(v1Entry.pruned, false);
    assert.equal(v2Entry.pruned, true); // Tombstone kept in timeline, file removed
    assert.equal(v3Entry.pruned, false);
    assert.throws(() => store.getLesson(v1.topicId, 2), /已超过保留上限/);

    // Optimistic concurrency conflict check
    assert.throws(
      () =>
        store.updateLesson(
          v1.topicId,
          5,
          [{ op: 'set_meta', field: 'duration', value: 40 }],
          { reason: 'stale baseVersion' }
        ),
      /版本冲突/
    );

    // Studio draft must NOT consume version slots
    const curLesson = store.getLesson(v1.topicId).lesson;
    curLesson.design.reflection = '这是草稿中的教学反思';
    store.saveDraft(v1.topicId, curLesson, { baseVersion: 7 });
    assert.equal(store.getTopicMeta(v1.topicId).currentVersion, 7);
    assert.equal(store.getLesson(v1.topicId, null, { preferDraft: true }).isDraft, true);
    assert.equal(store.getLesson(v1.topicId, null, { preferDraft: true }).lesson.design.reflection, '这是草稿中的教学反思');

    // Diff v1 vs v7
    const diff = store.diffVersions(v1.topicId, 1, 7);
    assert.equal(diff.identical, false);
    assert.ok(diff.slideChanges.some((s) => s.id === 's1' && s.status === 'modified'));

    // Scoped restore: restore ONLY slide s1 from v1 -> creates v8 without losing history
    const restored = store.restoreVersion(v1.topicId, 1, { kind: 'slide', id: 's1' });
    assert.equal(restored.version, 8);
    assert.equal(restored.lesson.slides[0].subtitle, base.slides[0].subtitle);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
