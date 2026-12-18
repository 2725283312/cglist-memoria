// Prepare (do NOT apply) the payload: replace 姬姒-界面v8 with 姬姒-界面v11 in the 姬姒 card's regex_scripts, or, once v11
// is live, replace the live 姬姒-界面v11 with the current dist build in place (update mode).
// Reads the live card read-only; writes only to the output folder (default D:\研究\cglist-switch-prep\v11\).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const card = process.argv[2] ?? 'E:/SillyTavern/data/default-user/characters/姬姒.png';
const OUT = process.argv[3] ?? 'D:/研究/cglist-switch-prep/v11';
const V8_ID = '394f537a-fc7c-47bc-8924-cc9faccdce0f';
const V11_ID = 'b8e2c3f1-6a4d-4c2e-9f71-1d3a5c7e9b11';
const sha = s => crypto.createHash('sha256').update(s).digest('hex');

const buf = fs.readFileSync(card);
const chunks = {};
for (let p = 8; p < buf.length;) {
    const len = buf.readUInt32BE(p), type = buf.toString('ascii', p + 4, p + 8);
    if (type === 'tEXt') { const d = buf.subarray(p + 8, p + 8 + len), z = d.indexOf(0); chunks[d.toString('latin1', 0, z)] = JSON.parse(Buffer.from(d.toString('latin1', z + 1), 'base64').toString('utf8')); }
    p += 12 + len; if (type === 'IEND') break;
}
const before = chunks.chara.data.extensions.regex_scripts;
if (JSON.stringify(before) !== JSON.stringify(chunks.ccv3?.data?.extensions?.regex_scripts)) throw new Error('chara/ccv3 regex_scripts differ; re-check before cutover');
const v11 = JSON.parse(fs.readFileSync(path.join(root, 'dist/姬姒-界面v11.regex.json'), 'utf8'));
const update = before.some(r => r.id === V11_ID);
const idx = before.findIndex(r => r.id === (update ? V11_ID : V8_ID));
if (idx < 0) throw new Error('界面v8 not found');
if (update && before.filter(r => r.id === V11_ID).length !== 1) throw new Error('more than one 界面v11 entry');
const after = before.map((r, i) => (i === idx ? v11 : r));
if (update && JSON.stringify(after) === JSON.stringify(before)) throw new Error('live 界面v11 already equals dist; nothing to update');
const sfx = update ? '.update' : '';
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, '姬姒-界面v11.regex.json'), JSON.stringify(v11, null, 2));
fs.writeFileSync(path.join(OUT, `merge-attributes.payload.v11${sfx}.json`), JSON.stringify({ avatar: '姬姒.png', data: { extensions: { regex_scripts: after } } }));
fs.writeFileSync(path.join(OUT, `merge-attributes.rollback${sfx}.json`), JSON.stringify({ avatar: '姬姒.png', data: { extensions: { regex_scripts: before } } }));
const enabled = a => a.filter(r => !r.disabled).map(r => `${r.scriptName} (${r.id})`);
const summary = {
    note: 'Prepared only. Apply at cutover with user approval via POST /api/characters/merge-attributes (CSRF token + session cookie), then reload the ST page.',
    card: path.basename(card), cardSha256: sha(buf),
    precondition_regexArraySha256: sha(JSON.stringify(before)),
    after_regexArraySha256: sha(JSON.stringify(after)),
    mode: update ? 'update live 界面v11 in place' : 'cutover 界面v8 -> 界面v11',
    change: { index: idx, removed: `${before[idx].scriptName} (${before[idx].id})`, removedReplaceStringSha256: sha(before[idx].replaceString ?? ''), added: `${v11.scriptName} (${v11.id})`, v11ReplaceStringSha256: sha(v11.replaceString),
        otherFieldsChanged: Object.keys({ ...before[idx], ...v11 }).filter(k => k !== 'replaceString' && JSON.stringify(before[idx][k]) !== JSON.stringify(v11[k])) },
    enabledBefore: enabled(before), enabledAfter: enabled(after),
    untouched: '姬姒-思考v8 / 姬姒-背景v8 do not read variables or cglist; they stay as is. Disabled v4–v9 界面 scripts keep their old cglist URLs (inactive).',
    supersedes: '../merge-attributes.payload.v8-only.json (URL-only switch of v8) is no longer needed if this payload is used.',
};
fs.writeFileSync(path.join(OUT, `summary${sfx}.json`), JSON.stringify(summary, null, 1));
console.log(JSON.stringify(summary, null, 1));
