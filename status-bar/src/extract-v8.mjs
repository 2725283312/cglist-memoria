// Read-only: pull the 姬姒-界面v8 regex script out of the character card and decode its base64 payload.
// Usage: node src/extract-v8.mjs [cardPath]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const card = process.argv[2] ?? 'E:/SillyTavern/data/default-user/characters/姬姒.png';
const V8_ID = '394f537a-fc7c-47bc-8924-cc9faccdce0f';

const buf = fs.readFileSync(card);
const chunks = {};
for (let p = 8; p < buf.length;) {
    const len = buf.readUInt32BE(p);
    const type = buf.toString('ascii', p + 4, p + 8);
    if (type === 'tEXt') {
        const d = buf.subarray(p + 8, p + 8 + len);
        const z = d.indexOf(0);
        chunks[d.toString('latin1', 0, z)] = JSON.parse(Buffer.from(d.toString('latin1', z + 1), 'base64').toString('utf8'));
    }
    p += 12 + len;
    if (type === 'IEND') break;
}
const card3 = chunks.ccv3 ?? chunks.chara;
const script = card3.data.extensions.regex_scripts.find(r => r.id === V8_ID);
if (!script) throw new Error('姬姒-界面v8 not found in card');
const m = script.replaceString.match(/var b64 = '([A-Za-z0-9+/=]+)'/);
const html = Buffer.from(m[1], 'base64').toString('utf8');
fs.writeFileSync(path.join(here, 'v8.decoded.html'), html);
const { replaceString, ...meta } = script;
fs.writeFileSync(path.join(here, 'v8.regex-meta.json'), JSON.stringify(meta, null, 2));
fs.writeFileSync(path.join(here, 'v8.loader-shell.txt'), replaceString.replace(m[1], '@@B64@@'));
console.log('v8 decoded:', html.length, 'chars; meta + loader shell written');
