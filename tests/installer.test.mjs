import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  installForTarget,
  removeCodexToml,
  runDoctor,
  uninstallForTarget,
  upsertCodexToml,
} from '../src/installer/install.mjs';

test('Codex config.toml upsert & remove preserves sibling sections cleanly', () => {
  const original = `model = "gpt-5"

[mcp_servers.other]
command = "node"
args = ["other.js"]
`;
  const added = upsertCodexToml(original, {
    nodeBin: 'C:\\Program Files\\nodejs\\node.exe',
    cliPath: 'C:\\Users\\demo\\.math-lesson-studio\\bin\\math-lesson-studio.mjs',
    dataDir: 'C:\\Users\\demo\\MathLessons',
  });
  assert.ok(added.includes('[mcp_servers.other]'));
  assert.ok(added.includes('[mcp_servers.mathlesson]'));

  // Idempotent second upsert should not duplicate section
  const addedTwice = upsertCodexToml(added, {
    nodeBin: 'node',
    cliPath: '/app/cli.mjs',
    dataDir: '/data',
  });
  assert.equal((addedTwice.match(/\[mcp_servers\.mathlesson\]/g) || []).length, 1);

  const removed = removeCodexToml(addedTwice);
  assert.ok(removed.includes('[mcp_servers.other]'));
  assert.ok(!removed.includes('[mcp_servers.mathlesson]'));
});

test('Multi-agent install, doctor, and uninstall preserve MathLessons data in sandboxed homeDir', () => {
  const fakeHome = fs.mkdtempSync(path.join(os.tmpdir(), 'mls-home-'));
  try {
    const res = installForTarget({
      target: 'all',
      homeDir: fakeHome,
      appendAgentsMd: true,
    });
    assert.equal(res.ok, true);

    // Codex artifacts
    assert.ok(fs.existsSync(path.join(fakeHome, '.codex', 'config.toml')));
    assert.ok(fs.existsSync(path.join(fakeHome, '.codex', 'skills', 'math-lesson', 'SKILL.md')));
    assert.ok(fs.existsSync(path.join(fakeHome, '.codex', 'prompts', 'math-prep.md')));
    assert.ok(fs.existsSync(path.join(fakeHome, '.codex', 'AGENTS.md')));

    // Antigravity, Claude Code, Cursor artifacts
    assert.ok(fs.existsSync(path.join(fakeHome, '.gemini', 'config', 'plugins', 'math-lesson-studio', 'plugin.json')));
    assert.ok(fs.existsSync(path.join(fakeHome, '.claude.json')));
    assert.ok(fs.existsSync(path.join(fakeHome, '.cursor', 'mcp.json')));

    // Put a dummy file inside MathLessons to prove uninstall preserves data
    const keepFile = path.join(fakeHome, 'MathLessons', 'keep.txt');
    fs.writeFileSync(keepFile, 'precious lesson');

    const doc = runDoctor({ homeDir: fakeHome, dataDir: path.join(fakeHome, 'MathLessons') });
    assert.equal(doc.ok, true);
    assert.equal(doc.checks.find((c) => c.name.includes('Codex')).ok, true);

    uninstallForTarget({ target: 'all', homeDir: fakeHome });
    assert.ok(!fs.existsSync(path.join(fakeHome, '.codex', 'skills', 'math-lesson')));
    assert.ok(!fs.existsSync(path.join(fakeHome, '.gemini', 'config', 'plugins', 'math-lesson-studio')));
    assert.ok(fs.existsSync(keepFile), 'Uninstall must NEVER delete MathLessons data');
  } finally {
    fs.rmSync(fakeHome, { recursive: true, force: true });
  }
});
