/**
 * Built-in curated lesson loader & fuzzy matcher.
 * Loads all JSON files from repo's lessons/ directory.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeLesson } from './schema.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const LESSONS_DIR = path.resolve(__dirname, '../../lessons');

let cached = null;

export function listBuiltinLessons() {
  if (cached) return cached;
  const items = [];
  if (!fs.existsSync(LESSONS_DIR)) return items;
  for (const name of fs.readdirSync(LESSONS_DIR).sort()) {
    if (!name.endsWith('.json')) continue;
    try {
      const raw = JSON.parse(fs.readFileSync(path.join(LESSONS_DIR, name), 'utf8'));
      const lesson = normalizeLesson(raw);
      items.push({
        file: name,
        key: name.replace(/\.json$/, ''),
        aliases: Array.isArray(raw.aliases) ? raw.aliases : [],
        lesson,
      });
    } catch {
      // Skip malformed files
    }
  }
  cached = items;
  return items;
}

export function clearBuiltinCache() {
  cached = null;
}

function normStr(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[《》\s·\-_()（）]/g, '')
    .replace(/图像/g, '图象');
}

export function matchBuiltinLesson(topicQuery, { exactOnly = false } = {}) {
  const q = normStr(topicQuery);
  if (!q) return null;
  const all = listBuiltinLessons();

  // Exact topic or alias match first
  for (const item of all) {
    const candidates = [item.lesson.topic, ...item.aliases].map(normStr);
    if (candidates.some((c) => c === q)) return item;
  }
  if (exactOnly || !q) return null;
  // Substring match
  for (const item of all) {
    const candidates = [item.lesson.topic, ...item.aliases].map(normStr);
    if (candidates.some((c) => c.includes(q) || q.includes(c))) return item;
  }
  return null;
}
