/**
 * Cross-agent installer / uninstaller / doctor (zero external dependencies).
 * Supports GitHub-cloned local repo OR installed home copy (%USERPROFILE%\.math-lesson-studio).
 * Targets: codex (default, Windows Desktop & CLI), antigravity, claude, cursor, all.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { listBuiltinLessons } from '../core/builtin-lessons.mjs';
import { validateLesson } from '../core/validator.mjs';
import { LessonStore, resolveDefaultDataDir } from '../core/store.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, '../..');

const AGENTS_START = '<!-- math-lesson-studio:start -->';
const AGENTS_END = '<!-- math-lesson-studio:end -->';
const AGENTS_SNIPPET = `${AGENTS_START}
## 数学备课工坊（mathlesson MCP）
当用户要求编写或修改高中数学教学设计、互动课件，或查看课题历史版本时，请优先阅读 \`math-lesson\` 技能并调用 \`mathlesson\` MCP 服务：
1. 备课先听完整思路，调用 \`lesson_start\`，原文放入 \`outline\`。教师主线优先，只在必要时提 1–3 个有原因和建议的问题，要求照做时不追问。核对分镜，\`lesson_validate\` 通过后新课 \`lesson_save\`，最后 \`open_studio\`。
2. 修改：先 \`lesson_get\` 获取最新版本号与稳定 ID，再使用 \`lesson_update\` 语义局部修改并写明 \`reason\`。
3. 历史/导出：使用 \`lesson_history\`、\`lesson_diff\`、\`lesson_restore\`、\`lesson_pin\`、\`lesson_export\`。
${AGENTS_END}`;

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function copyDirRecursive(src, dest) {
  ensureDir(dest);
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDirRecursive(s, d);
    else fs.copyFileSync(s, d);
  }
}

function tomlString(str) {
  return JSON.stringify(String(str));
}

/** Idempotently insert or replace [mcp_servers.mathlesson] in Codex config.toml. */
export function upsertCodexToml(existingText, { nodeBin, cliPath, dataDir }) {
  const block = [
    '[mcp_servers.mathlesson]',
    `command = ${tomlString(nodeBin)}`,
    `args = [${tomlString(cliPath)}, "mcp", "--data-dir", ${tomlString(dataDir)}]`,
    'startup_timeout_sec = 30',
    'tool_timeout_sec = 120',
  ].join('\n');

  const text = String(existingText || '');
  const re = /(?:^|\r?\n)\[mcp_servers\.mathlesson\][\s\S]*?(?=\r?\n\[|\s*$)/;
  if (re.test(text)) {
    return text.replace(re, (m) => (m.startsWith('\n') || m.startsWith('\r') ? '\n' : '') + block).trimEnd() + '\n';
  }
  return (text.trimEnd() ? text.trimEnd() + '\n\n' : '') + block + '\n';
}

export function removeCodexToml(existingText) {
  const text = String(existingText || '');
  const re = /(?:^|\r?\n)\[mcp_servers\.mathlesson\][\s\S]*?(?=\r?\n\[|\s*$)/;
  return text.replace(re, '').replace(/\n{3,}/g, '\n\n').trim() + (text.trim() ? '\n' : '');
}

function readJsonObj(filePath) {
  try {
    if (!fs.existsSync(filePath)) return {};
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return {};
  }
}

function writeJsonObj(filePath, obj) {
  ensureDir(path.dirname(filePath));
  fs.writeFileSync(filePath, JSON.stringify(obj, null, 2) + '\n', 'utf8');
}

function upsertAgentsMd(filePath) {
  const cur = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : '';
  const re = new RegExp(`${AGENTS_START}[\\s\\S]*?${AGENTS_END}`, 'm');
  const next = re.test(cur)
    ? cur.replace(re, AGENTS_SNIPPET)
    : (cur.trimEnd() ? cur.trimEnd() + '\n\n' : '') + AGENTS_SNIPPET + '\n';
  ensureDir(path.dirname(filePath));
  fs.writeFileSync(filePath, next, 'utf8');
}

function removeAgentsMd(filePath) {
  if (!fs.existsSync(filePath)) return;
  const cur = fs.readFileSync(filePath, 'utf8');
  const re = new RegExp(`\\r?\\n?${AGENTS_START}[\\s\\S]*?${AGENTS_END}\\r?\\n?`, 'm');
  const next = cur.replace(re, '\n').trim();
  fs.writeFileSync(filePath, next ? next + '\n' : '', 'utf8');
}

/** Optional: copy runtime files into ~/.math-lesson-studio so moving/deleting the clone never breaks MCP. */
export function copyRuntimeToHome(homeDir) {
  const installDir = path.join(homeDir, '.math-lesson-studio');
  ensureDir(installDir);
  const dirsToCopy = ['bin', 'src', 'skills', 'lessons', 'adapters', 'assets'];
  const filesToCopy = ['package.json', 'plugin.json', 'mcp_config.json', 'LICENSE', 'README.md'];
  for (const d of dirsToCopy) {
    const src = path.join(REPO_ROOT, d);
    if (fs.existsSync(src)) copyDirRecursive(src, path.join(installDir, d));
  }
  const katexSrc = path.join(REPO_ROOT, 'vendor', 'katex');
  if (fs.existsSync(katexSrc)) copyDirRecursive(katexSrc, path.join(installDir, 'vendor', 'katex'));
  for (const f of filesToCopy) {
    const src = path.join(REPO_ROOT, f);
    if (fs.existsSync(src)) fs.copyFileSync(src, path.join(installDir, f));
  }
  return installDir;
}

export function installForTarget({
  target = 'codex',
  homeDir = os.homedir(),
  dataDir = null,
  copyToHome = false,
  appendAgentsMd = false,
  nodeBin = process.execPath,
} = {}) {
  let resolvedDataDir = dataDir ? path.resolve(dataDir) : path.join(homeDir, 'MathLessons');
  if (
    !dataDir &&
    fs.existsSync(path.join(resolvedDataDir, 'package.json')) &&
    fs.existsSync(path.join(resolvedDataDir, 'bin', 'math-lesson-studio.mjs'))
  ) {
    resolvedDataDir = path.join(homeDir, 'MathLessonsData');
  }
  ensureDir(resolvedDataDir);

  const runtimeRoot = copyToHome ? copyRuntimeToHome(homeDir) : REPO_ROOT;
  const cliPath = path.join(runtimeRoot, 'bin', 'math-lesson-studio.mjs');
  const targets = target === 'all' ? ['codex', 'antigravity', 'claude', 'cursor'] : [target];
  const actions = [];

  for (const t of targets) {
    if (t === 'codex') {
      const codexDir = path.join(homeDir, '.codex');
      ensureDir(codexDir);

      // 1. config.toml
      const cfgPath = path.join(codexDir, 'config.toml');
      const curToml = fs.existsSync(cfgPath) ? fs.readFileSync(cfgPath, 'utf8') : '';
      const nextToml = upsertCodexToml(curToml, { nodeBin, cliPath, dataDir: resolvedDataDir });
      fs.writeFileSync(cfgPath, nextToml, 'utf8');
      actions.push(`已注册 Codex MCP 服务：${cfgPath}`);

      // 2. Skill -> ~/.codex/skills/math-lesson
      const skillDest = path.join(codexDir, 'skills', 'math-lesson');
      copyDirRecursive(path.join(runtimeRoot, 'skills', 'math-lesson'), skillDest);
      actions.push(`已安装 Codex Skill：${skillDest}`);

      // 3. Prompts -> ~/.codex/prompts/
      const promptsSrc = path.join(runtimeRoot, 'adapters', 'codex', 'prompts');
      if (fs.existsSync(promptsSrc)) {
        const promptsDest = path.join(codexDir, 'prompts');
        copyDirRecursive(promptsSrc, promptsDest);
        actions.push(`已安装 Codex 快捷指令：${promptsDest}`);
      }

      // 4. Optional AGENTS.md fallback
      if (appendAgentsMd) {
        const agentsPath = path.join(codexDir, 'AGENTS.md');
        upsertAgentsMd(agentsPath);
        actions.push(`已更新 Codex AGENTS.md：${agentsPath}`);
      }
    } else if (t === 'antigravity') {
      const pluginDir = path.join(homeDir, '.gemini', 'config', 'plugins', 'math-lesson-studio');
      ensureDir(pluginDir);
      fs.copyFileSync(path.join(runtimeRoot, 'plugin.json'), path.join(pluginDir, 'plugin.json'));
      if (fs.existsSync(path.join(runtimeRoot, 'assets'))) {
        copyDirRecursive(path.join(runtimeRoot, 'assets'), path.join(pluginDir, 'assets'));
      }
      copyDirRecursive(path.join(runtimeRoot, 'skills', 'math-lesson'), path.join(pluginDir, 'skills', 'math-lesson'));
      writeJsonObj(path.join(pluginDir, 'mcp_config.json'), {
        mcpServers: {
          mathlesson: {
            command: nodeBin,
            args: [cliPath, 'mcp', '--data-dir', resolvedDataDir],
          },
        },
      });
      actions.push(`已安装 Antigravity 插件：${pluginDir}`);
    } else if (t === 'claude') {
      const claudeJson = path.join(homeDir, '.claude.json');
      const cfg = readJsonObj(claudeJson);
      cfg.mcpServers = cfg.mcpServers || {};
      cfg.mcpServers.mathlesson = {
        command: nodeBin,
        args: [cliPath, 'mcp', '--data-dir', resolvedDataDir],
      };
      writeJsonObj(claudeJson, cfg);
      const skillDest = path.join(homeDir, '.claude', 'skills', 'math-lesson');
      copyDirRecursive(path.join(runtimeRoot, 'skills', 'math-lesson'), skillDest);
      actions.push(`已注册 Claude Code MCP 与 Skill：${claudeJson}`);
    } else if (t === 'cursor') {
      const cursorMcp = path.join(homeDir, '.cursor', 'mcp.json');
      const cfg = readJsonObj(cursorMcp);
      cfg.mcpServers = cfg.mcpServers || {};
      cfg.mcpServers.mathlesson = {
        command: nodeBin,
        args: [cliPath, 'mcp', '--data-dir', resolvedDataDir],
      };
      writeJsonObj(cursorMcp, cfg);
      const skillDest = path.join(homeDir, '.cursor', 'skills', 'math-lesson');
      copyDirRecursive(path.join(runtimeRoot, 'skills', 'math-lesson'), skillDest);
      actions.push(`已注册 Cursor MCP 与 Skill：${cursorMcp}`);
    } else {
      throw new Error(`不支持的目标宿主 "${t}"，可选：codex / antigravity / claude / cursor / all`);
    }
  }

  return { ok: true, runtimeRoot, cliPath, dataDir: resolvedDataDir, actions };
}

export function uninstallForTarget({ target = 'codex', homeDir = os.homedir() } = {}) {
  const targets = target === 'all' ? ['codex', 'antigravity', 'claude', 'cursor'] : [target];
  const actions = [];

  for (const t of targets) {
    if (t === 'codex') {
      const codexDir = path.join(homeDir, '.codex');
      const cfgPath = path.join(codexDir, 'config.toml');
      if (fs.existsSync(cfgPath)) {
        const next = removeCodexToml(fs.readFileSync(cfgPath, 'utf8'));
        fs.writeFileSync(cfgPath, next, 'utf8');
        actions.push(`已从 ${cfgPath} 移除 mathlesson`);
      }
      const skillDir = path.join(codexDir, 'skills', 'math-lesson');
      if (fs.existsSync(skillDir)) {
        fs.rmSync(skillDir, { recursive: true, force: true });
        actions.push(`已删除 Skill：${skillDir}`);
      }
      for (const p of ['math-prep.md', 'math-revise.md', 'math-history.md']) {
        const pf = path.join(codexDir, 'prompts', p);
        if (fs.existsSync(pf)) fs.unlinkSync(pf);
      }
      removeAgentsMd(path.join(codexDir, 'AGENTS.md'));
    } else if (t === 'antigravity') {
      const pluginDir = path.join(homeDir, '.gemini', 'config', 'plugins', 'math-lesson-studio');
      if (fs.existsSync(pluginDir)) {
        fs.rmSync(pluginDir, { recursive: true, force: true });
        actions.push(`已删除 Antigravity 插件：${pluginDir}`);
      }
    } else if (t === 'claude') {
      const claudeJson = path.join(homeDir, '.claude.json');
      if (fs.existsSync(claudeJson)) {
        const cfg = readJsonObj(claudeJson);
        if (cfg.mcpServers) delete cfg.mcpServers.mathlesson;
        writeJsonObj(claudeJson, cfg);
        actions.push(`已从 ${claudeJson} 移除 mathlesson`);
      }
      const skillDir = path.join(homeDir, '.claude', 'skills', 'math-lesson');
      if (fs.existsSync(skillDir)) fs.rmSync(skillDir, { recursive: true, force: true });
    } else if (t === 'cursor') {
      const cursorMcp = path.join(homeDir, '.cursor', 'mcp.json');
      if (fs.existsSync(cursorMcp)) {
        const cfg = readJsonObj(cursorMcp);
        if (cfg.mcpServers) delete cfg.mcpServers.mathlesson;
        writeJsonObj(cursorMcp, cfg);
        actions.push(`已从 ${cursorMcp} 移除 mathlesson`);
      }
      const skillDir = path.join(homeDir, '.cursor', 'skills', 'math-lesson');
      if (fs.existsSync(skillDir)) fs.rmSync(skillDir, { recursive: true, force: true });
    }
  }

  return { ok: true, actions, note: '课题数据目录 ~/MathLessons 已完整保留，未被删除。' };
}

export function runDoctor({ homeDir = os.homedir(), dataDir = resolveDefaultDataDir() } = {}) {
  const checks = [];

  // 1. Node version
  const major = Number(process.versions.node.split('.')[0]);
  checks.push({
    name: 'Node.js 版本 (>= 18)',
    ok: major >= 18,
    detail: `v${process.versions.node}`,
  });

  // 2. Data dir writeability
  let dataOk = false;
  let dataDetail = dataDir;
  try {
    const store = new LessonStore(dataDir);
    const probe = path.join(store.dataDir, '.doctor-probe');
    fs.writeFileSync(probe, 'ok');
    fs.unlinkSync(probe);
    dataOk = true;
    dataDetail = `${store.dataDir}（可读写，已有 ${store.listTopics().length} 个课题）`;
  } catch (e) {
    dataDetail = `不可写：${e.message}`;
  }
  checks.push({ name: '课题库目录', ok: dataOk, detail: dataDetail });

  // 3. Built-in lessons validation
  const builtins = listBuiltinLessons();
  const failed = builtins.filter((b) => !validateLesson(b.lesson).ok);
  checks.push({
    name: '内置精品课例自检',
    ok: builtins.length >= 5 && failed.length === 0,
    detail: `${builtins.length} 个课例，${failed.length} 个未通过`,
  });

  // 4. Optional offline KaTeX check
  const hasKatex = fs.existsSync(path.join(REPO_ROOT, 'vendor', 'katex', 'katex.min.js'));
  checks.push({
    name: '离线 KaTeX 资源（可选）',
    ok: true,
    detail: hasKatex ? '已内置 vendor/katex（断网全渲染）' : '未下载（联网自动用 CDN，断网降级内置公式渲染；运行 npm run vendor:katex 可本地内置）',
  });

  // 5. Codex registration status
  const codexToml = path.join(homeDir, '.codex', 'config.toml');
  const codexRegistered = fs.existsSync(codexToml) && fs.readFileSync(codexToml, 'utf8').includes('[mcp_servers.mathlesson]');
  const codexSkill = fs.existsSync(path.join(homeDir, '.codex', 'skills', 'math-lesson', 'SKILL.md'));
  checks.push({
    name: 'Codex 桌面版/CLI 配置',
    ok: codexRegistered && codexSkill,
    detail: codexRegistered
      ? `MCP 已注册，Skill ${codexSkill ? '已安装' : '未安装'}`
      : '尚未注册（运行 node bin/math-lesson-studio.mjs install --target codex）',
  });

  return { ok: checks.slice(0, 3).every((c) => c.ok), checks };
}
