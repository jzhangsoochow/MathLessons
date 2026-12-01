#!/usr/bin/env node
/**
 * Math Lesson Studio CLI
 * Usage:
 *   node bin/math-lesson-studio.mjs mcp [--data-dir <dir>]
 *   node bin/math-lesson-studio.mjs studio [--data-dir <dir>] [--port <port>] [--no-open]
 *   node bin/math-lesson-studio.mjs install [--target codex|antigravity|claude|cursor|all] [--data-dir <dir>] [--copy-to-home] [--append-agents-md]
 *   node bin/math-lesson-studio.mjs uninstall [--target codex|antigravity|claude|cursor|all]
 *   node bin/math-lesson-studio.mjs doctor [--data-dir <dir>]
 *   node bin/math-lesson-studio.mjs export <topicId> --format html|docx|print-html [--out <dir>] [--data-dir <dir>]
 */

import fs from 'node:fs';
import path from 'node:path';
import { LessonStore, resolveDefaultDataDir } from '../src/core/store.mjs';
import { runMcpStdioServer } from '../src/server/mcp-server.mjs';
import { ensureStudioServer, openInBrowser, startStudioServer } from '../src/server/studio-server.mjs';
import { installForTarget, runDoctor, uninstallForTarget } from '../src/installer/install.mjs';
import { buildPrintableLessonHtml, buildStandaloneSlideHtml } from '../src/exporters/html-exporter.mjs';
import { buildLessonDocxBuffer } from '../src/exporters/docx-exporter.mjs';

function parseArgs(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const eq = a.indexOf('=');
      if (eq >= 0) {
        flags[a.slice(2, eq)] = a.slice(eq + 1);
      } else {
        const key = a.slice(2);
        const next = argv[i + 1];
        if (next && !next.startsWith('--')) {
          flags[key] = next;
          i++;
        } else {
          flags[key] = true;
        }
      }
    } else {
      positional.push(a);
    }
  }
  return { cmd: positional[0] || 'help', rest: positional.slice(1), flags };
}

function printHelp() {
  console.log(`数学备课工坊（Math Lesson Studio）v0.1.0
高中数学教学设计与互动课件插件（GitHub 分发 · 零依赖）

用法：
  node bin/math-lesson-studio.mjs mcp [--data-dir <dir>]
      启动 MCP stdio 服务（供 Codex / Antigravity / Claude Code / Cursor 调用）

  node bin/math-lesson-studio.mjs studio [--data-dir <dir>] [--port <n>] [--no-open]
      独立启动本地 Studio 可视化工作台

  node bin/math-lesson-studio.mjs install [--target codex|antigravity|claude|cursor|all] [--data-dir <dir>] [--copy-to-home] [--append-agents-md]
      一键注册 MCP 服务、安装 Skill 与快捷指令

  node bin/math-lesson-studio.mjs uninstall [--target codex|antigravity|claude|cursor|all]
      卸载配置与 Skill（保留 ~/MathLessons 课题数据）

  node bin/math-lesson-studio.mjs doctor [--data-dir <dir>]
      检查运行环境、精品课例与 Codex 注册状态

  node bin/math-lesson-studio.mjs export <topicId> --format html|docx|print-html [--out <dir>]
      导出离线单文件课件 HTML 或 Word 教案`);
}

async function main() {
  const { cmd, rest, flags } = parseArgs(process.argv.slice(2));
  const dataDir = flags['data-dir'] ? path.resolve(flags['data-dir']) : resolveDefaultDataDir();

  if (cmd === 'help' || cmd === '--help' || cmd === '-h') {
    printHelp();
    return;
  }

  if (cmd === 'mcp') {
    runMcpStdioServer({ dataDir });
    return;
  }

  if (cmd === 'studio') {
    const store = new LessonStore(dataDir);
    const port = flags.port ? Number(flags.port) : 0;
    const shouldOpen = !flags['no-open'];
    if (port > 0) {
      const handle = await startStudioServer(store, { port });
      const url = handle.url(flags.topic || '');
      console.log(`Studio 已启动：${url}`);
      console.log(`课题库目录：${store.dataDir}`);
      if (shouldOpen) openInBrowser(url);
      process.on('SIGINT', async () => { await handle.close(); process.exit(0); });
    } else {
      const res = await ensureStudioServer(store, { topicId: flags.topic || '', open: shouldOpen });
      console.log(`Studio ${res.reused ? '已复用' : '已启动'}：${res.url}`);
      console.log(`课题库目录：${store.dataDir}`);
      if (!res.reused) {
        console.log('按 Ctrl+C 停止本地 Studio 服务。');
        process.on('SIGINT', async () => { await res.handle.close(); process.exit(0); });
      }
    }
    return;
  }

  if (cmd === 'install') {
    const res = installForTarget({
      target: flags.target || 'codex',
      dataDir: flags['data-dir'] || null,
      copyToHome: Boolean(flags['copy-to-home']),
      appendAgentsMd: Boolean(flags['append-agents-md']),
    });
    console.log('✅ 安装完成：');
    res.actions.forEach((a) => console.log(`  - ${a}`));
    console.log(`  - 课题库目录：${res.dataDir}`);
    console.log('\n请重启 Codex 桌面版（或其他目标 Agent），然后输入"帮我备一节《函数的单调性》"试试！');
    return;
  }

  if (cmd === 'uninstall') {
    const res = uninstallForTarget({ target: flags.target || 'codex' });
    console.log('✅ 已卸载：');
    res.actions.forEach((a) => console.log(`  - ${a}`));
    console.log(`ℹ️  ${res.note}`);
    return;
  }

  if (cmd === 'doctor') {
    const res = runDoctor({ dataDir });
    console.log('数学备课工坊 · 环境自检\n');
    for (const c of res.checks) {
      console.log(`${c.ok ? '✅' : '⚠️'} ${c.name}：${c.detail}`);
    }
    process.exitCode = res.ok ? 0 : 1;
    return;
  }

  if (cmd === 'export') {
    const topicId = rest[0];
    const format = flags.format || 'html';
    if (!topicId) throw new Error('请指定 topicId，例如 export 人教A版-必修第一册-函数的单调性 --format html');
    const store = new LessonStore(dataDir);
    const data = store.getLesson(topicId, flags.version ? Number(flags.version) : null);
    const outDir = flags.out ? path.resolve(flags.out) : store.getExportsDir(topicId);
    fs.mkdirSync(outDir, { recursive: true });
    const safeName = data.lesson.topic.replace(/[<>:"/\\|?*]/g, '');
    let outPath = '';
    if (format === 'html') {
      outPath = path.join(outDir, `${safeName}-v${data.version}-课件.html`);
      fs.writeFileSync(
        outPath,
        buildStandaloneSlideHtml(data.lesson, {
          theme: flags.theme || 'light',
          palette: flags.palette || 'obsidian',
          accent: flags.accent || 'auto',
        }),
        'utf8'
      );
    } else if (format === 'docx') {
      outPath = path.join(outDir, `${safeName}-v${data.version}-教案.docx`);
      fs.writeFileSync(outPath, buildLessonDocxBuffer(data.lesson));
    } else if (format === 'print-html') {
      outPath = path.join(outDir, `${safeName}-v${data.version}-教案打印版.html`);
      fs.writeFileSync(outPath, buildPrintableLessonHtml(data.lesson), 'utf8');
    } else {
      throw new Error(`不支持的格式：${format}`);
    }
    console.log(`✅ 已导出：${outPath}`);
    return;
  }

  console.error(`未知命令 "${cmd}"`);
  printHelp();
  process.exitCode = 1;
}

main().catch((err) => {
  console.error(`❌ ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
