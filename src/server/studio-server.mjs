/**
 * Singleton local Studio HTTP + SSE server (127.0.0.1 only, token-protected).
 * Multiple Codex MCP sessions share one Studio server via <dataDir>/.studio.json
 * and push live refresh events via POST /api/notify.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { listBuiltinLessons } from '../core/builtin-lessons.mjs';
import { playerScript, playerStyles } from '../player/bundle.mjs';
import { validateLesson } from '../core/validator.mjs';
import { buildPrintableLessonHtml, buildStandaloneSlideHtml } from '../exporters/html-exporter.mjs';
import { buildLessonDocxBuffer } from '../exporters/docx-exporter.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../..');
const STUDIO_DIR = path.join(REPO_ROOT, 'src/studio');
const PLAYER_DIR = path.join(REPO_ROOT, 'src/player');
const VENDOR_KATEX_DIR = path.join(REPO_ROOT, 'vendor/katex');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
};

function studioStatePath(dataDir) {
  return path.join(dataDir, '.studio.json');
}

function readStudioState(dataDir) {
  try {
    const p = studioStatePath(dataDir);
    if (!fs.existsSync(p)) return null;
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
}

function httpRequestJson(port, urlPath, { method = 'GET', token = '', body = null, timeoutMs = 800 } = {}) {
  return new Promise((resolve, reject) => {
    const payload = body ? Buffer.from(JSON.stringify(body), 'utf8') : null;
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: urlPath,
        method,
        timeout: timeoutMs,
        headers: {
          ...(token ? { 'X-MLS-Token': token } : {}),
          ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': payload.length } : {}),
        },
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          try {
            resolve({ status: res.statusCode, data: text ? JSON.parse(text) : {} });
          } catch {
            resolve({ status: res.statusCode, data: text });
          }
        });
      }
    );
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(new Error('timeout')); });
    if (payload) req.write(payload);
    req.end();
  });
}

export async function probeRunningStudio(dataDir) {
  const st = readStudioState(dataDir);
  if (!st || !st.port || !st.token) return null;
  try {
    const res = await httpRequestJson(st.port, '/api/health', { token: st.token, timeoutMs: 600 });
    if (res.status === 200 && res.data && res.data.ok && res.data.dataDir === path.resolve(dataDir)) {
      return st;
    }
  } catch {
    // Stale state file
  }
  return null;
}

export async function notifyRunningStudio(dataDir, event) {
  const st = await probeRunningStudio(dataDir);
  if (!st) return false;
  try {
    await httpRequestJson(st.port, '/api/notify', {
      method: 'POST',
      token: st.token,
      body: event,
      timeoutMs: 600,
    });
    return true;
  } catch {
    return false;
  }
}

export function openInBrowser(url) {
  try {
    if (process.platform === 'win32') {
      spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
    } else if (process.platform === 'darwin') {
      spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
    } else {
      spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
    }
    return true;
  } catch {
    return false;
  }
}

function readBodyJson(req, limitBytes = 4 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limitBytes) {
        req.destroy();
        reject(new Error('请求体过大'));
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8').trim();
      if (!text) return resolve({});
      try { resolve(JSON.parse(text)); } catch { reject(new Error('无效 JSON 请求体')); }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, obj) {
  const buf = Buffer.from(JSON.stringify(obj), 'utf8');
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': buf.length,
    'Cache-Control': 'no-store',
  });
  res.end(buf);
}

function serveFile(res, filePath) {
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404);
    res.end('Not Found');
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  const buf = fs.readFileSync(filePath);
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Content-Length': buf.length,
    'Cache-Control': 'no-cache',
  });
  res.end(buf);
}

export function createStudioRequestHandler(store, { authToken, sseClients = new Set(), broadcast = () => {} }) {
  const checkAuth = (req, urlObj) => {
    const t = req.headers['x-mls-token'] || urlObj.searchParams.get('token');
    return t === authToken;
  };

  return async (req, res) => {
    try {
      const urlObj = new URL(req.url || '/', 'http://127.0.0.1');
      const pathname = decodeURIComponent(urlObj.pathname);

      // Static files (UI shell & player)
      if (req.method === 'GET' && !pathname.startsWith('/api/')) {
        if (pathname === '/' || pathname === '/index.html') {
          return serveFile(res, path.join(STUDIO_DIR, 'index.html'));
        }
        if (pathname === '/studio.css' || pathname === '/studio.js') {
          return serveFile(res, path.join(STUDIO_DIR, pathname.slice(1)));
        }
        if (pathname === '/player/player.js' || pathname === '/player/player.css') {
          const js = pathname.endsWith('.js');
          const buf = Buffer.from(js ? playerScript() : playerStyles());
          res.writeHead(200, { 'Content-Type': js ? 'text/javascript; charset=utf-8' : 'text/css; charset=utf-8',
            'Content-Length': buf.length, 'Cache-Control': 'no-cache' });
          return res.end(buf);
        }
        if (pathname.startsWith('/player/')) {
          const rel = path.basename(pathname);
          return serveFile(res, path.join(PLAYER_DIR, rel));
        }
        if (pathname.startsWith('/vendor/katex/')) {
          const rel = pathname.slice('/vendor/katex/'.length).replace(/\.\./g, '');
          return serveFile(res, path.join(VENDOR_KATEX_DIR, rel));
        }
        res.writeHead(404);
        res.end('Not Found');
        return;
      }

      // All /api/* endpoints require the local token
      if (!checkAuth(req, urlObj)) {
        return sendJson(res, 401, { ok: false, error: '无效的本地访问令牌，请通过 open_studio 打开的链接访问' });
      }

      if (req.method === 'GET' && pathname === '/api/health') {
        return sendJson(res, 200, { ok: true, pid: process.pid, dataDir: store.dataDir });
      }

      if (req.method === 'POST' && pathname === '/api/notify') {
        const body = await readBodyJson(req);
        broadcast(body || { type: 'refresh' });
        return sendJson(res, 200, { ok: true });
      }

      if (req.method === 'GET' && pathname === '/api/events') {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive',
        });
        res.write(`data: ${JSON.stringify({ type: 'connected' })}\n\n`);
        sseClients.add(res);
        req.on('close', () => sseClients.delete(res));
        return;
      }

      if (req.method === 'GET' && pathname === '/api/topics') {
        const query = urlObj.searchParams.get('q') || '';
        const textbook = urlObj.searchParams.get('textbook') || '';
        const topics = store.listTopics({ query, textbook });
        const builtins = listBuiltinLessons().map((b) => ({
          key: b.key,
          topic: b.lesson.topic,
          textbook: b.lesson.textbook,
          grade: b.lesson.grade,
          duration: b.lesson.duration,
          slideCount: b.lesson.slides.length,
        }));
        return sendJson(res, 200, { ok: true, config: store.getConfig(), topics, builtins });
      }

      if (req.method === 'POST' && pathname === '/api/topics/from-builtin') {
        const body = await readBodyJson(req);
        const found = listBuiltinLessons().find((b) => b.key === body.key);
        if (!found) return sendJson(res, 404, { ok: false, error: '未找到对应精品课例' });
        let lesson = found.lesson;
        const find = variant => store.findTopicId(lesson.topic, lesson.textbook, lesson.grade, variant);
        let existingId = find('');
        if (existingId && (body.classroom || body.forceNew)) {
          const data = store.getLesson(existingId, null, { preferDraft: true });
          if (body.forceNew || data.isDraft || JSON.stringify(data.lesson) !== JSON.stringify(lesson)) {
            let variant = '课堂示例';
            if (body.forceNew) {
              let n = 1;
              while (find(variant)) variant = '课堂示例 ' + (++n);
            }
            lesson = { ...lesson, variant };
            existingId = find(variant);
          }
        }
        if (existingId) {
          return sendJson(res, 200, { ok: true, topicId: existingId, existed: true });
        }
        const saved = store.saveVersion(null, lesson, {
          source: 'builtin',
          actor: '精品课例库',
          note: `导入精品课例《${found.lesson.topic}》`,
        });
        broadcast({ type: 'topic_updated', topicId: saved.topicId, version: saved.version });
        return sendJson(res, 200, { ok: true, topicId: saved.topicId, version: saved.version });
      }

      // Topic-scoped routes: /api/topics/:id/...
      const m = pathname.match(/^\/api\/topics\/([^/]+)(?:\/(.*))?$/);
      if (!m) return sendJson(res, 404, { ok: false, error: '未知接口' });
      const topicId = m[1];
      const sub = m[2] || '';

      if (req.method === 'GET' && sub === '') {
        const verParam = urlObj.searchParams.get('version');
        const preferDraft = urlObj.searchParams.get('draft') !== '0';
        const data = store.getLesson(topicId, verParam ? Number(verParam) : null, { preferDraft });
        const annotations = store.getAnnotations(topicId, data.version);
        const validation = validateLesson(data.lesson);
        return sendJson(res, 200, { ok: true, ...data, annotations, validation });
      }

      if (req.method === 'DELETE' && sub === '') {
        store.deleteTopic(topicId);
        broadcast({ type: 'topic_deleted', topicId });
        return sendJson(res, 200, { ok: true });
      }

      if (req.method === 'POST' && sub === 'draft') {
        const body = await readBodyJson(req);
        const r = store.saveDraft(topicId, body.lesson, { baseVersion: body.baseVersion, expectedDraftUpdatedAt:body.draftUpdatedAt });
        return sendJson(res, 200, { ok: true, ...r });
      }

      if (req.method === 'DELETE' && sub === 'draft') {
        const body = await readBodyJson(req);
        store.discardDraft(topicId, { expectedDraftUpdatedAt:body.draftUpdatedAt });
        return sendJson(res, 200, { ok: true });
      }

      if (req.method === 'POST' && sub === 'save') {
        const body = await readBodyJson(req);
        const validation = validateLesson(body.lesson);
        if (!validation.ok && !body.force) {
          return sendJson(res, 400, { ok: false, error: '内容校验未通过', validation });
        }
        const saved = store.saveVersion(topicId, body.lesson, {
          source: 'manual',
          actor: '老师',
          note: body.note || '在 Studio 中手动保存',
          reason: body.note || '手动编辑教案/课件',
          baseVersion: body.baseVersion ?? null,
          rejectIfDraft: true, expectedDraftUpdatedAt: body.draftUpdatedAt,
        });
        broadcast({ type: 'topic_updated', topicId: saved.topicId, version: saved.version });
        return sendJson(res, 200, { ok: true, ...saved, validation });
      }

      if (req.method === 'POST' && sub === 'validate') {
        const body = await readBodyJson(req);
        return sendJson(res, 200, { ok: true, validation: validateLesson(body.lesson) });
      }

      if (req.method === 'GET' && sub === 'history') {
        return sendJson(res, 200, { ok: true, ...store.getHistory(topicId) });
      }

      if (req.method === 'GET' && sub === 'diff') {
        const a = Number(urlObj.searchParams.get('a'));
        const b = Number(urlObj.searchParams.get('b'));
        return sendJson(res, 200, { ok: true, diff: store.diffVersions(topicId, a, b) });
      }

      if (req.method === 'POST' && sub === 'pin') {
        const body = await readBodyJson(req);
        const v = store.pinVersion(topicId, body.version, { pinned: body.pinned, note: body.note });
        broadcast({ type: 'topic_updated', topicId });
        return sendJson(res, 200, { ok: true, versionInfo: v });
      }

      if (req.method === 'POST' && sub === 'restore') {
        const body = await readBodyJson(req);
        const saved = store.restoreVersion(topicId, Number(body.version), body.scope || null, {
          actor: '老师',
          note: body.note || '',
        });
        broadcast({ type: 'topic_updated', topicId, version: saved.version });
        return sendJson(res, 200, { ok: true, ...saved });
      }

      if (sub === 'annotations') {
        const ver = Number(urlObj.searchParams.get('version') || store.getTopicMeta(topicId)?.currentVersion || 1);
        if (req.method === 'GET') {
          return sendJson(res, 200, { ok: true, annotations: store.getAnnotations(topicId, ver) });
        }
        if (req.method === 'PUT') {
          const body = await readBodyJson(req);
          store.saveAnnotations(topicId, ver, body.annotations || {});
          return sendJson(res, 200, { ok: true });
        }
      }

      const expMatch = sub.match(/^export\/(html|docx|print)$/);
      if (req.method === 'GET' && expMatch) {
        const format = expMatch[1];
        if (format !== 'html' && urlObj.searchParams.get('audience') === 'student') {
          return sendJson(res,400,{ok:false,error:'学生版仅支持 HTML，教案含教师资料。'});
        }
        const verParam = urlObj.searchParams.get('version');
        const data = store.getLesson(topicId, verParam ? Number(verParam) : null, { preferDraft: false });
        const exportsDir = store.getExportsDir(topicId);
        const safeName = data.lesson.topic.replace(/[<>:"/\\|?*]/g, '');

        if (format === 'html') {
          const theme = urlObj.searchParams.get('theme') || store.getConfig().theme || 'light';
          const palette = urlObj.searchParams.get('palette') || 'obsidian';
          const accent = urlObj.searchParams.get('accent') || 'auto';
          const annotations = store.getAnnotations(topicId, data.version);
          const audience = urlObj.searchParams.get('audience');
          const html = buildStandaloneSlideHtml(data.lesson, { theme, palette, accent, annotations, audience });
          const outFile = path.join(exportsDir, `${safeName}-v${data.version}-${audience === "student" ? "学生版" : "课件"}.html`);
          fs.writeFileSync(outFile, html, 'utf8');
          const buf = Buffer.from(html, 'utf8');
          res.writeHead(200, {
            'Content-Type': 'text/html; charset=utf-8',
            'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(`${safeName}-v${data.version}-${audience === "student" ? "学生版" : "课件"}.html`)}`,
            'Content-Length': buf.length,
          });
          res.end(buf);
          return;
        }
        if (format === 'print') {
          const html = buildPrintableLessonHtml(data.lesson);
          const outFile = path.join(exportsDir, `${safeName}-v${data.version}-教案打印版.html`);
          fs.writeFileSync(outFile, html, 'utf8');
          const buf = Buffer.from(html, 'utf8');
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': buf.length });
          res.end(buf);
          return;
        }
        if (format === 'docx') {
          const docxBuf = buildLessonDocxBuffer(data.lesson);
          const outFile = path.join(exportsDir, `${safeName}-v${data.version}-教案.docx`);
          fs.writeFileSync(outFile, docxBuf);
          res.writeHead(200, {
            'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(`${safeName}-v${data.version}-教案.docx`)}`,
            'Content-Length': docxBuf.length,
          });
          res.end(docxBuf);
          return;
        }
      }

      return sendJson(res, 404, { ok: false, error: '未找到对应接口' });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  };
}

export async function startStudioServer(store, { port = 0, token = null } = {}) {
  const authToken = token || crypto.randomBytes(12).toString('hex');
  const sseClients = new Set();

  const broadcast = (event) => {
    const payload = `data: ${JSON.stringify({ ts: new Date().toISOString(), ...event })}\n\n`;
    for (const res of sseClients) {
      try { res.write(payload); } catch { sseClients.delete(res); }
    }
  };

  const server = http.createServer(createStudioRequestHandler(store, { authToken, sseClients, broadcast }));

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });

  const actualPort = server.address().port;
  const stateFile = studioStatePath(store.dataDir);
  fs.writeFileSync(
    stateFile,
    JSON.stringify({ pid: process.pid, port: actualPort, token: authToken, dataDir: store.dataDir, startedAt: new Date().toISOString() }, null, 2),
    'utf8'
  );

  const cleanupState = () => {
    try {
      const cur = readStudioState(store.dataDir);
      if (cur && cur.pid === process.pid && cur.port === actualPort) {
        fs.unlinkSync(stateFile);
      }
    } catch { /* ignore */ }
  };

  process.once('exit', cleanupState);

  return {
    port: actualPort,
    token: authToken,
    url: (topicId = '') =>
      `http://127.0.0.1:${actualPort}/?token=${authToken}${topicId ? `&topic=${encodeURIComponent(topicId)}` : ''}`,
    broadcast,
    close: () =>
      new Promise((resolve) => {
        for (const c of sseClients) { try { c.end(); } catch { /* ignore */ } }
        sseClients.clear();
        cleanupState();
        server.close(() => resolve());
      }),
  };
}

export async function ensureStudioServer(store, { topicId = '', open = true } = {}) {
  const existing = await probeRunningStudio(store.dataDir);
  if (existing) {
    const url = `http://127.0.0.1:${existing.port}/?token=${existing.token}${topicId ? `&topic=${encodeURIComponent(topicId)}` : ''}`;
    await notifyRunningStudio(store.dataDir, { type: 'focus', topicId });
    if (open) openInBrowser(url);
    return { reused: true, port: existing.port, token: existing.token, url, handle: null };
  }
  const handle = await startStudioServer(store);
  const url = handle.url(topicId);
  if (open) openInBrowser(url);
  return { reused: false, port: handle.port, token: handle.token, url, handle };
}
