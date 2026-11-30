/**
 * Zero-dependency MCP stdio server (JSON-RPC 2.0, supports 2024-11-05 / 2025-03-26 / 2025-06-18).
 * Exposes all 12 Math Lesson Studio tools + prompts + schema resource.
 * Strictly writes protocol frames to stdout and diagnostics to stderr.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LessonStore, resolveDefaultDataDir } from '../core/store.mjs';
import { createLessonSkeleton, DEFAULT_DURATION, DEFAULT_TEXTBOOK, slugifyTopic } from '../core/schema.mjs';
import { matchBuiltinLesson } from '../core/builtin-lessons.mjs';
import { validateLesson } from '../core/validator.mjs';
import { buildPrintableLessonHtml, buildStandaloneSlideHtml } from '../exporters/html-exporter.mjs';
import { buildLessonDocxBuffer } from '../exporters/docx-exporter.mjs';
import { ensureStudioServer, notifyRunningStudio } from './studio-server.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../..');
const SCHEMA_DOC_PATH = path.join(REPO_ROOT, 'skills/math-lesson/references/schema.md');

export const SERVER_INFO = {
  name: 'math-lesson-studio',
  version: '0.1.0',
};

export const TOOL_DEFINITIONS = [
  {
    name: 'lesson_start',
    description: '新建或打开一个高中数学课题。优先检查本地课题库与 5 个内置精品课例；未命中时返回标准教案与课件骨架及编写规范，供模型填充后校验保存。',
    inputSchema: {
      type: 'object',
      properties: {
        topic: { type: 'string', description: '课题名称，如"函数的单调性""导数的几何意义"' },
        textbook: { type: 'string', description: '教材版本，默认"人教A版（2024）"' },
        grade: { type: 'string', description: '册次，如"必修第一册""选择性必修第一册"' },
        chapter: { type: 'string', description: '章节号（可选）' },
        type: { type: 'string', description: '课型：新授课 / 习题课 / 复习课 / 探究课' },
        minutes: { type: 'number', description: '课时时长（分钟），默认 45' },
        notes: { type: 'string', description: '补充要求，如"学生基础较弱""增加含参例题"' },
        variant: { type: 'string', description: '班级/版本变体（可选），如"实验班"' },
      },
      required: ['topic'],
    },
  },
  {
    name: 'lesson_get',
    description: '读取指定课题的当前或历史版本完整 Lesson JSON。',
    inputSchema: {
      type: 'object',
      properties: {
        topicId: { type: 'string', description: '课题 ID' },
        version: { type: 'integer', description: '版本号（留空返回最新版）' },
        preferDraft: { type: 'boolean', description: '若 Studio 有未提交草稿是否优先读取（默认 false）' },
      },
      required: ['topicId'],
    },
  },
  {
    name: 'lesson_validate',
    description: '对 Lesson JSON 执行质量自检：结构、稳定 ID、数学表达式安全编译与采样、LaTeX 括号配对、动画时长（0.3-0.8s）、字数密度/填充率预估与环节时长总和。保存前必须调用直至 errors 为空。',
    inputSchema: {
      type: 'object',
      properties: {
        lesson: { type: 'object', description: '待校验的完整 Lesson JSON 对象' },
      },
      required: ['lesson'],
    },
  },
  {
    name: 'lesson_save',
    description: '校验通过后将完整 Lesson JSON 保存为一个新版本（自动按 5 版保留策略清理旧未加星版本，并通知已打开的 Studio 实时刷新）。',
    inputSchema: {
      type: 'object',
      properties: {
        topicId: { type: 'string', description: '课题 ID（新建时可省略，自动按课题生成）' },
        lesson: { type: 'object', description: '完整的 Lesson JSON 对象' },
        note: { type: 'string', description: '本次版本说明' },
        prompt: { type: 'string', description: '触发本次生成的老师指令（可选）' },
        source: { type: 'string', description: '来源标记，默认 codex-generate' },
        baseVersion: { type: 'integer', description: '基于的版本号（可选，用于冲突检测）' },
      },
      required: ['lesson'],
    },
  },
  {
    name: 'lesson_update',
    description: '按稳定 ID 对现有课题执行语义局部修改（不重写整课），自动写入细粒度修改记录并生成新版本。支持 op: set_meta / set_design / upsert_process / delete_process / reorder_process / upsert_slide / update_slide / delete_slide / reorder_slides / upsert_quiz_item / delete_quiz_item。',
    inputSchema: {
      type: 'object',
      properties: {
        topicId: { type: 'string', description: '课题 ID' },
        baseVersion: { type: 'integer', description: '当前版本号（防止覆盖 Studio 中刚保存的改动）' },
        ops: {
          type: 'array',
          description: '语义修改操作列表',
          items: { type: 'object' },
        },
        reason: { type: 'string', description: '修改原因（必填，会记录在修改历史中）' },
        note: { type: 'string', description: '版本备注（可选）' },
      },
      required: ['topicId', 'baseVersion', 'ops', 'reason'],
    },
  },
  {
    name: 'lesson_list',
    description: '列出本地课题库（~/MathLessons）中已保存的全部课题，可按关键词、教材或册次筛选。',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '搜索关键词' },
        textbook: { type: 'string', description: '教材版本筛选' },
        grade: { type: 'string', description: '册次筛选' },
      },
    },
  },
  {
    name: 'lesson_history',
    description: '查看指定课题的历史版本列表（最近 5 版 + 加星版本 + 已清理版本摘要）和细粒度修改记录。',
    inputSchema: {
      type: 'object',
      properties: {
        topicId: { type: 'string', description: '课题 ID' },
        limit: { type: 'integer', description: '最多返回多少条修改记录，默认 30' },
      },
      required: ['topicId'],
    },
  },
  {
    name: 'lesson_diff',
    description: '对比同一课题的两个版本，返回教案逐项变化、教学过程变化与课件逐页增删改摘要。',
    inputSchema: {
      type: 'object',
      properties: {
        topicId: { type: 'string', description: '课题 ID' },
        versionA: { type: 'integer', description: '旧版本号' },
        versionB: { type: 'integer', description: '新版本号' },
      },
      required: ['topicId', 'versionA', 'versionB'],
    },
  },
  {
    name: 'lesson_restore',
    description: '恢复指定历史版本（整版，或局部恢复 design / 某个教学环节 process / 某页课件 slide）。恢复会另存为新版本，不覆盖历史。',
    inputSchema: {
      type: 'object',
      properties: {
        topicId: { type: 'string', description: '课题 ID' },
        version: { type: 'integer', description: '要恢复的源版本号' },
        scope: {
          type: 'object',
          description: '可选局部范围：{ kind: "all" | "design" | "process" | "slide", id?: "s6" }',
          properties: {
            kind: { type: 'string', enum: ['all', 'design', 'process', 'slide'] },
            id: { type: 'string' },
          },
        },
        note: { type: 'string', description: '恢复备注' },
      },
      required: ['topicId', 'version'],
    },
  },
  {
    name: 'lesson_pin',
    description: '给指定版本加星或取消加星（加星版本不占 5 版名额且永不自动清理），同时可更新备注。',
    inputSchema: {
      type: 'object',
      properties: {
        topicId: { type: 'string', description: '课题 ID' },
        version: { type: 'integer', description: '版本号' },
        pinned: { type: 'boolean', description: 'true 加星，false 取消加星' },
        note: { type: 'string', description: '版本备注，如"公开课终稿"' },
      },
      required: ['topicId', 'version', 'pinned'],
    },
  },
  {
    name: 'lesson_export',
    description: '导出离线单文件互动课件（html）、含原生 Word 公式的教案（docx）或打印版教案（print-html）。默认存入课题 exports/ 目录，可选复制到指定目录。',
    inputSchema: {
      type: 'object',
      properties: {
        topicId: { type: 'string', description: '课题 ID' },
        version: { type: 'integer', description: '版本号（默认最新版）' },
        format: { type: 'string', enum: ['html', 'docx', 'print-html'], description: '导出格式' },
        theme: { type: 'string', enum: ['light', 'dark'], description: '课件主题（仅 html 有效，默认 light）' },
        outputDir: { type: 'string', description: '可选：额外复制一份到指定目录（如当前工作区）' },
      },
      required: ['topicId', 'format'],
    },
  },
  {
    name: 'open_studio',
    description: '启动或复用本地 Studio 可视化工作台并在默认浏览器打开（支持教案编辑、互动课件演示、历史版本对比与恢复），返回可点击 URL。',
    inputSchema: {
      type: 'object',
      properties: {
        topicId: { type: 'string', description: '打开后自动定位的课题 ID（可选）' },
        openBrowser: { type: 'boolean', description: '是否自动拉起系统浏览器，默认 true' },
      },
    },
  },
];

export const PROMPT_DEFINITIONS = [
  {
    name: 'prep_lesson',
    description: '根据给定高中数学课题生成规范教案与互动课件',
    arguments: [
      { name: 'topic', description: '课题名称，如"函数的单调性"', required: true },
      { name: 'notes', description: '补充要求（教材/课型/时长/学情）', required: false },
    ],
  },
  {
    name: 'revise_lesson',
    description: '对已有课题进行局部修改并记录修改历史',
    arguments: [
      { name: 'topic', description: '课题名称或 ID', required: true },
      { name: 'request', description: '具体修改要求', required: true },
    ],
  },
  {
    name: 'review_history',
    description: '查看课题的历史版本与修改记录',
    arguments: [
      { name: 'topic', description: '课题名称或 ID', required: true },
    ],
  },
];

export class MathLessonMcpRuntime {
  constructor({ dataDir = resolveDefaultDataDir(), studioHandle = null } = {}) {
    this.store = new LessonStore(dataDir);
    this.studioHandle = studioHandle;
  }

  async _notify(event) {
    if (this.studioHandle) {
      this.studioHandle.broadcast(event);
      return;
    }
    await notifyRunningStudio(this.store.dataDir, event);
  }

  async callTool(name, args = {}) {
    const a = args && typeof args === 'object' ? args : {};
    switch (name) {
      case 'lesson_start': {
        const cfg = this.store.getConfig();
        const topic = String(a.topic || '').trim();
        if (!topic) throw new Error('请提供课题名称 topic');
        const textbook = a.textbook || cfg.defaultTextbook || DEFAULT_TEXTBOOK;
        const grade = a.grade || '';
        const duration = Number(a.minutes) || DEFAULT_DURATION;
        const type = a.type || '新授课';
        const variant = a.variant || '';

        // 1. Check existing saved topic
        const existingId = this.store.findTopicId(topic, a.textbook || '', grade, variant);
        if (existingId) {
          const cur = this.store.getLesson(existingId);
          return {
            status: 'existing',
            topicId: existingId,
            currentVersion: cur.version,
            message: `本地课题库已存在《${cur.lesson.topic}》（当前 v${cur.version}）。如需调整请使用 lesson_update。`,
            lesson: cur.lesson,
          };
        }

        // 2. Check curated built-in lessons
        const matched = matchBuiltinLesson(topic);
        if (matched) {
          const lesson = {
            ...matched.lesson,
            textbook: a.textbook || matched.lesson.textbook,
            grade: a.grade || matched.lesson.grade,
            duration: a.minutes ? duration : matched.lesson.duration,
            type: a.type || matched.lesson.type,
            variant,
            notes: a.notes || matched.lesson.notes || '',
          };
          const topicId = slugifyTopic(lesson.topic, lesson.textbook, lesson.grade, variant);
          const saved = this.store.saveVersion(topicId, lesson, {
            source: 'builtin',
            actor: '精品课例库',
            note: `命中内置精品课例《${lesson.topic}》`,
            prompt: a.notes || '',
          });
          await this._notify({ type: 'topic_updated', topicId: saved.topicId, version: saved.version });
          return {
            status: 'builtin_loaded',
            topicId: saved.topicId,
            currentVersion: saved.version,
            message: `已命中内置精品课例《${lesson.topic}》并存入课题库（v${saved.version}）。若老师有补充要求（如"${a.notes || '无'}"），可继续用 lesson_update 定制，或直接调用 open_studio 展示。`,
            lesson: saved.lesson,
          };
        }

        // 3. Return skeleton + instructions
        const skeleton = createLessonSkeleton({
          topic,
          textbook,
          grade: grade || '必修第一册',
          chapter: a.chapter || '',
          type,
          duration,
          notes: a.notes || '',
        });
        const topicId = slugifyTopic(skeleton.topic, skeleton.textbook, skeleton.grade, variant);
        return {
          status: 'skeleton',
          topicId,
          message: `未命中已有课题或精品库，已生成《${topic}》标准骨架。请按 math-lesson 技能规范补全教案与 8–10 页互动课件，调用 lesson_validate 至零错误后再调用 lesson_save。`,
          skeleton,
        };
      }

      case 'lesson_get': {
        const res = this.store.getLesson(a.topicId, a.version ?? null, { preferDraft: Boolean(a.preferDraft) });
        return {
          topicId: res.topicId,
          version: res.version,
          isDraft: res.isDraft,
          lesson: res.lesson,
        };
      }

      case 'lesson_validate': {
        return validateLesson(a.lesson);
      }

      case 'lesson_save': {
        const check = validateLesson(a.lesson);
        if (!check.ok) {
          return {
            saved: false,
            error: '质量校验未通过，请先修复 errors 后再保存',
            validation: check,
          };
        }
        const saved = this.store.saveVersion(a.topicId || null, a.lesson, {
          source: a.source || 'codex-generate',
          actor: 'Codex',
          note: a.note || '保存课程版本',
          prompt: a.prompt || '',
          reason: a.note || '',
          baseVersion: a.baseVersion ?? null,
        });
        await this._notify({ type: 'topic_updated', topicId: saved.topicId, version: saved.version });
        return {
          saved: true,
          topicId: saved.topicId,
          version: saved.version,
          summary: saved.summary,
          retainedCount: saved.retainedCount,
          prunedVersions: saved.prunedVersions,
          warnings: check.warnings,
          metrics: check.metrics,
        };
      }

      case 'lesson_update': {
        if (!a.reason || !String(a.reason).trim()) {
          throw new Error('lesson_update 必须填写修改原因 reason');
        }
        const saved = this.store.updateLesson(a.topicId, a.baseVersion, a.ops, {
          reason: String(a.reason).trim(),
          note: a.note || String(a.reason).trim(),
          actor: 'Codex',
          source: 'codex-update',
        });
        const check = validateLesson(saved.lesson);
        await this._notify({ type: 'topic_updated', topicId: saved.topicId, version: saved.version });
        return {
          updated: true,
          topicId: saved.topicId,
          version: saved.version,
          summary: saved.summary,
          prunedVersions: saved.prunedVersions,
          validation: check,
        };
      }

      case 'lesson_list': {
        return {
          dataDir: this.store.dataDir,
          topics: this.store.listTopics({ query: a.query, textbook: a.textbook, grade: a.grade }),
        };
      }

      case 'lesson_history': {
        return this.store.getHistory(a.topicId, { limit: a.limit || 30 });
      }

      case 'lesson_diff': {
        return this.store.diffVersions(a.topicId, a.versionA, a.versionB);
      }

      case 'lesson_restore': {
        const saved = this.store.restoreVersion(a.topicId, a.version, a.scope || null, {
          actor: 'Codex',
          note: a.note || '',
        });
        await this._notify({ type: 'topic_updated', topicId: saved.topicId, version: saved.version });
        return {
          restored: true,
          topicId: saved.topicId,
          newVersion: saved.version,
          summary: saved.summary,
        };
      }

      case 'lesson_pin': {
        const info = this.store.pinVersion(a.topicId, a.version, {
          pinned: Boolean(a.pinned),
          note: a.note,
        });
        await this._notify({ type: 'topic_updated', topicId: a.topicId });
        return { ok: true, versionInfo: info };
      }

      case 'lesson_export': {
        const data = this.store.getLesson(a.topicId, a.version ?? null);
        const exportsDir = this.store.getExportsDir(a.topicId);
        const safeName = data.lesson.topic.replace(/[<>:"/\\|?*]/g, '');
        let outPath = '';
        if (a.format === 'html') {
          const annotations = this.store.getAnnotations(a.topicId, data.version);
          const html = buildStandaloneSlideHtml(data.lesson, {
            theme: a.theme || this.store.getConfig().theme || 'light',
            annotations,
          });
          outPath = path.join(exportsDir, `${safeName}-v${data.version}-课件.html`);
          fs.writeFileSync(outPath, html, 'utf8');
        } else if (a.format === 'docx') {
          const buf = buildLessonDocxBuffer(data.lesson);
          outPath = path.join(exportsDir, `${safeName}-v${data.version}-教案.docx`);
          fs.writeFileSync(outPath, buf);
        } else if (a.format === 'print-html') {
          const html = buildPrintableLessonHtml(data.lesson);
          outPath = path.join(exportsDir, `${safeName}-v${data.version}-教案打印版.html`);
          fs.writeFileSync(outPath, html, 'utf8');
        } else {
          throw new Error(`不支持的导出格式 "${a.format}"`);
        }

        let copiedTo = null;
        if (a.outputDir) {
          fs.mkdirSync(a.outputDir, { recursive: true });
          copiedTo = path.join(path.resolve(a.outputDir), path.basename(outPath));
          fs.copyFileSync(outPath, copiedTo);
        }

        const sizeKB = Math.round((fs.statSync(outPath).size / 1024) * 10) / 10;
        return {
          exported: true,
          format: a.format,
          version: data.version,
          filePath: outPath,
          copiedTo,
          sizeKB,
        };
      }

      case 'open_studio': {
        const res = await ensureStudioServer(this.store, {
          topicId: a.topicId || '',
          open: a.openBrowser !== false,
        });
        if (res.handle) this.studioHandle = res.handle;
        return {
          opened: true,
          reused: res.reused,
          url: res.url,
          port: res.port,
          message: `本地 Studio 已就绪：${res.url}`,
        };
      }

      default:
        throw new Error(`未知工具 "${name}"`);
    }
  }

  async handleMessage(msg) {
    if (!msg || typeof msg !== 'object') return null;
    const { id, method, params } = msg;

    // Notifications have no id
    if (id === undefined || id === null) {
      return null;
    }

    const ok = (result) => ({ jsonrpc: '2.0', id, result });
    const err = (code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });

    try {
      switch (method) {
        case 'initialize': {
          const clientVersion = params?.protocolVersion || '2025-03-26';
          return ok({
            protocolVersion: clientVersion,
            capabilities: {
              tools: { listChanged: false },
              resources: { listChanged: false },
              prompts: { listChanged: false },
            },
            serverInfo: SERVER_INFO,
          });
        }
        case 'ping':
          return ok({});
        case 'tools/list':
          return ok({ tools: TOOL_DEFINITIONS });
        case 'tools/call': {
          const toolName = params?.name;
          const toolArgs = params?.arguments || {};
          try {
            const payload = await this.callTool(toolName, toolArgs);
            return ok({
              content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
              structuredContent: payload,
              isError: false,
            });
          } catch (toolErr) {
            const message = toolErr instanceof Error ? toolErr.message : String(toolErr);
            return ok({
              content: [{ type: 'text', text: JSON.stringify({ error: message }, null, 2) }],
              isError: true,
            });
          }
        }
        case 'resources/list':
          return ok({
            resources: [
              {
                uri: 'mathlesson://schema',
                name: 'Lesson JSON Schema Reference',
                mimeType: 'text/markdown',
                description: '高中数学教案与互动课件完整 JSON Schema 说明',
              },
              {
                uri: 'mathlesson://topics',
                name: 'Local Topics Index',
                mimeType: 'application/json',
                description: '本地 ~/MathLessons 课题列表',
              },
            ],
          });
        case 'resources/read': {
          const uri = params?.uri;
          if (uri === 'mathlesson://schema') {
            const text = fs.existsSync(SCHEMA_DOC_PATH)
              ? fs.readFileSync(SCHEMA_DOC_PATH, 'utf8')
              : '# Schema Reference\n请查阅 skills/math-lesson/references/schema.md';
            return ok({ contents: [{ uri, mimeType: 'text/markdown', text }] });
          }
          if (uri === 'mathlesson://topics') {
            return ok({
              contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(this.store.listTopics(), null, 2) }],
            });
          }
          return err(-32602, `未知资源 URI: ${uri}`);
        }
        case 'prompts/list':
          return ok({ prompts: PROMPT_DEFINITIONS });
        case 'prompts/get': {
          const pName = params?.name;
          const pArgs = params?.arguments || {};
          if (pName === 'prep_lesson') {
            return ok({
              description: '备课工作流提示词',
              messages: [
                {
                  role: 'user',
                  content: {
                    type: 'text',
                    text: `请为高中数学课题《${pArgs.topic || ''}》编写人教A版（2024）规范教学设计与互动课件。补充要求：${pArgs.notes || '45分钟新授课，注重直观探究与即时练习'}。请严格依次调用 lesson_start → lesson_validate（直至零错误）→ lesson_save → open_studio。`,
                  },
                },
              ],
            });
          }
          if (pName === 'revise_lesson') {
            return ok({
              description: '局部修改提示词',
              messages: [
                {
                  role: 'user',
                  content: {
                    type: 'text',
                    text: `请先调用 lesson_list / lesson_get 读取课题《${pArgs.topic || ''}》最新版本，再使用 lesson_update 按稳定 ID 进行局部修改（写明修改原因），修改要求：${pArgs.request || ''}。`,
                  },
                },
              ],
            });
          }
          if (pName === 'review_history') {
            return ok({
              description: '查看历史提示词',
              messages: [
                {
                  role: 'user',
                  content: {
                    type: 'text',
                    text: `请调用 lesson_list 和 lesson_history 展示课题《${pArgs.topic || ''}》的最近 5 个版本、加星版本以及细粒度修改记录。`,
                  },
                },
              ],
            });
          }
          return err(-32602, `未知 Prompt: ${pName}`);
        }
        default:
          return err(-32601, `Method not found: ${method}`);
      }
    } catch (e) {
      return err(-32603, e instanceof Error ? e.message : String(e));
    }
  }
}

/** Run stdio transport supporting newline-delimited JSON and Content-Length framing. */
export function runMcpStdioServer({ dataDir = resolveDefaultDataDir() } = {}) {
  const runtime = new MathLessonMcpRuntime({ dataDir });
  let buffer = Buffer.alloc(0);
  let useContentLengthOut = false;

  const writeResponse = (resp) => {
    if (!resp) return;
    const json = JSON.stringify(resp);
    if (useContentLengthOut) {
      const len = Buffer.byteLength(json, 'utf8');
      process.stdout.write(`Content-Length: ${len}\r\n\r\n${json}`);
    } else {
      process.stdout.write(json + '\n');
    }
  };

  const dispatch = (rawText) => {
    const trimmed = rawText.trim();
    if (!trimmed) return;
    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch (e) {
      process.stderr.write(`[math-lesson-studio] JSON parse error: ${e.message}\n`);
      return;
    }
    Promise.resolve(runtime.handleMessage(parsed))
      .then((resp) => writeResponse(resp))
      .catch((e) => process.stderr.write(`[math-lesson-studio] handler error: ${e.message}\n`));
  };

  const processBuffer = () => {
    while (buffer.length > 0) {
      // Detect Content-Length header framing
      const headStr = buffer.slice(0, 64).toString('utf8');
      if (/^Content-Length:/i.test(headStr)) {
        const sepIdx = buffer.indexOf('\r\n\r\n');
        if (sepIdx < 0) return;
        const header = buffer.slice(0, sepIdx).toString('utf8');
        const m = header.match(/Content-Length:\s*(\d+)/i);
        if (!m) { buffer = buffer.slice(sepIdx + 4); continue; }
        const len = Number(m[1]);
        const total = sepIdx + 4 + len;
        if (buffer.length < total) return;
        useContentLengthOut = true;
        const body = buffer.slice(sepIdx + 4, total).toString('utf8');
        buffer = buffer.slice(total);
        dispatch(body);
        continue;
      }

      // Standard MCP stdio newline-delimited JSON
      const nlIdx = buffer.indexOf(0x0a);
      if (nlIdx < 0) return;
      const line = buffer.slice(0, nlIdx).toString('utf8');
      buffer = buffer.slice(nlIdx + 1);
      dispatch(line);
    }
  };

  process.stdin.on('data', (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    processBuffer();
  });

  process.stdin.on('end', async () => {
    if (runtime.studioHandle) {
      await runtime.studioHandle.close();
    }
    process.exit(0);
  });

  process.on('SIGINT', async () => {
    if (runtime.studioHandle) await runtime.studioHandle.close();
    process.exit(0);
  });

  return runtime;
}
