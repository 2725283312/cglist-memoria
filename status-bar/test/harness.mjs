// Offline parity harness: render v8 (MVU stat_data) and v11 (Memoria memoria_data.scene_ui) in jsdom and compare the DOM.
// Usage: node test/harness.mjs [statFixture.json]   (default: test/fixtures/sample-stat.json)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { JSDOM, VirtualConsole } from 'jsdom';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rd = p => fs.readFileSync(p, 'utf8');
const VUE = rd(require.resolve('vue/dist/vue.global.js'));
const LODASH = rd(require.resolve('lodash/lodash.js'));
const JQUERY = rd(require.resolve('jquery/dist/jquery.js'));
const V8 = rd(path.join(root, 'src/v8.decoded.html'));
const V11 = rd(path.join(root, 'dist/v11.decoded.html'));
const statFile = process.argv[2] ?? path.join(root, 'test/fixtures/sample-stat.json');
const STAT = JSON.parse(rd(statFile));
const FIX = JSON.parse(rd(path.join(root, 'test/fixtures/sample-stat.json'))); // write-path tests always use the synthetic fixture
const sleep = ms => new Promise(r => setTimeout(r, ms));
const clone = x => JSON.parse(JSON.stringify(x));

// ---- emulate what the v11 settlement sSceneUi writes (Memoria frontend/tables/presets/companion-v11-settlements.js) ----
const CJK = { world: '世界', people: '人物', cg: '镜头', actions: '行动选项', turn: '本轮发生' };
const LENS = [['主画面', '主画面'], ['场景', '场景'], ['外阴镜头', '外阴'], ['阴道镜头', '阴道'], ['子宫镜头', '子宫']];
function contractChar(ch, people) {
    const c = clone(ch ?? {});
    const love = c.欢爱 ?? {};
    const d = love.今日欢爱账;
    if (d) for (const [long, short] of [['高潮次数', '高潮'], ['内射次数', '内射'], ['顶宫次数', '顶宫']]) if (long in d) { d[short] = d[long]; delete d[long]; }
    if (love.欢爱特写 && '正在欢爱' in love.欢爱特写) { love.正在欢爱 = love.欢爱特写.正在欢爱; delete love.欢爱特写.正在欢爱; }
    const st = love.交合经历?.对象统计;
    if (st) {
        const byName = Object.fromEntries(Object.entries(people?.身份簿 ?? {}).map(([id, p]) => [p?.名称, id]));
        love.交合经历.对象统计 = Object.fromEntries(Object.entries(st).map(([n, v]) => [byName[n] ?? n, v]));
    }
    const r = c.身体?.生殖;
    if (r && '受孕后天数' in r) { r.受后天数 = r.受孕后天数; delete r.受孕后天数; }
    for (const p of Object.values(c.身体?.娇躯感应 ?? {})) if (p && '感受描述' in p) { p.触感描述 = p.感受描述; delete p.感受描述; }
    return c;
}
function toSceneUi(stat, { stringValues = false, asciiKeys = true, shortLens = false } = {}) {
    const K = k => (asciiKeys ? k : CJK[k]);
    const cg = {};
    for (const [v8Key, short] of LENS) {
        const f = stat.镜头?.[v8Key];
        if (f !== undefined) cg[shortLens ? short : v8Key] = typeof f === 'string' && f && !f.includes('/') ? `${v8Key}/${f}` : f;
    }
    const people = clone(stat.人物 ?? {});
    for (const t of Object.values(people.牵系簿 ?? {})) if (t && '关系性质' in t) t.关系 = t.关系性质;
    const tree = { [K('world')]: stat.世界, 姬姒: contractChar(stat.姬姒, stat.人物), [K('people')]: people, [K('cg')]: cg, [K('actions')]: stat.行动选项, [K('turn')]: stat.本轮发生 };
    const rows = {};
    for (const [k, v] of Object.entries(tree)) if (v !== undefined) rows[k] = { ui_key: k, value: stringValues ? JSON.stringify(v) : clone(v) };
    return rows;
}

// ---- jsdom runtime with TavernHelper stubs ----
async function render(html, variables, { memoria = null, msgId = 5, chatLen = 6, clicks = true, before = null } = {}) {
    const a = html.indexOf('<script type="module">'), b = html.indexOf('</script>', a);
    const js = html.slice(a + '<script type="module">'.length, b);
    const page = html.slice(0, a) + html.slice(b + '</script>'.length);
    const virtualConsole = new VirtualConsole();
    virtualConsole.on('jsdomError', e => { if (!/Not implemented/.test(e.message)) console.error('[jsdom]', e.message); });
    const dom = new JSDOM(`<!DOCTYPE html><html>${page}</html>`, { runScripts: 'outside-only', pretendToBeVisual: true, url: 'http://localhost/', virtualConsole });
    const w = dom.window;
    const logs = [];
    w.console.warn = (...x) => logs.push(['warn', x.map(String).join(' ')]);
    w.console.error = (...x) => logs.push(['error', x.map(String).join(' ')]);
    w.requestIdleCallback = (cb) => w.setTimeout(() => cb({ didTimeout: false, timeRemaining: () => 50 }), 0);
    w.cancelIdleCallback = id => w.clearTimeout(id);
    w.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
    w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
    w.toastr = { success() {}, warning() {}, error() {}, info() {} };
    w.structuredClone ??= x => JSON.parse(JSON.stringify(x));
    const chat = Array.from({ length: chatLen }, (_, i) => ({ is_user: i % 2 === 1 && i !== msgId, swipe_id: 0, mes: '' }));
    chat[msgId] = { is_user: false, swipe_id: 0, mes: '<StatusPlaceHolderImpl/>' };
    w.SillyTavern = { chat, characterId: '0', groupId: null, getCurrentChatId: () => 'chat-1' };
    w.getVariables = () => clone(variables);
    w.getCurrentMessageId = () => msgId;
    w.getChatMessages = id => [{ message_id: id, swipe_id: 0 }];
    w.substitudeMacros = s => String(s).replaceAll('{{user}}', '阿明');
    w.eventOn = () => {};
    w.tavern_events = { MESSAGE_SWIPED: 'a', CHAT_CHANGED: 'b', GENERATION_STARTED: 'c', GENERATION_ENDED: 'd', GENERATION_STOPPED: 'e' };
    w.updateVariablesWith = async () => { throw new Error('updateVariablesWith must not be called by v11'); };
    if (memoria) w.Memoria = memoria;
    w.HTMLCanvasElement.prototype.getContext = () => null;
    w.console.info = () => {}; w.eval(VUE); w.eval(LODASH); w.eval(JQUERY);
    before?.(w);
    w.eval(js);
    const app = () => w.document.getElementById('app').innerHTML;
    // wait until the lazily mounted panels (requestIdleCallback chain) settle
    const settle = async () => { let prev = null; for (let i = 0; i < 40; i++) { await sleep(100); const cur = app(); if (cur === prev) return; prev = cur; } };
    await settle();
    const shots = [['initial', app()]];
    if (clicks) {
        // crawl: repeatedly click the first not-yet-clicked control (DOM order), same sequence for both builds.
        // Skipped: action buttons (write to the ST input box), theme toggle, save/cancel/edit controls.
        const SKIP = /act-btn|theme-toggle/;
        const SKIP_LABEL = /保存|取消|编辑|换路形|撤销|重置|排列|复制/;
        const sig = b => `${b.className}|${b.getAttribute('aria-label') || b.textContent.trim().slice(0, 16)}`;
        const done = new Set();
        for (let step = 0; step < 120; step++) {
            const cands = [...w.document.querySelectorAll('#app button, #app [role=tab], #app [role=button], #app [tabindex="0"]')]
                .filter(b => !b.disabled && !SKIP.test(b.className) && !SKIP_LABEL.test(sig(b)) && !done.has(sig(b)));
            const isBack = b => /back|close/.test(b.className) || /返回|关闭/.test(sig(b));
            const next = cands.find(b => !isBack(b)) ?? cands[0];
            if (!next) break;
            done.add(sig(next));
            next.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
            await settle();
            shots.push([`click#${step} ${sig(next)}`, app()]);
        }
    }
    return { w, dom, shots, logs, close: () => w.close() };
}

// v11's intentional text changes (labels that mentioned MVU) and the new asset repo
const NORMALIZE = [['cglist-memoria@main', 'cglist@main'], ['aria-label="人物关系图"', 'aria-label="MVU人物关系图"'], ['保存到Memoria', '保存到MVU'], ['不修改 Memoria。', '不修改真实酒馆MVU。']];
const norm = s => NORMALIZE.reduce((x, [a, b]) => x.split(a).join(b), s);
function firstDiff(a, b) { let i = 0; while (i < a.length && a[i] === b[i]) i++; return i; }

let failed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); if (!ok) failed++; };

async function parity(name, v8vars, v11vars, opts = {}) {
    const A = await render(V8, v8vars, opts), B = await render(V11, v11vars, opts);
    let ok = A.shots.length === B.shots.length, where = '';
    for (let i = 0; ok && i < A.shots.length; i++) {
        const x = norm(A.shots[i][1]), y = norm(B.shots[i][1]);
        if (x !== y) { ok = false; const d = firstDiff(x, y); where = `${A.shots[i][0]} @${d}\n  v8 : …${x.slice(Math.max(0, d - 160), d + 160)}\n  v11: …${y.slice(Math.max(0, d - 160), d + 160)}`; }
    }
    check(`parity: ${name}`, ok, `${A.shots.length} snapshots, ${A.shots.reduce((n, s) => n + s[1].length, 0)} chars` + (where ? '\n  ' + where : ''));
    const errs = B.logs.filter(l => l[0] === 'error' || /失败/.test(l[1]));
    if (errs.length) console.log('  v11 logs:', errs.slice(0, 5));
    A.close(); B.close();
    return { A, B };
}

// ---- 1. render parity ----
const base = { initialized_lorebooks: {}, schema: {} };
{
    const { A } = await (async () => {
        const r = await render(V8, { ...base, stat_data: STAT }, { clicks: false });
        const html = r.shots[0][1]; r.close();
        check('sanity: v8 renders data (地点 + 主画面 image)', html.includes(STAT.世界.地点.split('·').pop()) || html.includes('jisi'), '');
        check('sanity: v8 shows CG url from cglist', html.includes('cglist@main/') , '');
        return { A: r };
    })();
}
{
    const r = await render(V8, { ...base, stat_data: STAT });
    const all = r.shots.map(s => s[1]).join('\n');
    const btns = [...r.w.document.querySelectorAll('#app button')].map(b => (b.className + ':' + (b.getAttribute('aria-label') || b.textContent.trim().slice(0, 12))));
    if (process.env.PROBE) { console.log('buttons:', btns.join(' | ')); fs.mkdirSync(path.join(root, 'test/out'), { recursive: true }); r.shots.forEach(([n, h], i) => fs.writeFileSync(path.join(root, `test/out/v8-${String(i).padStart(2, '0')}.html`), `<!-- ${n} -->\n` + h)); }
    // only fields v8 actually renders (爱称簿/情事界线/性癖标签/情意试探/异样反应/适应阶段/评级/最熟对象 are read by the store but never displayed)
    const want = process.env.REAL ? {} : { 地点: STAT.世界.地点, 行动选项: STAT.行动选项[0], 人物关系: '林小雨', 关系性质: '师长', 地图节点: '公园', 衣着: '白色上衣', 随身物件: '口袋里', 特写: '示例特写一', 心底话: '今天天气不错' };
    const miss = Object.entries(want).filter(([, v]) => !all.includes(v)).map(([k]) => k);
    console.log(`coverage: fixture strings visible in v8 snapshots: ${Object.keys(want).length - miss.length}/${Object.keys(want).length}` + (miss.length ? ` (not reached: ${miss.join(', ')})` : ''));
    r.close();
}
await parity('contract default ui.keys (world/people/cg/actions/turn + 姬姒), values as objects', { ...base, stat_data: STAT }, { ...base, memoria_data: { scene_ui: toSceneUi(STAT) } });
await parity('values as JSON strings', { ...base, stat_data: STAT }, { ...base, memoria_data: { scene_ui: toSceneUi(STAT, { stringValues: true }) } });
await parity('姬姒 ui.keys override (世界/人物/镜头/…) + short CG slot names', { ...base, stat_data: STAT }, { ...base, memoria_data: { scene_ui: toSceneUi(STAT, { asciiKeys: false, shortLens: true }) } });
{
    const decoy = clone(STAT); decoy.世界.地点 = '不应出现的MVU地点'; decoy.镜头.主画面 = '大笑.webp';
    await parity('v11 ignores stat_data when memoria_data exists', { ...base, stat_data: STAT }, { ...base, stat_data: decoy, memoria_data: { scene_ui: toSceneUi(STAT) } });
}
{
    // contract rev2 lens row: {槽位: '文件夹/文件名'} for the 5 ui.cg_slots, '' when agent pick/rules/default all miss
    const s2 = clone(STAT); if (s2.镜头) s2.镜头.子宫镜头 = '';
    await parity('lens row (rev2): 5 slots as 文件夹/文件名, one empty slot', { ...base, stat_data: s2 }, { ...base, memoria_data: { scene_ui: toSceneUi(s2) } });
    const r = await render(V11, { ...base, memoria_data: { scene_ui: toSceneUi(s2) } }, { clicks: false });
    const html = r.shots[0][1]; r.close();
    const urls = [...html.matchAll(/https:\/\/cdn\.jsdelivr\.net\/gh\/2725283312\/[^"')\s]+/g)].map(m => decodeURIComponent(m[0]));
    const want = ['主画面', '场景'].filter(k => s2.镜头?.[k]).map(k => `cglist-memoria@main/${k}/${s2.镜头[k]}`);
    check('lens URLs resolve to cglist-memoria/<slot folder>/<file>', want.every(w => urls.some(x => x.includes(w))) && !urls.some(x => x.includes('/cglist@')), urls.filter(x => !/BBY|fonts/.test(x)).slice(0, 4).join(' '));
}
await parity('no data: empty stat_data vs no memoria_data', { ...base, stat_data: {} }, { ...base, stat_data: STAT });
{
    const r = await render(V11, { ...base, memoria_data: { scene_ui: toSceneUi(STAT) } }, { clicks: false });
    const html = r.shots[0][1];
    check('v11 image URLs use cglist-memoria', html.includes('cglist-memoria@main/') && !html.includes('/cglist@main'));
    check('v11 lens folder prefix -> same URL as v8', !STAT.镜头?.主画面 || html.includes(`cglist-memoria@main/${encodeURIComponent('主画面')}/${encodeURIComponent(STAT.镜头.主画面)}`));
    r.close();
}

// ---- 2. write paths against a fake Memoria ----
// Models Memoria's JSON columns: tables.write serializes view values (frontend/tables/doc.js encodeValue: JSON.stringify),
// tables.read returns them decoded once. A seed string for a JSON column is taken as the stored SQL text, so legacy
// double-encoded cells can be seeded as JSON.stringify(JSON.stringify(obj)).
const JSON_COLS = new Set(['layout_json', 'relations_json', 'value']);
function fakeMemoria(seed, { failWrite = null } = {}) {
    const enc = (c, v) => (JSON_COLS.has(c) && v !== null && v !== undefined ? JSON.stringify(v) : v);
    const dec = (c, v) => { if (!JSON_COLS.has(c) || typeof v !== 'string') return v; try { return JSON.parse(v); } catch { return v; } };
    const t = {}, writes = [];
    for (const [id, rows] of Object.entries(seed)) {
        t[id] = {};
        for (const [k, row] of Object.entries(rows)) t[id][k] = Object.fromEntries(Object.entries(row).map(([c, v]) => [c, typeof v === 'string' ? v : enc(c, v)]));
    }
    return {
        ready: Promise.resolve(),
        tables: {
            _t: t,
            async read(id) { return { view: Object.fromEntries(Object.entries(t[id] ?? {}).map(([k, row]) => [k, Object.fromEntries(Object.entries(row).map(([c, v]) => [c, clone(dec(c, v))]))])) }; },
            async write(id, changes) {
                if (failWrite) throw new Error(failWrite);
                writes.push([id, clone(changes)]);
                for (const c of changes) {
                    if (c.op !== 'update') throw new Error('only update expected');
                    if (!t[id]?.[c.key]) throw new Error(`no row ${id}/${c.key}`);
                    for (const [col, v] of Object.entries(c.values)) t[id][c.key][col] = enc(col, v);
                }
                return { ops: changes.length };
            },
        },
        _writes: writes,
    };
}
/** Stored SQL text of a JSON cell decodes to an object in one step (not to a string = double-encoded). */
const once = v => { const x = JSON.parse(v); return x !== null && typeof x === 'object' ? x : null; };
{
    const scene = toSceneUi(FIX);
    const M = fakeMemoria({
        t_scene_ui: scene,
        t_map_nodes: { city: { node_id: 'city', layout_json: { mode: '手动' } }, home: { node_id: 'home', layout_json: { x: 30, y: 40 } }, park: { node_id: 'park', layout_json: JSON.stringify(JSON.stringify({ x: 60, y: 55 })) }, cafe: { node_id: 'cafe', layout_json: {} }, living: { node_id: 'living', layout_json: {} } },
        t_characters: { npc_a: { char_id: 'npc_a', relations_json: { user: { 关系: '同学', 备注: '', 信任: 3, 更新时间: 'legacy' } } }, jisi: { char_id: 'jisi', relations_json: '{}' } },
    });
    const vars = { ...base, memoria_data: { scene_ui: scene } };
    const r = await render(V11, vars, { memoria: M, clicks: false });
    const api = r.w.__jisiV11;
    const stat = api.unpack(vars);
    check('unpack: CG slots + settlement shape normalized for v8', stat.镜头.外阴镜头 === `外阴镜头/${FIX.镜头.外阴镜头}` && stat.姬姒.欢爱.今日欢爱账.高潮次数 === FIX.姬姒.欢爱.今日欢爱账.高潮次数 && stat.姬姒.身体.生殖.受孕后天数 === FIX.姬姒.身体.生殖.受孕后天数 && stat.姬姒.欢爱.欢爱特写.正在欢爱 === false && 'user' in stat.姬姒.欢爱.交合经历.对象统计 /* v8 maps 'user' to the protagonist name itself */);
    // layout save
    await api.saveLayout('city', { park: { x: 70.5, y: 20 }, cafe: { x: 10, y: 90 } }, { park: { x: 60, y: 55 }, cafe: null }, stat, 5);
    const L = id => once(M.tables._t.t_map_nodes[id].layout_json) ?? {};
    check('layout: contract shape — zone {mode}, children {x,y}', L('city').mode === '手动' && !('节点位置' in L('city')) && L('park').x === 70.5 && L('park').y === 20 && L('cafe').y === 90 && L('home').x === 30);
    check('layout: JSON cells stored single-encoded (incl. a legacy double-encoded cell, repaired)', ['city', 'park', 'cafe'].every(id => once(M.tables._t.t_map_nodes[id].layout_json)) && !!once(M.tables._t.t_scene_ui.world.value),
        M.tables._t.t_map_nodes.park.layout_json);
    check('layout: writes pass objects for JSON columns (no pre-stringified values)', M._writes.every(([, ch]) => ch.every(c => Object.entries(c.values).every(([col, v]) => !JSON_COLS.has(col) || typeof v === 'object'))));
    const world = JSON.parse(M.tables._t.t_scene_ui.world.value);
    check('layout: scene_ui 世界 mirror patched', world.地图.图面.city.节点位置.park.x === 70.5 && world.地图.图面.city.布局模式 === '手动');
    let err = '';
    try { await api.saveLayout('city', { park: { x: 1, y: 1 } }, { park: { x: 99, y: 99 } }, stat, 5); } catch (e) { err = e.message; }
    check('layout: conflict with floor variable is rejected', /其他更新/.test(err), err);
    err = '';
    try { await api.saveLayout('city', { living: { x: 1, y: 1 } }, { living: null }, stat, 5); } catch (e) { err = e.message; }
    check('layout: node outside zone is rejected', /层级/.test(err), err);
    // relation save
    await api.saveRelations({ rel_npc_a_user: { 关系性质: '好友', 备注: '一起上课' }, rel_jisi_npc_a: { 关系性质: '朋友', 备注: '邻居家的孩子' } }, '2026-08-15 - Saturday - 08:30', stat);
    const raObj = once(M.tables._t.t_characters.npc_a.relations_json), rj = once(M.tables._t.t_characters.jisi.relations_json);
    check('relations: JSON cells stored single-encoded', !!raObj && !!rj && !!once(M.tables._t.t_scene_ui.people.value));
    check('relations: contract shape {关系, 备注, …} (keeps numbers, no 关系性质/更新时间)', raObj.user.关系 === '好友' && raObj.user.信任 === 3 && rj.npc_a.备注 === '邻居家的孩子' && !('关系性质' in raObj.user) && !('更新时间' in raObj.user));
    const people = JSON.parse(M.tables._t.t_scene_ui.people.value);
    check('relations: scene_ui 人物.牵系簿 mirror patched', people.牵系簿.rel_npc_a_user.关系性质 === '好友' && people.牵系簿.rel_jisi_npc_a.主体 === 'jisi');
    // untouched fields keep the stored value (editor baseline = shown); changed fields are written
    await api.saveRelations({ rel_npc_a_user: { 关系性质: '挚友', 备注: '' } }, 't', stat, { rel_npc_a_user: { 关系性质: '好友', 备注: '' } });
    let u = once(M.tables._t.t_characters.npc_a.relations_json).user;
    check('relations: unchanged 备注 (baseline empty) keeps the stored 备注', u.关系 === '挚友' && u.备注 === '一起上课', JSON.stringify(u));
    await api.saveRelations({ rel_npc_a_user: { 关系性质: '未记录标签', 备注: '新备注' } }, 't', stat, { rel_npc_a_user: { 关系性质: '未记录标签', 备注: '' } });
    u = once(M.tables._t.t_characters.npc_a.relations_json).user;
    check('relations: unchanged 关系 keeps the stored 关系, changed 备注 is written', u.关系 === '挚友' && u.备注 === '新备注', JSON.stringify(u));
    err = '';
    try { await api.saveRelations({ rel_jisi_user: { 关系性质: 'x', 备注: '' } }, 't', stat); } catch (e) { err = e.message; }
    check('relations: jisi → user is read-only', /情意/.test(err), err);
    // latest-floor guard
    check('isLatest: AI floor 5 of 6 is latest', api.isLatest(5) === true);
    r.w.SillyTavern.chat.push({ is_user: true }); check('isLatest: later user floor still ok', api.isLatest(5) === true);
    r.w.SillyTavern.chat.push({ is_user: false }); check('isLatest: later AI floor blocks editing', api.isLatest(5) === false);
    check('no updateVariablesWith call', !r.logs.some(l => /updateVariablesWith/.test(l[1])));
    r.close();
}
// ---- 3. visible save feedback, driven through the UI ----
const nodeSeed = () => Object.fromEntries(Object.keys(FIX.世界.地图.地理.节点簿).map(id => [id, { node_id: id, layout_json: {} }]));
const charSeed = () => ({ user: { char_id: 'user', relations_json: { jisi: { 关系: '妻子', 备注: '存储里的旧备注', 信任: null } } }, jisi: { char_id: 'jisi', relations_json: {} }, npc_a: { char_id: 'npc_a', relations_json: {} }, npc_b: { char_id: 'npc_b', relations_json: {} } });
async function uiSave(kind, { M = null, laterAiFloor = false } = {}) {
    const scene = toSceneUi(FIX), vars = { ...base, memoria_data: { scene_ui: scene } };
    const r = await render(V11, vars, { memoria: M, clicks: false });
    const w = r.w, d = w.document, toastr = [];
    w.toastr = { success: m => toastr.push(['success', m]), warning: m => toastr.push(['warning', m]), error: m => toastr.push(['error', m]), info() {} };
    if (laterAiFloor) w.SillyTavern.chat.push({ is_user: false });
    const lbl = b => b.getAttribute('aria-label') || b.textContent.trim();
    const btn = re => [...d.querySelectorAll('#app button')].find(b => re.test(lbl(b)));
    const click = async el => { if (!el) throw new Error('control not found'); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); await sleep(300); };
    const type = async (el, v) => { el.value = v; el.dispatchEvent(new w.Event('input', { bubbles: true })); el.dispatchEvent(new w.Event('change', { bubbles: true })); await sleep(200); };
    if (kind === 'map') {
        await click(btn(/^世界地图$/)); await click(btn(/地图工具/)); await click(btn(/编辑布局/));
        await type(d.querySelector('#app input.tools-coord[aria-label="节点X坐标"]'), '33');
        await click(btn(/保存到Memoria/));
    } else {
        await click(btn(/^人物关系$/)); await click(btn(/编辑关系/));
        await click(d.querySelector('#app [data-from="user"][data-to="jisi"]'));
        await type(d.querySelector('#app .relations-editor input'), '爱人');
        await click(btn(/^保存$/));
    }
    await sleep(800);
    const box = d.getElementById('jisi-v11-toast');
    const res = { toast: box?.textContent ?? '', kindOf: box?.dataset.kind ?? '', toastr, note: w.sessionStorage.getItem('jisiV11.lastSave') };
    r.close();
    return res;
}
{
    let M = fakeMemoria({ t_scene_ui: toSceneUi(FIX), t_map_nodes: nodeSeed(), t_characters: charSeed() });
    let f = await uiSave('map', { M });
    check('feedback map: success toast "已保存" + toastr.success', /^已保存/.test(f.toast) && f.kindOf === 'ok' && f.toastr.some(([k, m]) => k === 'success' && /已保存/.test(m)), JSON.stringify(f));
    check('feedback map: write landed single-encoded', M._writes.some(([t]) => t === 't_map_nodes') && Object.values(M.tables._t.t_map_nodes).every(r => !!once(r.layout_json)));
    f = await uiSave('relation', { M });
    const rel = once(M.tables._t.t_characters.user.relations_json).jisi;
    check('feedback relation: success toast "已保存" + toastr.success', /^已保存/.test(f.toast) && f.kindOf === 'ok' && f.toastr.some(([k]) => k === 'success'), JSON.stringify(f));
    check('relation via UI (missing edge, only 关系 typed): stored 备注 kept, 关系 written', rel.关系 === '爱人' && rel.备注 === '存储里的旧备注', JSON.stringify(rel));
    f = await uiSave('relation', { M: fakeMemoria({ t_scene_ui: toSceneUi(FIX), t_map_nodes: nodeSeed(), t_characters: charSeed() }, { failWrite: 'CONFLICT 表格已更新' }) });
    check('feedback: write failure -> "保存失败：<原因>" toast + toastr.error', f.toast === '保存失败：CONFLICT 表格已更新' && f.kindOf === 'err' && f.toastr.some(([k, m]) => k === 'error' && /保存失败：CONFLICT/.test(m)), JSON.stringify(f));
    f = await uiSave('map', { M: null });
    check('feedback: Memoria unavailable -> visible failure', /^保存失败：Memoria 未连接/.test(f.toast) && f.kindOf === 'err' && f.toastr.some(([k]) => k === 'error'), JSON.stringify(f));
    M = fakeMemoria({ t_scene_ui: toSceneUi(FIX), t_map_nodes: nodeSeed(), t_characters: charSeed() });
    f = await uiSave('map', { M, laterAiFloor: true });
    check('feedback: not the latest floor -> visible warning, nothing written', /只能在最新楼层编辑/.test(f.toast) && f.kindOf === 'warn' && f.toastr.some(([k]) => k === 'warning') && M._writes.length === 0, JSON.stringify(f));
    f = await uiSave('relation', { M, laterAiFloor: true });
    check('feedback relation: not the latest floor -> visible warning', /只能在最新楼层编辑/.test(f.toast) && f.kindOf === 'warn' && M._writes.length === 0, JSON.stringify(f));
    // the note survives an iframe rebuild right after the write (replayed once, same message, < 15 s)
    const replay = async note => {
        const r = await render(V11, { ...base, memoria_data: { scene_ui: toSceneUi(FIX) } }, { clicks: false, before: w => w.sessionStorage.setItem('jisiV11.lastSave', JSON.stringify(note)) });
        const box = r.w.document.getElementById('jisi-v11-toast'), out = [box?.textContent ?? '', r.w.sessionStorage.getItem('jisiV11.lastSave')]; r.close(); return out;
    };
    let [t1, left] = await replay({ kind: 'ok', text: '已保存：地图布局已写入 Memoria', msgId: 5, at: Date.now() });
    check('feedback: replayed after iframe re-render', t1 === '已保存：地图布局已写入 Memoria' && left === null, t1);
    [t1] = await replay({ kind: 'ok', text: '已保存：旧的', msgId: 5, at: Date.now() - 60000 });
    check('feedback: stale note not replayed', t1 === '');
    [t1] = await replay({ kind: 'ok', text: '已保存：别的楼', msgId: 3, at: Date.now() });
    check('feedback: note for another floor not replayed', t1 === '');
}
console.log(failed ? `\n${failed} check(s) FAILED` : '\nall checks passed');
process.exit(failed ? 1 : 0);
