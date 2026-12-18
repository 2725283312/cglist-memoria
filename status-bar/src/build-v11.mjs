// Build 姬姒-界面v11 from the decoded v8 status bar: prepend src/adapter.js and apply exact, asserted patches.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rd = p => fs.readFileSync(path.join(root, p), 'utf8');
const v8 = rd('src/v8.decoded.html');
const adapter = rd('src/adapter.js');
const meta = JSON.parse(rd('src/v8.regex-meta.json'));
const shell = rd('src/v8.loader-shell.txt');
const V11_ID = 'b8e2c3f1-6a4d-4c2e-9f71-1d3a5c7e9b11'; // fixed so rebuilds replace the same script

const PATCHES = [
    ['asset base -> cglist-memoria', '/gh/2725283312/cglist@main', '/gh/2725283312/cglist-memoria@main', 2],
    ['store y(): read memoria_data.scene_ui',
        "u=(0,a.computed)(()=>{const e=_.get(d.value,'stat_data');return o(e)?e:o(d.value)?d.value:{}})",
        'u=(0,a.computed)(()=>__mUnpack(d.value))', 1],
    ['store warn text', '[姬姒] 读取 MVU 变量失败', '[姬姒] 读取 Memoria 楼层变量失败', 1],
    ['image url: accept 文件夹/文件名',
        "function p(e,t){const a=String(e??'').trim();if(''===a||'——'===a||'待填写'===a)return'';if(/^https?:\\/\\//i.test(a))return a;",
        "function p(e,t){const a=String(e??'').trim();if(''===a||'——'===a||'待填写'===a)return'';if(/^https?:\\/\\//i.test(a))return a;{const __i=a.lastIndexOf('/');if(__i>0){const __F=a.slice(0,__i),__N=a.slice(__i+1);return h.test(__N)?`${d}/${__F.split('/').map(encodeURIComponent).join('/')}/${encodeURIComponent(__N)}`:''}}", 1],
    ['caption: basename of 文件夹/文件名', "function f(e){const t=String(e??'').trim();", "function f(e){const t=__mBase(String(e??'').trim());", 1],
    ['map save -> Memoria',
        "o.value=!0,c.value='正在保存…';try{if(await updateVariablesWith(",
        null, 1],
    ['relation draft fallback reads unpacked stat', 'Ql(t.raw,', 'Ql(t.stat,', 2],
    ['relation save -> Memoria',
        "n.value=!0,r.value='正在保存…';try{await updateVariablesWith(",
        null, 1],
    ['cancel text', "'已取消，未修改MVU'", "'已取消，未写入'", 2],
    ['runtime-missing text', "'未连接可写酒馆运行时；草稿未保存'", "'Memoria 未连接；草稿未保存'", 2],
    ['aria label', "'aria-label':'MVU人物关系图'", "'aria-label':'人物关系图'", 1],
    ['map save button label', "'保存到MVU'", "'保存到Memoria'", 1],
    ['map preview note', '不修改真实酒馆MVU。', '不修改 Memoria。', 1],
    // relation editor: keep the edges list reachable inside save() (the original shadows e with the variables target)
    ['relation save: capture edges', "const e={type:'message',message_id:d},a=Object.fromEntries(",
        "const __edges=(()=>{try{return e().edges}catch{return[]}})(),a=Object.fromEntries(", 1],
    // visible feedback after the Memoria write (runs after 'runtime-missing text', so it matches the patched text)
    ['map save feedback',
        "r.value=!1,u.value={},n.refresh(),i('已保存')}catch(e){i(e instanceof ReferenceError?'Memoria 未连接；草稿未保存':e instanceof Error?e.message:'保存失败，草稿已保留')}",
        "r.value=!1,u.value={},n.refresh(),i('已保存'),__mNotify('ok','已保存：地图布局已写入 Memoria',h)}catch(e){const __m=__mErrText(e);i(__m),__mNotify('err',__m,h)}", 1],
    ['relation save feedback',
        "l.value=!1,i.value={},s.value='',t.refresh(),c('已保存')}catch(e){c(e instanceof ReferenceError?'Memoria 未连接；草稿未保存':e instanceof Error?e.message:'保存失败，草稿已保留')}",
        "l.value=!1,i.value={},s.value='',t.refresh(),c('已保存'),__mNotify('ok','已保存：人物关系已写入 Memoria',d)}catch(e){const __m=__mErrText(e);c(__m),__mNotify('err',__m,d)}", 1],
];

const count = (s, x) => s.split(x).length - 1;
let js0 = v8.indexOf('<script type="module">') + '<script type="module">'.length;
let html = v8;
const log = [];
for (const [name, from, to, n] of PATCHES) {
    const c = count(html, from);
    if (c !== n) throw new Error(`patch "${name}": expected ${n} match(es), found ${c}`);
    if (to !== null) { html = html.split(from).join(to); log.push([name, c]); continue; }
    const start = html.indexOf(from);
    if (name === 'map save -> Memoria') {
        const endMark = "r.value=!1,u.value={},n.refresh(),i('已保存')}catch(e){";
        const end = html.indexOf(endMark, start);
        if (end < 0 || count(html, endMark) !== 1) throw new Error('map save end marker');
        const repl = "if(!__mIsLatest(h)){const __w='只能在最新楼层编辑：Memoria 写入的是当前进度';return i(__w),void __mNotify('warn',__w,h)}o.value=!0,c.value='正在保存…';try{await __mSaveLayout(v,a,m,n.stat,h);if(Ja(h)!==p)throw new Error('上下文已切换，请回原聊天核对保存结果');";
        html = html.slice(0, start) + repl + html.slice(end);
    } else {
        const endMark = "l.value=!1,i.value={},s.value='',t.refresh(),c('已保存')}";
        const end = html.indexOf(endMark, start);
        if (end < 0 || count(html, endMark) !== 1) throw new Error('relation save end marker');
        // __b: the baseline each draft started from (same rule as setField), so untouched stored fields are kept
        const repl = "if(!__mIsLatest(d)){const __w='只能在最新楼层编辑：Memoria 写入的是当前进度';return c(__w),void __mNotify('warn',__w,d)}n.value=!0,r.value='正在保存…';try{const __b={};for(const __k of Object.keys(a)){const __g=__edges.find(x=>{try{return Xl(x.from,x.to)===__k}catch{return!1}});__b[__k]=__g?(Ql(t.stat,__g.from,__g.to)??{关系性质:__g.missing?'':String(__g.label??'').trim(),备注:''}):null}await __mSaveRelations(a,o,t.stat,__b);";
        html = html.slice(0, start) + repl + html.slice(end);
    }
    log.push([name, 1]);
}
for (const left of ['updateVariablesWith', "'stat_data'", 'cglist@main', 'MVU']) {
    const c = count(html, left);
    if (left === "'stat_data'" ? c !== 3 : c !== 0) throw new Error(`leftover ${left}: ${c}`);
}
// prepend adapter (top level of the module script; v8 code is unchanged after it)
js0 = html.indexOf('<script type="module">') + '<script type="module">'.length;
html = html.slice(0, js0) + adapter + '\n' + html.slice(js0);

fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
fs.writeFileSync(path.join(root, 'dist/v11.decoded.html'), html);
const b64 = Buffer.from(html, 'utf8').toString('base64');
const script = { ...meta, id: V11_ID, scriptName: '姬姒-界面v11', disabled: false, replaceString: shell.replace('@@B64@@', b64) };
fs.writeFileSync(path.join(root, 'dist/姬姒-界面v11.regex.json'), JSON.stringify(script, null, 2));
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
console.log(JSON.stringify({ patches: log, decodedLen: html.length, replaceStringLen: script.replaceString.length, replaceStringSha256: sha(script.replaceString) }, null, 1));
