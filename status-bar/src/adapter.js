/* ==== 姬姒-界面v11: Memoria adapter (prepended to the v8 module script by src/build-v11.mjs) ====
 * Reads chat[i].variables[swipe].memoria_data.scene_ui = {ui_key: {ui_key, value}} instead of MVU stat_data.
 * Each row's value is the MVU-shaped subtree (世界/姬姒/人物/镜头/行动选项/本轮发生), so the rest of v8 runs unchanged.
 * Writes (map layout, relations) go through window.Memoria.tables.write instead of updateVariablesWith. JSON columns are
 * passed as values (objects): Memoria serializes them itself, a pre-stringified value would be stored double-encoded.
 * Every save ends in a visible note (__mNotify): 已保存 / 保存失败：<原因> / 只能在最新楼层编辑.
 * Aligned with Memoria tmp/v11-template-contract.md + frontend/tables/presets/companion-v11-settlements.js (sSceneUi).
 * __mNormalize() bridges the few places where the settlement's value shape differs from what v8 reads. */
const __M_CFG = {
    sceneTable: 't_scene_ui', sceneSqlName: 'scene_ui', keyCol: 'ui_key', valueCol: 'value',
    worldKey: '世界', peopleKey: '人物', lensKey: '镜头',
    nodesTable: 't_map_nodes', layoutCol: 'layout_json',
    charsTable: 't_characters', relationsCol: 'relations_json',
    // template default ui.keys (contract) -> MVU top-level names used by the v8 code; tracked characters are keyed by name (ui.char_key '{name}')
    alias: { world: '世界', people: '人物', cg: '镜头', actions: '行动选项', turn: '本轮发生' },
    // short CG slot names -> v8 lens names (only needed if the card's ui.cg_slots uses the short form)
    lens: { 外阴: '外阴镜头', 阴道: '阴道镜头', 子宫: '子宫镜头' },
    // sSceneUi 今日欢爱账 keys -> v8 keys
    daily: { 高潮: '高潮次数', 内射: '内射次数', 顶宫: '顶宫次数' },
    // optional body part renames (settlement part name -> v8 part name), e.g. { 唇瓣: '唇舌', 足踝: '脚' }; empty = names already match
    partAlias: {},
};
const __mBad = new Set(['__proto__', 'prototype', 'constructor']);
const __mObj = x => x !== null && typeof x === 'object' && !Array.isArray(x);
function __mParse(v) {
    if (typeof v !== 'string') return v;
    const t = v.trim();
    if (!/^[[{"]/.test(t)) return v;
    try { return JSON.parse(t); } catch { return v; }
}
function __mCanon(k) { return __M_CFG.alias[k] ?? k; }
function __mRows(raw) {
    const md = __mObj(raw) ? raw.memoria_data : null;
    if (!__mObj(md)) return null;
    const s = md[__M_CFG.sceneSqlName] ?? md[__M_CFG.sceneTable];
    return __mObj(s) ? s : null;
}
/** memoria_data.scene_ui rows -> MVU-shaped stat object. No stat_data fallback (proposal §A6). */
function __mUnpack(raw) {
    const rows = __mRows(raw);
    if (!rows) return {};
    const out = {};
    for (const [k, row] of Object.entries(rows)) {
        const key = __mObj(row) && typeof row[__M_CFG.keyCol] === 'string' && row[__M_CFG.keyCol].trim() ? row[__M_CFG.keyCol].trim() : k;
        if (__mBad.has(key)) continue;
        const raw0 = __mObj(row) && Object.hasOwn(row, __M_CFG.valueCol) ? row[__M_CFG.valueCol] : row;
        // copy: the source is Vue-reactive floor data and __mNormalize fills fields in place
        const val = typeof raw0 === 'string' ? __mParse(raw0) : raw0 !== null && typeof raw0 === 'object' ? JSON.parse(JSON.stringify(raw0)) : raw0;
        out[__mCanon(key)] = val;
    }
    const lens = out[__M_CFG.lensKey];
    if (__mObj(lens)) {
        const n = { ...lens };
        for (const [s, f] of Object.entries(__M_CFG.lens)) if (Object.hasOwn(n, s)) { if (!Object.hasOwn(n, f)) n[f] = n[s]; delete n[s]; }
        out[__M_CFG.lensKey] = n;
    }
    return __mNormalize(out);
}
/** Settlement value shape -> v8 shape (contract v11). Only fills what is missing, never overwrites. */
function __mNormalizeChar(ch, people) {
    if (!__mObj(ch)) return ch;
    const love = __mObj(ch.欢爱) ? ch.欢爱 : null;
    if (love) {
        const d = love.今日欢爱账;
        if (__mObj(d)) for (const [s, f] of Object.entries(__M_CFG.daily)) if (Object.hasOwn(d, s) && !Object.hasOwn(d, f)) d[f] = d[s];
        if (Object.hasOwn(love, '正在欢爱')) {
            if (!__mObj(love.欢爱特写)) love.欢爱特写 = {};
            if (!Object.hasOwn(love.欢爱特写, '正在欢爱')) love.欢爱特写.正在欢爱 = love.正在欢爱;
        }
        const st = love.交合经历?.对象统计;
        const book = people?.身份簿;
        if (__mObj(st) && __mObj(book)) {
            const named = {};
            for (const [k, v] of Object.entries(st)) {
                const nm = __mObj(book[k]) && typeof book[k].名称 === 'string' && book[k].名称.trim() && k !== 'user' ? book[k].名称.trim() : k;
                named[nm] = (Number(named[nm]) || 0) + (Number(__mUnwrap(v)) || 0);
            }
            love.交合经历.对象统计 = named;
        }
    }
    const body = __mObj(ch.身体) ? ch.身体 : null;
    if (body) {
        const r = body.生殖;
        if (__mObj(r) && !Object.hasOwn(r, '受孕后天数') && Object.hasOwn(r, '受后天数')) r.受孕后天数 = r.受后天数;
        const parts = body.娇躯感应;
        if (__mObj(parts)) {
            for (const [from, to] of Object.entries(__M_CFG.partAlias)) if (Object.hasOwn(parts, from) && !Object.hasOwn(parts, to)) parts[to] = parts[from];
            for (const v of Object.values(parts)) if (__mObj(v) && !Object.hasOwn(v, '感受描述') && Object.hasOwn(v, '触感描述')) v.感受描述 = v.触感描述;
        }
    }
    return ch;
}
const __M_TOP = new Set(['世界', '人物', '镜头', '行动选项', '本轮发生', '剧情', '幕后']);
function __mNormalize(out) {
    for (const [k, v] of Object.entries(out)) if (!__M_TOP.has(k) && __mObj(v) && (__mObj(v.情意) || __mObj(v.欢爱) || __mObj(v.身体))) __mNormalizeChar(v, out.人物);
    return out;
}
/** '文件夹/文件名' -> '文件名' (captions); URLs untouched. */
function __mBase(s) { return /^https?:\/\//i.test(s) ? s : s.slice(s.lastIndexOf('/') + 1); }
function __mUnwrap(v) { return Array.isArray(v) && v.length === 2 && typeof v[1] === 'string' ? v[0] : v; }
/** Memoria writes go to the current head, so editing is only allowed on the newest floor (later user floors are fine). */
function __mIsLatest(id) {
    try {
        const c = SillyTavern.chat;
        if (!Array.isArray(c) || !(id >= 0) || id >= c.length) return false;
        for (let i = id + 1; i < c.length; i++) if (!c[i]?.is_user) return false;
        return true;
    } catch { return false; }
}
async function __mApi() {
    const ok = x => !!x && !!x.tables && typeof x.tables.write === 'function' && typeof x.tables.read === 'function';
    let M = null;
    try { if (ok(window.Memoria)) M = window.Memoria; } catch {}
    if (!M && typeof waitGlobalInitialized === 'function') {
        try {
            await Promise.race([waitGlobalInitialized('Memoria'), new Promise(r => setTimeout(r, 3000))]);
            if (ok(window.Memoria)) M = window.Memoria;
        } catch {}
    }
    if (!M) { try { if (ok(window.parent?.Memoria)) M = window.parent.Memoria; } catch {} }
    if (!M) throw Object.assign(new ReferenceError('Memoria 未就绪'), { memoriaMissing: true });
    try { await M.ready; } catch {}
    return M;
}
async function __mView(M, t) { const r = await M.tables.read(t); return __mObj(r?.view) ? r.view : {}; }
/** Memoria decodes JSON cells on read, so a JSON column read back as a string means it was stored double-encoded. */
function __mAssertDecoded(v, what) {
    if (typeof v === 'string') throw new Error(`${what} 读回的是字符串（JSON 被重复编码），请检查 Memoria`);
}
/** Patch one scene_ui row (found by canonical name) so the floor variable reflects a manual edit before the next settlement. */
async function __mPatchScene(M, canonical, mutate) {
    const view = await __mView(M, __M_CFG.sceneTable);
    const key = Object.keys(view).find(k => __mCanon(view[k]?.[__M_CFG.keyCol] ?? k) === canonical);
    if (key === undefined) return false;
    const cur = __mParse(view[key]?.[__M_CFG.valueCol]);
    if (!__mObj(cur)) return false;
    const next = mutate(structuredClone(cur));
    await M.tables.write(__M_CFG.sceneTable, [{ op: 'update', key, values: { [__M_CFG.valueCol]: next } }]);
    return true;
}
function __mPos(p) {
    if (!__mObj(p)) return null;
    const x = Number(__mUnwrap(p.x)), y = Number(__mUnwrap(p.y));
    return p.x !== undefined && p.y !== undefined && Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}
const __mSame = (a, b) => (a === null || b === null ? a === b : a.x === b.x && a.y === b.y);
/** Map layout save (contract v11): t_map_nodes[child].layout_json = {x, y, …} (position in the parent's canvas);
 * t_map_nodes[zone].layout_json.mode = '手动' (layout mode of the zone as a parent). */
async function __mSaveLayout(zone, positions, before, stat, msgId) {
    if (!zone || __mBad.has(zone)) throw new Error('无效的地图节点ID');
    const book = stat?.世界?.地图?.地理?.节点簿;
    if (!__mObj(book) || !Object.hasOwn(book, zone)) throw new Error('当前地图分区已不存在，请重新打开地图');
    let fresh = {};
    try { fresh = __mUnpack(getVariables({ type: 'message', message_id: msgId })); } catch {}
    const freshPos = fresh?.世界?.地图?.图面?.[zone]?.节点位置;
    for (const id of Object.keys(positions)) {
        if (__mBad.has(id) || !Object.hasOwn(book, id) || __mUnwrap(book[id]?.上级) !== zone) throw new Error('节点层级已变化，请重新编辑');
        if (!__mSame(__mPos(__mObj(freshPos) ? freshPos[id] : null), before[id] ?? null)) throw new Error('坐标已被其他更新修改，请取消后重新编辑');
    }
    const M = await __mApi();
    const nodes = await __mView(M, __M_CFG.nodesTable);
    const lay = id => { const v = __mParse(nodes[id]?.[__M_CFG.layoutCol]); return __mObj(v) ? v : {}; };
    for (const id of [zone, ...Object.keys(positions)]) if (!__mObj(nodes[id])) throw new Error(`Memoria 地图节点表里找不到 ${id}，未写入`);
    const ops = [{ op: 'update', key: zone, values: { [__M_CFG.layoutCol]: { ...lay(zone), mode: '手动' } } }];
    for (const [id, p] of Object.entries(positions)) ops.push({ op: 'update', key: id, values: { [__M_CFG.layoutCol]: { ...lay(id), x: p.x, y: p.y } } });
    await M.tables.write(__M_CFG.nodesTable, ops);
    await __mPatchScene(M, __M_CFG.worldKey, w => {
        if (!__mObj(w.地图)) w.地图 = {};
        if (!__mObj(w.地图.图面)) w.地图.图面 = {};
        const z = __mObj(w.地图.图面[zone]) ? w.地图.图面[zone] : (w.地图.图面[zone] = {});
        z.布局模式 = '手动';
        z.节点位置 = { ...(__mObj(z.节点位置) ? z.节点位置 : {}) };
        for (const [id, p] of Object.entries(positions)) z.节点位置[id] = { x: p.x, y: p.y };
        return w;
    });
    const back = await __mView(M, __M_CFG.nodesTable);
    for (const id of [zone, ...Object.keys(positions)]) __mAssertDecoded(back[id]?.[__M_CFG.layoutCol], `地图节点 ${id}`);
    const rd = id => { const v = __mParse(back[id]?.[__M_CFG.layoutCol]); return __mObj(v) ? v : {}; };
    if (rd(zone).mode !== '手动') throw new Error('未读回手动布局状态，请检查 Memoria');
    for (const [id, p] of Object.entries(positions)) if (!__mSame(__mPos(rd(id)), p)) throw new Error('保存后未读回坐标，请检查 Memoria；当前草稿已保留');
}
/** 'rel_<from>_<to>' -> [from, to]. Ids may contain '_' (e.g. npc_a), so prefer the split where both sides are known people. */
function __mRelKey(k, known) {
    if (typeof k !== 'string' || !k.startsWith('rel_')) throw new Error(`非法关系键 ${k}`);
    const body = k.slice(4);
    const cuts = [];
    for (let i = body.indexOf('_'); i > 0; i = body.indexOf('_', i + 1)) if (i < body.length - 1) cuts.push([body.slice(0, i), body.slice(i + 1)]);
    if (!cuts.length) throw new Error(`非法关系键 ${k}`);
    return (known && cuts.find(([f, t]) => known.has(f) && known.has(t))) || cuts[0];
}
function __mKnownPeople(stat) {
    const s = new Set(['jisi', 'user']);
    const p = stat?.人物;
    if (__mObj(p?.身份簿)) for (const id of Object.keys(p.身份簿)) s.add(id);
    if (__mObj(p?.牵系簿)) for (const r of Object.values(p.牵系簿)) { if (typeof r?.主体 === 'string') s.add(r.主体); if (typeof r?.对象 === 'string') s.add(r.对象); }
    return s;
}
const __mRelBase = { 亲近: null, 信任: null, 恐惧: null, 利用价值: null, 受欢迎度: null, 价值判断: null };
/** Relation save (contract v11): t_characters[主体].relations_json = {对象id: {关系, 备注, 亲近, 信任, 恐惧, 利用价值, 受欢迎度, 价值判断, 最近变化}}.
 * shown = {rel_key: {关系性质, 备注}} the editor started from. A field equal to it was not touched by the user, so the
 * stored value is kept (the editor's baseline is empty when scene_ui 人物.牵系簿 has no entry for the pair). */
async function __mSaveRelations(drafts, time, stat, shown) {
    const known = __mKnownPeople(stat);
    const byFrom = {};
    for (const [k, d] of Object.entries(drafts)) {
        const [from, to] = __mRelKey(k, known);
        if (__mBad.has(from) || __mBad.has(to)) throw new Error('无效的人物ID');
        if ((from === 'jisi' && to === 'user') || from === to) throw new Error('jisi → user 由 姬姒.情意 结算，不可在此改写');
        (byFrom[from] ??= []).push([k, to, d]);
    }
    const M = await __mApi();
    const chars = await __mView(M, __M_CFG.charsTable);
    const ops = [], final = {};
    for (const [from, list] of Object.entries(byFrom)) {
        const row = chars[from];
        if (!__mObj(row)) throw new Error(`Memoria 人物表里找不到 ${from}，未写入`);
        const cur = __mParse(row[__M_CFG.relationsCol]);
        const rel = { ...(__mObj(cur) ? cur : {}) };
        for (const [k, to, d] of list) {
            const prev = __mObj(rel[to]) ? rel[to] : {};
            const { 关系性质: legacy, 更新时间: _t, ...keep } = prev;
            const base = __mObj(shown?.[k]) ? shown[k] : null;
            const stored = typeof prev.关系 === 'string' ? prev.关系 : typeof legacy === 'string' ? legacy : null;
            const 关系 = base && d.关系性质 === base.关系性质 && stored !== null ? stored : d.关系性质;
            const 备注 = base && d.备注 === base.备注 && typeof prev.备注 === 'string' ? prev.备注 : d.备注;
            final[k] = { 关系, 备注 };
            rel[to] = { 关系: '', 备注: '', ...__mRelBase, ...keep, 关系, 备注, 最近变化: '用户手动编辑' };
        }
        ops.push({ op: 'update', key: from, values: { [__M_CFG.relationsCol]: rel } });
    }
    await M.tables.write(__M_CFG.charsTable, ops);
    await __mPatchScene(M, __M_CFG.peopleKey, p => {
        p.牵系簿 = { ...(__mObj(p.牵系簿) ? p.牵系簿 : {}) };
        for (const k of Object.keys(drafts)) {
            const [from, to] = __mRelKey(k, known), f = final[k];
            p.牵系簿[k] = { 主体: from, 对象: to, 关系性质: '', 关系: '', 备注: '', ...__mRelBase, ...(__mObj(p.牵系簿[k]) ? p.牵系簿[k] : {}), 关系性质: f.关系, 关系: f.关系, 备注: f.备注, 最近变化: '用户手动编辑' };
        }
        return p;
    });
    const back = await __mView(M, __M_CFG.charsTable);
    for (const k of Object.keys(drafts)) {
        const [from, to] = __mRelKey(k, known), f = final[k];
        __mAssertDecoded(back[from]?.[__M_CFG.relationsCol], `人物 ${from} 的关系`);
        const r = __mParse(back[from]?.[__M_CFG.relationsCol])?.[to];
        if (!__mObj(r) || r.关系 !== f.关系 || r.备注 !== f.备注) throw new Error('保存后未读回关系，请检查 Memoria；当前草稿已保留');
    }
}
/* ---- visible save feedback: toastr (ST's, outside the iframe) + an in-iframe toast that is replayed if the iframe is
 * re-rendered right after the write (Memoria updates the floor variable, which can rebuild this message's iframe) ---- */
const __M_NOTE_KEY = 'jisiV11.lastSave';
function __mToastr() { try { if (window.toastr?.success) return window.toastr; } catch {} try { if (window.parent?.toastr?.success) return window.parent.toastr; } catch {} return null; }
function __mErrText(e) {
    if (e?.memoriaMissing) return '保存失败：Memoria 未连接，草稿未保存';
    // duck-typed: Memoria's errors come from the parent window's realm, where instanceof Error is false
    const m = e && typeof e === 'object' && typeof e.message === 'string' ? e.message.trim() : typeof e === 'string' ? e.trim() : '';
    return m ? `保存失败：${m}` : '保存失败，草稿已保留';
}
function __mToast(kind, text) {
    try {
        const doc = document;
        if (!doc?.body) return;
        let box = doc.getElementById('jisi-v11-toast');
        if (!box) {
            box = doc.createElement('div');
            box.id = 'jisi-v11-toast';
            box.setAttribute('role', 'status');
            box.setAttribute('aria-live', 'polite');
            box.style.cssText = 'position:fixed;z-index:2147483000;left:50%;top:12px;transform:translateX(-50%);max-width:86%;padding:5px 14px;border-radius:999px;font:12px/1.5 NaikaiFont-SemiBold,"Microsoft YaHei",sans-serif;box-shadow:0 2px 8px #5b3a3c33;cursor:pointer;transition:opacity .25s;pointer-events:auto';
            box.addEventListener('click', () => { box.style.opacity = '0'; });
            doc.body.appendChild(box);
        }
        const c = kind === 'ok' ? ['var(--jt-303,#fffcf8f5)', 'var(--jt-009,#f8bbd9)', 'var(--jt-262,#c76589)']
            : kind === 'warn' ? ['#fff8e6f5', '#e2b11f', '#8a6510'] : ['#fff1f2f5', '#e26d7f', '#b23a48'];
        box.style.background = c[0]; box.style.border = `1px solid ${c[1]}`; box.style.color = c[2];
        box.dataset.kind = kind;
        box.textContent = text;
        box.style.opacity = '1';
        clearTimeout(box.__t);
        box.__t = setTimeout(() => { box.style.opacity = '0'; }, kind === 'ok' ? 4000 : 9000);
    } catch {}
}
function __mNotify(kind, text, msgId) {
    __mToast(kind, text);
    const T = __mToastr();
    try { if (T) (kind === 'ok' ? T.success : kind === 'warn' ? T.warning : T.error).call(T, text, '姬姒-界面'); } catch {}
    try { sessionStorage.setItem(__M_NOTE_KEY, JSON.stringify({ kind, text, msgId: msgId ?? null, at: Date.now() })); } catch {}
}
(function __mReplayNote() {
    try {
        const raw = sessionStorage.getItem(__M_NOTE_KEY);
        if (!raw) return;
        const n = JSON.parse(raw);
        let id = -1; try { id = getCurrentMessageId(); } catch {}
        if (!n || Date.now() - n.at > 15000 || (n.msgId != null && n.msgId !== id)) return;
        sessionStorage.removeItem(__M_NOTE_KEY);
        const show = () => __mToast(n.kind, n.text);
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', show, { once: true }); else show();
    } catch {}
})();
try { window.__jisiV11 = { cfg: __M_CFG, unpack: __mUnpack, saveLayout: __mSaveLayout, saveRelations: __mSaveRelations, isLatest: __mIsLatest, notify: __mNotify, errText: __mErrText }; } catch {}
/* ==== end adapter ==== */
