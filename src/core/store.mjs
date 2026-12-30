/**
 * File-based Topic & Version Store rooted at ~/MathLessons (configurable).
 *
 * Guarantees:
 *  - Each topic retains the latest N unpinned versions (default N = 5)
 *  - Pinned (starred) versions never count against the 5-version quota and are never pruned
 *  - Pruned versions keep a 1-line summary in topic.json so the timeline stays unbroken
 *  - Studio edits save to draft.json without consuming version slots until explicitly committed
 *  - Fine-grained changes logged to changes.jsonl (rapid edits to same path within 2 min coalesced)
 *  - Atomic file writes (temp file + rename with Windows retry) + advisory lock file
 *  - Optimistic concurrency control via baseVersion
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { applySemanticOps, clone, DEFAULT_TEXTBOOK, normalizeLesson, slugifyTopic } from './schema.mjs';
import { diffLessons, extractChangeRecordsFromDiff } from './diff.mjs';
import { validateLesson } from './validator.mjs';

export const DEFAULT_KEEP_VERSIONS = 5;
const COALESCE_WINDOW_MS = 2 * 60 * 1000;
const LOCK_STALE_MS = 30 * 1000;

export function resolveDefaultDataDir() {
  if (process.env.MATH_LESSON_DATA_DIR) {
    return path.resolve(process.env.MATH_LESSON_DATA_DIR);
  }
  const primary = path.join(os.homedir(), 'MathLessons');
  // Guard: if the user cloned the MathLessons code repo directly into ~/MathLessons,
  // avoid mixing topic data with source code by using ~/MathLessonsData instead.
  if (
    fs.existsSync(path.join(primary, 'package.json')) &&
    fs.existsSync(path.join(primary, 'bin', 'math-lesson-studio.mjs'))
  ) {
    return path.join(os.homedir(), 'MathLessonsData');
  }
  return primary;
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function readJsonSafe(filePath, fallback = null) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const text = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}

function draftTimeAfter(previous) {
  // A very fast second write must not accidentally reuse a draft token.
  return new Date(Math.max(Date.now(), (Date.parse(previous) || 0) + 1)).toISOString();
}

function matchDraft(file, expected) {
  const draft = readJsonSafe(file);
  if (expected !== undefined && (draft?.updatedAt ?? null) !== expected) {
    throw new Error('草稿冲突，其他窗口已修改当前课题。请保留本地改动并核对最新内容。');
  }
  return draft;
}

function sleepSync(ms) {
  const buf = new SharedArrayBuffer(4);
  const arr = new Int32Array(buf);
  Atomics.wait(arr, 0, 0, ms);
}

/** Atomic write via temp file + rename (retries transient Windows EPERM/EBUSY). */
export function writeJsonAtomic(filePath, data) {
  ensureDir(path.dirname(filePath));
  const tmp = `${filePath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}.tmp`;
  const text = JSON.stringify(data, null, 2);
  fs.writeFileSync(tmp, text, 'utf8');
  let lastErr = null;
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      fs.renameSync(tmp, filePath);
      return;
    } catch (err) {
      lastErr = err;
      if (err && (err.code === 'EPERM' || err.code === 'EBUSY' || err.code === 'EACCES')) {
        sleepSync(20 * (attempt + 1));
        continue;
      }
      break;
    }
  }
  try { fs.unlinkSync(tmp); } catch { /* ignore */ }
  throw lastErr;
}

export function versionFileName(no) {
  return `v${String(no).padStart(4, '0')}.json`;
}

export class LessonStore {
  constructor(dataDir = resolveDefaultDataDir()) {
    this.dataDir = path.resolve(dataDir);
    ensureDir(this.dataDir);
    this._ensureConfig();
  }

  _configPath() {
    return path.join(this.dataDir, 'config.json');
  }

  _indexPath() {
    return path.join(this.dataDir, 'index.json');
  }

  _lockPath(sub = '') {
    return path.join(this.dataDir, sub ? `${sub}.lock` : '.store.lock');
  }

  _topicDir(topicId) {
    // Sanitize against path traversal
    const safe = String(topicId || '').replace(/[\\/]+/g, '').replace(/\.\./g, '');
    if (!safe) throw new Error('无效的 topicId');
    return path.join(this.dataDir, safe);
  }

  _ensureConfig() {
    const p = this._configPath();
    if (!fs.existsSync(p)) {
      writeJsonAtomic(p, {
        defaultTextbook: DEFAULT_TEXTBOOK,
        keepVersions: DEFAULT_KEEP_VERSIONS,
        theme: 'light',
        anim: true,
        updatedAt: new Date().toISOString(),
      });
    }
  }

  getConfig() {
    const cfg = readJsonSafe(this._configPath(), {});
    return {
      defaultTextbook: cfg.defaultTextbook || DEFAULT_TEXTBOOK,
      keepVersions: Number.isInteger(cfg.keepVersions) && cfg.keepVersions >= 1 ? cfg.keepVersions : DEFAULT_KEEP_VERSIONS,
      theme: cfg.theme === 'dark' ? 'dark' : 'light',
      anim: cfg.anim !== false,
    };
  }

  updateConfig(patch) {
    return this._withLock(() => {
      const next = { ...this.getConfig(), ...patch, updatedAt: new Date().toISOString() };
      if (!Number.isInteger(next.keepVersions) || next.keepVersions < 1) {
        next.keepVersions = DEFAULT_KEEP_VERSIONS;
      }
      writeJsonAtomic(this._configPath(), next);
      return next;
    });
  }

  _withLock(fn) {
    const lockFile = this._lockPath();
    let acquired = false;
    for (let attempt = 0; attempt < 40; attempt++) {
      try {
        const fd = fs.openSync(lockFile, 'wx');
        fs.writeSync(fd, JSON.stringify({ pid: process.pid, ts: Date.now() }));
        fs.closeSync(fd);
        acquired = true;
        break;
      } catch (err) {
        if (err && err.code === 'EEXIST') {
          try {
            const stat = fs.statSync(lockFile);
            if (Date.now() - stat.mtimeMs > LOCK_STALE_MS) {
              fs.unlinkSync(lockFile);
              continue;
            }
          } catch { /* retry */ }
          sleepSync(25);
          continue;
        }
        throw err;
      }
    }
    if (!acquired) {
      throw new Error('数据目录正被另一进程占用，请稍后重试');
    }
    try {
      return fn();
    } finally {
      try { fs.unlinkSync(lockFile); } catch { /* ignore */ }
    }
  }

  _loadIndex() {
    const idx = readJsonSafe(this._indexPath(), null);
    if (idx && Array.isArray(idx.topics)) return idx;
    return this._rebuildIndex();
  }

  _rebuildIndex() {
    const topics = [];
    if (fs.existsSync(this.dataDir)) {
      for (const entry of fs.readdirSync(this.dataDir, { withFileTypes: true })) {
        if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
        const meta = readJsonSafe(path.join(this.dataDir, entry.name, 'topic.json'));
        if (meta && meta.id) {
          topics.push(this._toIndexEntry(meta));
        }
      }
    }
    topics.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
    const idx = { updatedAt: new Date().toISOString(), topics };
    writeJsonAtomic(this._indexPath(), idx);
    return idx;
  }

  _toIndexEntry(meta) {
    return {
      id: meta.id,
      topic: meta.topic,
      textbook: meta.textbook,
      grade: meta.grade,
      type: meta.type,
      duration: meta.duration,
      variant: meta.variant || '',
      currentVersion: meta.currentVersion,
      slideCount: meta.slideCount || 0,
      pinnedCount: (meta.versions || []).filter((v) => v.pinned).length,
      hasDraft: fs.existsSync(path.join(this._topicDir(meta.id), 'draft.json')),
      createdAt: meta.createdAt,
      updatedAt: meta.updatedAt,
    };
  }

  _upsertIndexEntry(meta) {
    const idx = this._loadIndex();
    const entry = this._toIndexEntry(meta);
    const i = idx.topics.findIndex((t) => t.id === meta.id);
    if (i >= 0) idx.topics[i] = entry;
    else idx.topics.unshift(entry);
    idx.topics.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
    idx.updatedAt = new Date().toISOString();
    writeJsonAtomic(this._indexPath(), idx);
  }

  listTopics({ query = '', textbook = '', grade = '' } = {}) {
    const idx = this._loadIndex();
    const q = String(query || '').trim().toLowerCase();
    const tb = String(textbook || '').trim().toLowerCase();
    const gr = String(grade || '').trim().toLowerCase();
    return idx.topics.filter((t) => {
      if (tb && !String(t.textbook || '').toLowerCase().includes(tb)) return false;
      if (gr && !String(t.grade || '').toLowerCase().includes(gr)) return false;
      if (q) {
        const hay = `${t.topic} ${t.textbook} ${t.grade} ${t.variant} ${t.id}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  getTopicMeta(topicId) {
    const dir = this._topicDir(topicId);
    const meta = readJsonSafe(path.join(dir, 'topic.json'));
    if (!meta) return null;
    meta.hasDraft = fs.existsSync(path.join(dir, 'draft.json'));
    return meta;
  }

  findTopicId(topic, textbook, grade, variant = '') {
    const candidate = slugifyTopic(topic, textbook, grade, variant);
    if (this.getTopicMeta(candidate)) return candidate;
    const list = this.listTopics({ query: topic });
    const exact = list.find(
      (t) =>
        t.topic === topic &&
        (!textbook || t.textbook === textbook) &&
        (!grade || t.grade === grade) &&
        (t.variant || '') === (variant || '')
    );
    return exact ? exact.id : null;
  }

  getLesson(topicId, version = null, { preferDraft = false } = {}) {
    const dir = this._topicDir(topicId);
    const meta = this.getTopicMeta(topicId);
    if (!meta) throw new Error(`未找到课题 "${topicId}"`);

    if (preferDraft && version == null) {
      const draft = readJsonSafe(path.join(dir, 'draft.json'));
      if (draft && draft.lesson) {
        return {
          topicId: meta.id,
          version: meta.currentVersion,
          isDraft: true,
          draftUpdatedAt: draft.updatedAt,
          baseVersion: draft.baseVersion,
          meta,
          lesson: normalizeLesson(draft.lesson),
        };
      }
    }

    const verNo = version == null ? meta.currentVersion : Number(version);
    const vInfo = (meta.versions || []).find((v) => v.no === verNo);
    if (!vInfo) throw new Error(`课题 "${topicId}" 不存在版本 v${verNo}`);
    if (vInfo.pruned) {
      throw new Error(`版本 v${verNo} 已超过保留上限（${meta.keepVersions} 版）并被自动清理，仅保留摘要`);
    }
    const verFile = path.join(dir, 'versions', versionFileName(verNo));
    const data = readJsonSafe(verFile);
    if (!data) throw new Error(`版本文件丢失：v${verNo}`);
    return {
      topicId: meta.id,
      version: verNo,
      isDraft: false,
      meta,
      versionInfo: vInfo,
      lesson: normalizeLesson(data),
    };
  }

  /** Save a full lesson snapshot as a new version (creating the topic if needed). */
  saveVersion(
    topicId,
    rawLesson,
    {
      source = 'codex-generate',
      actor = 'Codex',
      note = '',
      prompt = '',
      reason = '',
      baseVersion = null,
      changes = null,
      pinned = false,
      keepVersions = null,
      rejectIfDraft = false,
      expectedDraftUpdatedAt,
      carryDraft = null,
    } = {}
  ) {
    return this._withLock(() => {
      const lesson = normalizeLesson(rawLesson);
      const id = topicId
        ? String(topicId).trim()
        : slugifyTopic(lesson.topic, lesson.textbook, lesson.grade, lesson.variant);
      const dir = this._topicDir(id);
      const versionsDir = path.join(dir, 'versions');
      ensureDir(versionsDir);
      ensureDir(path.join(dir, 'annotations'));
      ensureDir(path.join(dir, 'exports'));

      const existingMeta = readJsonSafe(path.join(dir, 'topic.json'));
      if (existingMeta && rejectIfDraft) {
        const draft = readJsonSafe(path.join(dir,'draft.json'));
        if ((draft && draft.updatedAt !== expectedDraftUpdatedAt) || (!draft && expectedDraftUpdatedAt != null)) {
          throw new Error('工作台草稿尚未合并或已变化。用 lesson_get 的 preferDraft 读取草稿，合并后用 lesson_save 同时传入 baseVersion 和 draftUpdatedAt。');
        }
      }
      if (existingMeta && baseVersion != null && Number(baseVersion) !== existingMeta.currentVersion) {
        throw new Error(
          `版本冲突：当前最新版本为 v${existingMeta.currentVersion}，你基于的 v${baseVersion} 已过期。请先读取最新版本后再修改。`
        );
      }

      const cfg = this.getConfig();
      const prevNo = existingMeta ? existingMeta.currentVersion : 0;
      const nextNo = prevNo + 1;
      const now = new Date().toISOString();

      let summary = note || (prevNo === 0 ? '首次创建课程' : '保存新版本');
      let changeRecords = Array.isArray(changes) ? changes : [];

      if (existingMeta && prevNo > 0) {
        const prevLesson = readJsonSafe(path.join(versionsDir, versionFileName(prevNo)));
        if (prevLesson) {
          const diff = diffLessons(prevLesson, lesson);
          summary = diff.summary;
          if (!changeRecords.length) {
            changeRecords = extractChangeRecordsFromDiff(diff, { actor, reason: reason || note });
          }
        }
      } else if (!changeRecords.length) {
        changeRecords = [
          {
            ts: now,
            path: '$',
            label: `创建课题《${lesson.topic}》`,
            op: 'create',
            before: '',
            after: `${lesson.slides.length} 页课件 / ${lesson.design.process.length} 个教学环节`,
            actor,
            reason: reason || note || '新建课题',
          },
        ];
      }

      // Write snapshot atomically
      writeJsonAtomic(path.join(versionsDir, versionFileName(nextNo)), lesson);

      const meta = existingMeta || {
        id,
        topic: lesson.topic,
        textbook: lesson.textbook,
        grade: lesson.grade,
        type: lesson.type,
        duration: lesson.duration,
        variant: lesson.variant || '',
        keepVersions: keepVersions || cfg.keepVersions || DEFAULT_KEEP_VERSIONS,
        currentVersion: 0,
        slideCount: lesson.slides.length,
        createdAt: now,
        updatedAt: now,
        versions: [],
      };

      meta.topic = lesson.topic;
      meta.textbook = lesson.textbook;
      meta.grade = lesson.grade;
      meta.type = lesson.type;
      meta.duration = lesson.duration;
      meta.variant = lesson.variant || '';
      meta.currentVersion = nextNo;
      meta.slideCount = lesson.slides.length;
      meta.updatedAt = now;
      if (keepVersions && Number.isInteger(keepVersions) && keepVersions >= 1) {
        meta.keepVersions = keepVersions;
      }

      meta.versions.push({
        no: nextNo,
        createdAt: now,
        source,
        actor,
        summary,
        note: String(note || ''),
        prompt: String(prompt || ''),
        pinned: Boolean(pinned),
        pruned: false,
        parentNo: prevNo || null,
        slideCount: lesson.slides.length,
      });

      // Prune unpinned versions beyond keepVersions (default 5), keeping 1-line summary tombstone
      const limit = meta.keepVersions || DEFAULT_KEEP_VERSIONS;
      const activeUnpinned = meta.versions.filter((v) => !v.pruned && !v.pinned);
      const prunedNos = [];
      if (activeUnpinned.length > limit) {
        const toPrune = activeUnpinned.slice(0, activeUnpinned.length - limit);
        for (const v of toPrune) {
          const f = path.join(versionsDir, versionFileName(v.no));
          try { if (fs.existsSync(f)) fs.unlinkSync(f); } catch { /* ignore */ }
          v.pruned = true;
          v.prunedAt = now;
          prunedNos.push(v.no);
        }
      }

      // Append change records (coalescing rapid same-path edits within 2 minutes)
      this._appendChanges(dir, nextNo, changeRecords);

      // A scoped restore can advance the baseline of a separate, unrelated
      // draft. Do not commit or discard those edits with the restored page.
      const draftPath = path.join(dir, 'draft.json');
      if (carryDraft) {
        writeJsonAtomic(draftPath, {
          baseVersion: nextNo, updatedAt: draftTimeAfter(expectedDraftUpdatedAt), lesson: normalizeLesson(carryDraft),
        });
      } else if (fs.existsSync(draftPath)) {
        try { fs.unlinkSync(draftPath); } catch { /* ignore */ }
      }

      writeJsonAtomic(path.join(dir, 'topic.json'), meta);
      this._upsertIndexEntry(meta);

      return {
        topicId: id,
        version: nextNo,
        summary,
        prunedVersions: prunedNos,
        draftPreserved: !!carryDraft,
        retainedCount: meta.versions.filter((v) => !v.pruned).length,
        meta,
        lesson,
      };
    });
  }

  /** Apply ID-based semantic operations and commit as a new version with optimistic concurrency. */
  updateLesson(topicId, baseVersion, ops, { reason = '', actor = 'Codex', note = '', source = 'codex-update' } = {}) {
    const current = this.getLesson(topicId);
    if (baseVersion != null && Number(baseVersion) !== current.version) {
      throw new Error(
        `版本冲突：当前最新为 v${current.version}，传入的 baseVersion 为 v${baseVersion}。请先读取最新版本。`
      );
    }
    const { lesson, changes } = applySemanticOps(current.lesson, ops, { actor, reason });
    const validation = validateLesson(lesson);
    if (!validation.ok) {
      throw Object.assign(new Error('修改未保存。' + validation.errors[0].message), { validation });
    }
    return this.saveVersion(topicId, lesson, {
      source,
      actor,
      note: note || reason,
      reason,
      baseVersion: current.version,
      rejectIfDraft: true,
      changes,
    });
  }

  /** Save Studio draft without consuming one of the 5 version slots. */
  saveDraft(topicId, rawLesson, { baseVersion = null, expectedDraftUpdatedAt } = {}) {
    return this._withLock(() => {
      const dir = this._topicDir(topicId);
      const meta = readJsonSafe(path.join(dir, 'topic.json'));
      if (!meta) throw new Error(`未找到课题 "${topicId}"`);
      if (baseVersion != null && Number(baseVersion) !== meta.currentVersion) {
        throw new Error('版本冲突，当前课题已更新。请先核对最新版本。');
      }
      const lesson = normalizeLesson(rawLesson);
      const previous = matchDraft(path.join(dir,'draft.json'), expectedDraftUpdatedAt);
      const draft = {
        baseVersion: baseVersion ?? meta.currentVersion,
        updatedAt: draftTimeAfter(previous?.updatedAt),
        lesson,
      };
      writeJsonAtomic(path.join(dir, 'draft.json'), draft);
      this._upsertIndexEntry(meta);
      return { topicId, baseVersion: draft.baseVersion, updatedAt: draft.updatedAt };
    });
  }

  discardDraft(topicId, { expectedDraftUpdatedAt } = {}) {
    return this._withLock(() => {
      const dir = this._topicDir(topicId);
      const meta = readJsonSafe(path.join(dir, 'topic.json'));
      if (!meta) throw new Error(`未找到课题 "${topicId}"`);
      const draftPath = path.join(dir, 'draft.json');
      matchDraft(draftPath, expectedDraftUpdatedAt);
      if (fs.existsSync(draftPath)) fs.unlinkSync(draftPath);
      this._upsertIndexEntry(meta);
      return { ok: true };
    });
  }

  pinVersion(topicId, versionNo, { pinned = true, note = undefined } = {}) {
    return this._withLock(() => {
      const dir = this._topicDir(topicId);
      const meta = readJsonSafe(path.join(dir, 'topic.json'));
      if (!meta) throw new Error(`未找到课题 "${topicId}"`);
      const v = (meta.versions || []).find((x) => x.no === Number(versionNo));
      if (!v) throw new Error(`不存在版本 v${versionNo}`);
      if (v.pruned && pinned) throw new Error(`版本 v${versionNo} 已被清理，无法加星`);

      v.pinned = Boolean(pinned);
      if (note !== undefined) v.note = String(note);
      meta.updatedAt = new Date().toISOString();
      writeJsonAtomic(path.join(dir, 'topic.json'), meta);
      this._upsertIndexEntry(meta);
      return v;
    });
  }

  /** Restore a whole version OR a specific scope (design / process stage / slide) as a new version. */
  restoreVersion(topicId, targetVersion, scope = null, { actor = '老师', note = '' } = {}) {
    const target = this.getLesson(topicId, targetVersion);
    const current = this.getLesson(topicId);

    const kind = scope?.kind || 'all';
    const itemOf = lesson => {
      if (kind === 'all') return lesson;
      if (kind === 'design') return lesson.design;
      if (kind === 'process') return lesson.design.process.find(p=>p.id === scope.id);
      if (kind === 'slide') return lesson.slides.find(s=>s.id === scope.id);
      throw new Error('不支持的恢复范围 ' + kind);
    };
    const item = itemOf(target.lesson);
    if (!item) throw new Error('v' + targetVersion + ' 中不存在指定的环节或课件页 ' + scope.id);
    const apply = original => {
      if (kind === 'all') return clone(item);
      const result = clone(original);
      if (kind === 'design') result.design = clone(item);
      else {
        const items = kind === 'process' ? result.design.process : result.slides;
        const i = items.findIndex(s=>s.id === scope.id);
        if (i >= 0) items[i] = clone(item);
        else items.push(clone(item));
      }
      return result;
    };
    const desc = ({
      all: '整版恢复', design: '仅恢复教案部分',
      process: '恢复教学环节「' + item.stage + '」', slide: '恢复课件页「' + (item.title || item.id) + '」',
    })[kind] + '（自 v' + targetVersion + '）';
    const nextLesson = apply(current.lesson);
    const pending = this.getLesson(topicId, null, { preferDraft:true });
    if (pending.isDraft && (kind === 'all' || pending.baseVersion !== current.version ||
        JSON.stringify(itemOf(pending.lesson)) !== JSON.stringify(itemOf(current.lesson)))) {
      throw new Error('要恢复的内容包含未提交的草稿。请先核对并保存草稿，再恢复历史内容。');
    }
    const carryDraft = pending.isDraft ? apply(pending.lesson) : null;
    // A past process may refer to a slide that has since been removed.
    for (const candidate of [nextLesson, carryDraft].filter(Boolean)) {
      const ids = new Set(candidate.slides.map(s=>s.id));
      if (kind !== 'all' && candidate.design.process.some(s=>s.slideIds.some(id=>!ids.has(id)))) {
        throw new Error('恢复后的教学环节引用了不存在的课件页。请先恢复所需页面，再恢复教学环节。');
      }
    }
    return this.saveVersion(topicId, nextLesson, {
      source: 'restore',
      actor,
      note: note || desc,
      reason: desc,
      baseVersion: current.version,
      rejectIfDraft: true, expectedDraftUpdatedAt: pending.draftUpdatedAt, carryDraft,
    });
  }

  diffVersions(topicId, versionA, versionB) {
    const a = this.getLesson(topicId, versionA);
    const b = this.getLesson(topicId, versionB);
    return {
      topicId,
      versionA: a.version,
      versionB: b.version,
      ...diffLessons(a.lesson, b.lesson),
    };
  }

  getHistory(topicId, { limit = 50 } = {}) {
    const meta = this.getTopicMeta(topicId);
    if (!meta) throw new Error(`未找到课题 "${topicId}"`);
    const changes = this.getChanges(topicId, { limit });
    return {
      topicId: meta.id,
      topic: meta.topic,
      currentVersion: meta.currentVersion,
      keepVersions: meta.keepVersions,
      hasDraft: meta.hasDraft,
      versions: [...(meta.versions || [])].reverse(),
      changes,
    };
  }

  _appendChanges(dir, versionNo, records) {
    if (!records || !records.length) return;
    const file = path.join(dir, 'changes.jsonl');
    let existing = [];
    if (fs.existsSync(file)) {
      const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean);
      existing = lines.map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
    }

    for (const rec of records) {
      const entry = {
        version: versionNo,
        ts: rec.ts || new Date().toISOString(),
        path: rec.path || '$',
        label: rec.label || rec.path || '修改',
        op: rec.op || 'replace',
        before: rec.before ?? '',
        after: rec.after ?? '',
        actor: rec.actor || '老师',
        reason: rec.reason || '',
      };
      const prev = existing[existing.length - 1];
      if (
        prev &&
        prev.path === entry.path &&
        prev.actor === entry.actor &&
        prev.op === 'replace' &&
        entry.op === 'replace' &&
        Math.abs(new Date(entry.ts).getTime() - new Date(prev.ts).getTime()) <= COALESCE_WINDOW_MS
      ) {
        // Coalesce consecutive rapid edits to the same field
        prev.after = entry.after;
        prev.ts = entry.ts;
        prev.version = entry.version;
        if (entry.reason) prev.reason = entry.reason;
      } else {
        existing.push(entry);
      }
    }

    // Keep last 400 change records to avoid unbounded file growth
    const trimmed = existing.slice(-400);
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, trimmed.map((e) => JSON.stringify(e)).join('\n') + '\n', 'utf8');
    fs.renameSync(tmp, file);
  }

  getChanges(topicId, { limit = 50, filter = '' } = {}) {
    const file = path.join(this._topicDir(topicId), 'changes.jsonl');
    if (!fs.existsSync(file)) return [];
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean);
    let items = lines.map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
    if (filter) {
      items = items.filter((c) => String(c.path || '').startsWith(filter) || String(c.label || '').includes(filter));
    }
    return items.reverse().slice(0, limit);
  }

  // Per-version per-slide ink annotations
  getAnnotations(topicId, versionNo) {
    const file = path.join(this._topicDir(topicId), 'annotations', `v${versionNo}.json`);
    return readJsonSafe(file, {});
  }

  saveAnnotations(topicId, versionNo, data) {
    const file = path.join(this._topicDir(topicId), 'annotations', `v${versionNo}.json`);
    writeJsonAtomic(file, data || {});
    return { ok: true };
  }

  getExportsDir(topicId) {
    const dir = path.join(this._topicDir(topicId), 'exports');
    ensureDir(dir);
    return dir;
  }

  deleteTopic(topicId) {
    return this._withLock(() => {
      const dir = this._topicDir(topicId);
      if (!fs.existsSync(dir)) throw new Error(`未找到课题 "${topicId}"`);
      fs.rmSync(dir, { recursive: true, force: true });
      this._rebuildIndex();
      return { ok: true };
    });
  }
}
