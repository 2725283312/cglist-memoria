// Local only (output is git-ignored): copy the latest floor's MVU stat_data from the live chat, read-only.
// Usage: node test/dump-live-stat.mjs [chat.sqlite]  ->  test/local/live-stat.json ; then: REAL=1 node test/harness.mjs test/local/live-stat.json
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const db = new DatabaseSync(process.argv[2] ?? 'E:\\SillyTavern\\data\\default-user\\chats\\姬姒\\main.sqlite', { readOnly: true });
let stat = null;
for (const r of db.prepare('SELECT pos, data FROM st_messages ORDER BY pos DESC LIMIT 50').iterate()) {
    const m = JSON.parse(r.data);
    const v = Array.isArray(m.variables) ? m.variables[Math.max(0, Number(m.swipe_id) || 0)] : m.variables;
    if (v?.stat_data && Object.keys(v.stat_data).length) { stat = v.stat_data; console.log('floor', r.pos); break; }
}
fs.mkdirSync(path.join(root, 'test/local'), { recursive: true });
fs.writeFileSync(path.join(root, 'test/local/live-stat.json'), JSON.stringify(stat));
console.log('people ids:', Object.keys(stat?.人物?.身份簿 ?? {}).join(', '), '| relations:', Object.keys(stat?.人物?.牵系簿 ?? {}).join(', '));
