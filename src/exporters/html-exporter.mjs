/**
 * Single-file offline HTML slide exporter + A4 printable lesson plan exporter.
 * Zero external runtime dependencies; automatically embeds vendor/katex/ (.woff2 only) when present.
 */

import { studentCopy, teachingAppendix } from './classroom-materials.mjs';
import { playerScript, playerStyles } from '../player/bundle.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../..');
const VENDOR_KATEX_DIR = path.join(REPO_ROOT, 'vendor/katex');

function escHtml(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function safeJsonForScript(obj) {
  return JSON.stringify(obj)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/** Inline vendor/katex (JS + CSS with ONLY .woff2 fonts base64-encoded for ~350KB footprint). */
function loadVendoredKatex() {
  const jsPath = path.join(VENDOR_KATEX_DIR, 'katex.min.js');
  const cssPath = path.join(VENDOR_KATEX_DIR, 'katex.min.css');
  if (!fs.existsSync(jsPath) || !fs.existsSync(cssPath)) return null;

  const js = fs.readFileSync(jsPath, 'utf8');
  let css = fs.readFileSync(cssPath, 'utf8');

  // A partial font install is less readable than the built-in offline math renderer.
  let embedComplete = true;
  css = css.replace(/@font-face\s*\{[^}]+\}/g, (rule) => {
    const match = rule.match(/url\((['"]?)(fonts\/[\w.-]+\.woff2)\1\)/);
    const fontPath = match && path.join(VENDOR_KATEX_DIR, match[2]);
    if (!fontPath || !fs.existsSync(fontPath)) {
      embedComplete = false;
      return rule;
    }
    const base64 = fs.readFileSync(fontPath).toString('base64');
    return rule.replace(/font-display\s*:\s*block/g, 'font-display:swap').replace(/src\s*:[^;}]+/, `src:url(data:font/woff2;base64,${base64}) format("woff2")`);
  });

  return embedComplete ? { js, css } : null;
}

export function buildStandaloneSlideHtml(
  lesson,
  { theme = 'light', palette = 'obsidian', accent = 'auto', anim = true, annotations = {}, audience = 'teacher', profile, embedKatex = true } = {}
) {
  const playerCss = playerStyles();
  const playerJs = playerScript();
  const katex = embedKatex ? loadVendoredKatex() : null;

  const resolvedTheme = theme === 'dark' ? 'dark' : 'light';
  const resolvedPalette = palette === 'warm' ? 'warm' : 'obsidian';
  const resolvedAccent = ['auto', 'cobalt', 'iris', 'amber', 'mono'].includes(accent) ? accent : 'auto';
  const pageBg = resolvedTheme === 'dark'
    ? (resolvedPalette === 'warm' ? '#141413' : '#0b0b0e')
    : (resolvedPalette === 'warm' ? '#f6f4ee' : '#f4f7fb');
  const student = audience === 'student';
  const projected = student ? studentCopy(lesson) : lesson;
  const payload = { lesson: projected, theme: resolvedTheme, palette: resolvedPalette, accent: resolvedAccent,
    anim, profile: profile || lesson.profile, annotations: student ? {} : annotations, student };

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escHtml(lesson.topic)} · 互动数学课件</title>
${katex ? `<style>${katex.css}</style>` : ''}
<style>
html, body {
  margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden;
  background: ${pageBg};
  font-family: "Microsoft YaHei UI", "Microsoft YaHei", "PingFang SC", "Noto Sans SC", system-ui, sans-serif;
  -webkit-font-smoothing: antialiased;
}
#app { width: 100%; height: 100%; }
${playerCss}
</style>
</head>
<body>
<div id="app"></div>
${katex ? `<script>${katex.js}</script>` : ''}
<script>${playerJs}</script>
<script>
(function(){
  var data = ${safeJsonForScript(payload)};
  new window.MathLessonPlayer('#app', data.lesson, {
    theme: data.theme,
    palette: data.palette,
    accent: data.accent,
    anim: data.anim,
    annotations: data.annotations,
    student: data.student,
    profile: data.profile,
    offline: true,
    captureKeys: true
  });
})();
</script>
</body>
</html>
`;
}

export function buildPrintableLessonHtml(lesson) {
  const appendix = teachingAppendix(lesson);
  const playerJs = playerScript();
  const katex = loadVendoredKatex();
  const d = lesson.design || {};
  const totalMin = (d.process || []).reduce((s, p) => s + (Number(p.minutes) || 0), 0);
  const colors = ['#4338ca', '#0d9488', '#d97706', '#e11d48', '#7c3aed', '#0284c7'];

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escHtml(lesson.topic)} · 教学设计</title>
${katex ? `<style>${katex.css}</style>` : ''}
<style>
  * { box-sizing: border-box; }
  body {
    margin: 0; padding: 24px; background: #f4f7fb; color: #0f172a;
    font-family: "Microsoft YaHei UI", "Microsoft YaHei", "PingFang SC", "Noto Sans SC", system-ui, sans-serif;
    font-size: 15px; line-height: 1.72;
  }
  .toolbar {
    max-width: 920px; margin: 0 auto 16px; display: flex; justify-content: flex-end; gap: 10px;
  }
  .toolbar button {
    padding: 8px 18px; border-radius: 999px; border: 1px solid rgba(15,23,42,.14); background: #141418; color: #f2f2f5;
    font-family: inherit; font-size: 14px; font-weight: 700; cursor: pointer;
    box-shadow: inset 0 1px 0 rgba(255,255,255,.14), 0 8px 20px -6px rgba(15,23,42,.28);
  }
  .page {
    max-width: 920px; margin: 0 auto; background: #fff; padding: 36px 44px;
    border: 1px solid rgba(15,23,42,.10); border-radius: 14px; box-shadow: 0 10px 30px -10px rgba(15,23,42,.12);
  }
  h1 { margin: 0 0 8px; font-size: 26px; text-align: center; color: #0f172a; }
  .meta {
    display: flex; flex-wrap: wrap; justify-content: center; gap: 14px;
    color: #4b5b73; font-size: 14px; padding-bottom: 14px; border-bottom: 2px solid #2563eb; margin-bottom: 20px;
  }
  h2 {
    margin: 22px 0 8px; font-size: 17px; color: #0f172a;
    border-left: 3.5px solid #2563eb; padding-left: 10px;
  }
  .chips { display: flex; flex-wrap: wrap; gap: 8px; margin: 6px 0; }
  .chip { padding: 2px 11px; border-radius: 999px; background: #e9eff8; color: #1d4ed8; font-size: 13px; font-weight: 700; }
  .timebar { display: flex; height: 22px; border-radius: 6px; overflow: hidden; margin: 8px 0 14px; font-size: 12px; color: #fff; font-weight: 700; }
  .timebar > div { display: flex; align-items: center; justify-content: center; white-space: nowrap; overflow: hidden; padding: 0 4px; }
  table { width: 100%; border-collapse: collapse; margin: 8px 0 14px; font-size: 14px; }
  th, td { border: 1px solid #cbd5e1; padding: 8px 10px; vertical-align: top; }
  th { background: #eef2ff; color: #1e1b4b; text-align: left; }
  ul, ol { margin: 6px 0; padding-left: 22px; }
  .mls-hl { background: #fef08a; padding: 0 2px; font-weight: 700; }
  .mls-mfb { font-family: "Cambria Math", "Times New Roman", serif; }
  .mls-mfb .fr, .mls-mfb .annotated-arrow { display: inline-flex; flex-direction: column; align-items: center; vertical-align: middle; margin: 0 2px; font-size: .88em; line-height: 1.05; }
  .mls-mfb .fr > span:first-child { border-bottom: 1px solid currentColor; padding: 0 3px; }
  .mls-mfb .annotated-arrow > span:last-child { font-size: 1.65em; line-height: .58; }
  .mls-mfb .rad-body { border-top: 1px solid currentColor; padding: 0 2px; }
  @media print {
    @page { size: A4; margin: 14mm; }
    body { background: #fff; color: #15243b; padding: 0; font-size: 11pt; }
    thead { display: table-header-group; }
    .timebar { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
    .toolbar { display: none !important; }
    .page { box-shadow: none; padding: 0; max-width: 100%; }
    h2 { break-after: avoid; }
    tr { break-inside: avoid; }
  }
</style>
</head>
<body>
<div class="toolbar">
  <button onclick="window.print()">打印 / 另存为 PDF</button>
</div>
<article class="page" id="doc">
  <h1>${escHtml(lesson.topic)} · 教学设计</h1>
  <div class="meta">
    <span>教材：${escHtml(lesson.textbook)}</span>
    <span>册次：${escHtml(lesson.grade)}</span>
    ${lesson.chapter ? `<span>章节：${escHtml(lesson.chapter)}</span>` : ''}
    <span>课型：${escHtml(lesson.type)}</span>
    <span>课时：${escHtml(lesson.duration)} 分钟</span>
  </div>

  <h2>一、教材分析</h2>
  <p data-rich>${escHtml(d.textbook || '')}</p>

  <h2>二、学情分析</h2>
  <p data-rich>${escHtml(d.students || '')}</p>

  <h2>三、教学目标与核心素养</h2>
  <div class="chips">${(d.literacy || []).map((l) => `<span class="chip">${escHtml(l)}</span>`).join('')}</div>
  <ol>${(d.objectives || []).map((o) => `<li data-rich>${escHtml(o)}</li>`).join('')}</ol>

  <h2>四、教学重难点</h2>
  <p><strong>教学重点：</strong></p>
  <ul>${(d.keyPoints || []).map((k) => `<li data-rich>${escHtml(k)}</li>`).join('')}</ul>
  <p><strong>教学难点与突破策略：</strong></p>
  <ul>${(d.difficulties || []).map((k) => `<li data-rich>${escHtml(k)}</li>`).join('')}</ul>

  <h2>五、教法与教学资源</h2>
  <p><strong>教法与学法：</strong><span data-rich>${escHtml(d.methods || '')}</span></p>
  <p><strong>教学资源：</strong><span data-rich>${escHtml(d.resources || '')}</span></p>

  <h2>六、教学过程（总计 ${totalMin} 分钟）</h2>
  <div class="timebar">
    ${(d.process || []).map((p, i) => {
      const pct = totalMin ? ((Number(p.minutes) || 0) / totalMin) * 100 : 10;
      return `<div style="width:${pct}%;background:${colors[i % colors.length]}">${escHtml(p.stage)} ${p.minutes}′</div>`;
    }).join('')}
  </div>
  <table>
    <thead>
      <tr>
        <th style="width:13%">教学环节</th>
        <th style="width:7%">时长</th>
        <th style="width:28%">教师活动</th>
        <th style="width:24%">学生活动</th>
        <th style="width:19%">设计意图</th>
        <th style="width:9%">课件页</th>
      </tr>
    </thead>
    <tbody>
      ${(d.process || []).map((p) => `
        <tr>
          <td><strong>${escHtml(p.stage)}</strong></td>
          <td>${escHtml(p.minutes)}′</td>
          <td data-rich>${escHtml(p.teacher || '')}</td>
          <td data-rich>${escHtml(p.student || '')}</td>
          <td data-rich>${escHtml(p.intent || '')}</td>
          <td>${(p.slides || []).map((n) => `P${n}`).join('、')}</td>
        </tr>
      `).join('')}
    </tbody>
  </table>

  <h2>七、板书设计</h2>
  <ul>${(d.board || []).map((b) => `<li data-rich>${escHtml(b)}</li>`).join('')}</ul>

  <h2>八、作业布置</h2>
  <ul>${(d.homework || []).map((h) => `<li data-rich>${escHtml(h)}</li>`).join('')}</ul>

  <h2>九、教学反思（预设）</h2>
  <p data-rich>${escHtml(d.reflection || '')}</p>
  ${appendix.length ? '<h2>附录　逐页授课提示</h2>' : ''}
  ${appendix.map(row=>`<section style="break-inside:avoid">
    <h3 data-rich>${escHtml(row.title)}</h3>
    ${row.entries.map(([label,body])=>`<p><strong>${escHtml(label)}　</strong><span data-rich>${escHtml(body)}</span></p>`).join('')}
  </section>`).join('')}
</article>
${katex ? `<script>${katex.js}</script>` : ''}
<script>${playerJs}</script>
<script>
(function(){
  var rich = window.MathLessonRich;
  document.querySelectorAll('[data-rich]').forEach(function(el){
    el.innerHTML = rich.richHTML(el.textContent);
  });
  rich.hydrateMath(document.getElementById('doc'));
})();
</script>
</body>
</html>
`;
}
