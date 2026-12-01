import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { MathLessonMcpRuntime, TOOL_DEFINITIONS } from '../src/server/mcp-server.mjs';
import { createStudioRequestHandler } from '../src/server/studio-server.mjs';
import { LessonStore } from '../src/core/store.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLI_PATH = path.resolve(__dirname, '../bin/math-lesson-studio.mjs');

function invokeHandler(handler, { method = 'GET', url = '/', headers = {}, body = null }) {
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = method;
    req.url = url;
    req.headers = headers;

    const chunks = [];
    const res = {
      statusCode: 200,
      headers: {},
      writeHead(code, h = {}) {
        this.statusCode = code;
        this.headers = h;
      },
      write(chunk) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      },
      end(chunk) {
        if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        const buf = Buffer.concat(chunks);
        resolve({ status: this.statusCode, headers: this.headers, body: buf, text: buf.toString('utf8') });
      },
    };

    handler(req, res);
    if (body !== null) {
      req.emit('data', Buffer.from(typeof body === 'string' ? body : JSON.stringify(body)));
    }
    req.emit('end');
  });
}

test('MCP runtime: full end-to-end tool workflow + HTML & DOCX export + valid OOXML zip + Studio API', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mls-mcp-'));
  try {
    const rt = new MathLessonMcpRuntime({ dataDir: tmpDir });

    // 1. initialize & tools/list
    const initResp = await rt.handleMessage({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } });
    assert.equal(initResp.result.serverInfo.name, 'math-lesson-studio');

    const listResp = await rt.handleMessage({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    assert.equal(listResp.result.tools.length, TOOL_DEFINITIONS.length);
    assert.equal(TOOL_DEFINITIONS.length, 12);

    // 2. lesson_start hitting built-in lesson
    const started = await rt.callTool('lesson_start', { topic: '椭圆及其标准方程' });
    assert.equal(started.status, 'builtin_loaded');
    assert.equal(started.currentVersion, 1);

    // 3. lesson_update by stable ID
    const updated = await rt.callTool('lesson_update', {
      topicId: started.topicId,
      baseVersion: 1,
      ops: [
        {
          op: 'upsert_quiz_item',
          slideId: 's7',
          data: {
            kind: 'judge',
            stem: '若 $2a = |F_1F_2|$，动点轨迹是椭圆。',
            answer: false,
            explain: '此时退化为线段 $F_1F_2$。',
          },
        },
      ],
      reason: '补充一道退化情形判断题',
    });
    assert.equal(updated.updated, true);
    assert.equal(updated.version, 2);

    // 4. lesson_diff & lesson_history
    const diff = await rt.callTool('lesson_diff', { topicId: started.topicId, versionA: 1, versionB: 2 });
    assert.equal(diff.identical, false);
    const hist = await rt.callTool('lesson_history', { topicId: started.topicId });
    assert.equal(hist.versions.length, 2);
    assert.ok(hist.changes.some((c) => c.reason === '补充一道退化情形判断题'));

    // 5. Export standalone HTML & DOCX & print-html
    const expHtml = await rt.callTool('lesson_export', { topicId: started.topicId, format: 'html' });
    assert.equal(expHtml.exported, true);
    const htmlContent = fs.readFileSync(expHtml.filePath, 'utf8');
    assert.ok(htmlContent.includes('MathLessonPlayer'));
    assert.ok(htmlContent.includes('椭圆及其标准方程'));

    const expDocx = await rt.callTool('lesson_export', { topicId: started.topicId, format: 'docx' });
    assert.equal(expDocx.exported, true);
    assert.ok(fs.existsSync(expDocx.filePath));
    const buf = fs.readFileSync(expDocx.filePath);
    assert.equal(buf[0], 0x50);
    assert.equal(buf[1], 0x4b);

    // Verify valid ZIP + well-formed OOXML + native <m:oMath> via Python zipfile & ElementTree
    const pyCheck = execFileSync(
      'python',
      [
        '-c',
        `import zipfile, xml.etree.ElementTree as ET, sys
z = zipfile.ZipFile(sys.argv[1])
names = set(z.namelist())
assert {'[Content_Types].xml', '_rels/.rels', 'word/document.xml', 'word/styles.xml'}.issubset(names)
doc = ET.fromstring(z.read('word/document.xml'))
omaths = doc.findall('.//{http://schemas.openxmlformats.org/officeDocument/2006/math}oMath')
assert len(omaths) > 5, f'expected OMML math nodes, got {len(omaths)}'
print('OMML_COUNT=' + str(len(omaths)))`,
        expDocx.filePath,
      ],
      { encoding: 'utf8' }
    );
    assert.ok(pyCheck.includes('OMML_COUNT='));

    // 6. Studio HTTP handler (works even in network-restricted sandboxes)
    const store = new LessonStore(tmpDir);
    const handler = createStudioRequestHandler(store, { authToken: 'tok123' });

    const unauth = await invokeHandler(handler, { url: '/api/topics' });
    assert.equal(unauth.status, 401);

    const health = await invokeHandler(handler, { url: '/api/health?token=tok123' });
    assert.equal(health.status, 200);
    assert.equal(JSON.parse(health.text).ok, true);

    const indexHtml = await invokeHandler(handler, { url: '/' });
    assert.equal(indexHtml.status, 200);
    assert.ok(indexHtml.text.includes('数学备课工坊'));

    const topicsRes = await invokeHandler(handler, { url: '/api/topics?token=tok123' });
    const topicsJson = JSON.parse(topicsRes.text);
    assert.equal(topicsJson.topics.length, 1);
    assert.equal(topicsJson.builtins.length, 5);

    const dlDocx = await invokeHandler(handler, {
      url: `/api/topics/${encodeURIComponent(started.topicId)}/export/docx?token=tok123`,
    });
    assert.equal(dlDocx.status, 200);
    assert.equal(dlDocx.body[0], 0x50);

    const dlHtmlWarmDark = await invokeHandler(handler, {
      url: `/api/topics/${encodeURIComponent(started.topicId)}/export/html?token=tok123&theme=dark&palette=warm&accent=amber`,
    });
    assert.equal(dlHtmlWarmDark.status, 200);
    assert.ok(dlHtmlWarmDark.text.includes('background: #141413'));
    assert.ok(dlHtmlWarmDark.text.includes('"palette":"warm"'));
    assert.ok(dlHtmlWarmDark.text.includes('"accent":"amber"'));
    assert.ok(!dlHtmlWarmDark.text.includes('data-act="qa"'));
    assert.ok(!dlHtmlWarmDark.text.includes('data-act="replay"'));
    assert.ok(!dlHtmlWarmDark.text.includes('data-act="anim"'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('MCP stdio subprocess: real JSON-RPC handshake & tools/call over stdin/stdout', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mls-stdio-'));
  try {
    const child = spawn(process.execPath, [CLI_PATH, 'mcp', '--data-dir', tmpDir], {
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const lines = [];
    let buf = '';
    const waitLine = () =>
      new Promise((resolve, reject) => {
        if (lines.length) return resolve(lines.shift());
        const onData = (d) => {
          buf += d.toString('utf8');
          const idx = buf.indexOf('\n');
          if (idx >= 0) {
            const line = buf.slice(0, idx);
            buf = buf.slice(idx + 1);
            child.stdout.off('data', onData);
            resolve(line);
          }
        };
        child.stdout.on('data', onData);
        setTimeout(() => reject(new Error('MCP stdio timeout')), 5000);
      });

    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } }) + '\n');
    const r1 = JSON.parse(await waitLine());
    assert.equal(r1.id, 1);
    assert.equal(r1.result.serverInfo.name, 'math-lesson-studio');

    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
    child.stdin.write(
      JSON.stringify({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'lesson_start', arguments: { topic: '导数的几何意义' } },
      }) + '\n'
    );
    const r2 = JSON.parse(await waitLine());
    assert.equal(r2.id, 2);
    assert.equal(r2.result.isError, false);
    assert.equal(r2.result.structuredContent.status, 'builtin_loaded');

    child.stdin.end();
    await new Promise((res) => child.on('close', res));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
