// レシピの作成・編集。
import { html } from '../ui/html.js';
import { icon } from '../ui/icons.js';
import { bar, photo, num } from '../ui/parts.js';
import { go, toast, back, openSheet, closeSheet, confirmSheet } from '../ui/app.js';
import * as db from '../data/db.js';
import { addFiles, coverOfRecipe } from '../data/photos.js';
import { KINDS } from '../core/session.js';
import * as C from '../core/calc.js';
import { tempColor } from '../core/plan.js';
import * as R from '../data/research.js';
import * as V from '../core/versions.js';

/** 版ごとに持つ中身(配合・工程・個数・製法)。名前・写真・紹介文などはレシピに持つ */
const CONTENT = ['pieces', 'ingredients', 'steps', 'method'];
const VKEYS = ['versionId', 'versionLabel', 'isBest'];
const omit = (o, keys) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));

const blank = () => ({ name: '', pieces: 1, tags: [], method: '', intro: '', memo: '', favorite: false, ingredients: [{ name: '強力粉', role: 'flour', g: 300 }, { name: '水', role: 'liquid', g: 200 }, { name: '塩', role: 'salt', g: 6 }, { name: 'イースト', role: 'yeast', g: 3 }], steps: [] });
const TEMPLATE = [['mix', 'ミキシング', 15, 26], ['ferment', '一次発酵', 60, 28], ['divide', '分割・丸め', 10, 26], ['rest', 'ベンチタイム', 20, 26], ['shape', '成形', 15, 26], ['proof', '最終発酵', 45, 32], ['bake', '焼成', 20, 220]];
const METHODS = ['常温ストレート', '冷蔵オーバーナイト', 'ポーリッシュ種', '中種', '自家製酵母'];

const guessRole = (n) => (/粉|リスドォル|麦/.test(n) ? 'flour' : /水|牛乳|卵|豆乳|ヨーグルト/.test(n) ? 'liquid' : /塩/.test(n) ? 'salt' : /イースト|酵母|種/.test(n) ? 'yeast' : /糖|はちみつ|蜂蜜/.test(n) ? 'sugar' : /バター|油|オイル|ショートニング/.test(n) ? 'fat' : null);
const guessWater = (n) => (/牛乳/.test(n) ? 88 : /卵/.test(n) ? 75 : /ヨーグルト/.test(n) ? 88 : 100);

export default {
  nav: 'recipe', chrome: false, cls: 'redit has-dock', title: 'レシピの編集', manual: true,
  load({ params, query }) {
    const r = params.id !== 'new' && db.get('recipes', params.id);
    const draft = query.draft ? JSON.parse(sessionStorage.getItem('bakelog:draft') ?? '{}') : {};
    // ?ver= の版を直す(なければ CURRENT BEST)。trial=1 は試作を作った直後
    const ver = r && query.ver && R.version(query.ver)?.recipeId === r.id ? query.ver : r?.bestId ?? null;
    const out = r ? structuredClone(R.resolve(r, ver)) : { ...blank(), ...draft, id: db.uid(), createdAt: Date.now() };
    out.ingredients.forEach((i) => { i.id ??= db.uid(); });       // 工程の「使う材料」で指すための id(Ver.3.2)
    return { r: out, isNew: !r, dirty: false, ver, trial: !!query.trial, ng: [] };
  },
  view({ r, isNew, fo, ver, trial, ng }) {
    const v = !isNew && R.version(ver);
    const baked = v ? R.bakesOfVersion(v.id).length : 0;
    const flour = C.flourTotal(r.ingredients);
    const cover = coverOfRecipe(r);
    const pos = r.photoPos ?? { x: 50, y: 50 };
    const focusOpen = fo ?? !!r.photoPos;      // 開いたかどうかは画面の状態で持つ(ほかの欄を入力しても閉じない)
    const names = [...new Set([...db.all('materials').map((m) => m.name), ...db.all('recipes').flatMap((x) => x.ingredients.map((i) => i.name))])];
    return html`<header class="bar"><button class="ib" data-act="cancel" aria-label="閉じる">${icon('close')}</button><h1>${isNew ? 'レシピを追加' : trial ? '試作の配合と工程' : 'レシピの編集'}</h1></header>
      ${v ? html`<p class="re-ver" role="note"><b class="n">${v.label}</b>${r.isBest ? '(CURRENT BEST)' : ''}を直しています。${baked ? html`この版には製パン記録が <span class="n">${baked}</span>回あるため、配合や工程を変えると<b>新しい版</b>として保存します(${v.label} はそのまま残ります)。` : trial ? '材料と工程を、試したい内容に直してください。' : '名前や写真の変更は、どの版にも共通です。'}</p>` : ''}
      ${trial ? '' : html`<div class="re-ph">${photo(cover, { cls: 'r45', pos: r.photoPos })}<div class="adder"><label>${icon('camera')}撮影する<input class="sr" type="file" accept="image/*" capture="environment" data-onchange="cover"></label><label>${icon('image')}写真から選ぶ<input class="sr" type="file" accept="image/*" data-onchange="cover"></label></div></div>
      ${cover ? html`<section class="re-focus"><button class="re-focus-h" data-act="focusOpen" aria-expanded="${focusOpen}">${icon('image')}写真の切り抜く位置<small>${r.photoPos ? '調整済み' : '中央'}</small>${icon('down', 'chev')}</button>
        ${focusOpen ? html`
        <p class="sub">写真を押すと、その位置を中心に切り抜きます。詳細(横長)と一覧(ほぼ正方形)の見え方を下で確かめられます。</p>
        <div class="re-focus-src" data-act="focus">${photo(cover, { v: 'full', cls: 'natural', alt: '切り抜く位置を選ぶ写真' })}<i class="re-dot" style="left:${pos.x}%;top:${pos.y}%"></i></div>
        <div class="re-focus-prev"><figure>${photo(cover, { v: 'full', cls: 'pv-wide', pos })}<figcaption>詳細</figcaption></figure><figure>${photo(cover, { cls: 'pv-sq', pos })}<figcaption>一覧</figcaption></figure></div>
        ${r.photoPos ? html`<button class="btn quiet" data-act="focusReset">${icon('undo')}中央に戻す</button>` : ''}` : ''}</section>` : ''}
      <label class="field"><span>パンの名前</span><input class="in" value="${r.name}" data-oninput="t" data-k="name" autocomplete="off"></label>`}
      <div class="grid-2"><label class="field"><span>完成個数</span><span class="unit"><input class="in num" inputmode="numeric" value="${r.pieces}" data-oninput="n" data-k="pieces"><i>個</i></span></label>
        <label class="field"><span>発酵方法</span><select class="in" data-onchange="t" data-k="method"><option value="">未設定</option>${[...new Set([...METHODS, ...(r.method ? [r.method] : [])])].map((m) => html`<option ${m === r.method ? 'selected' : ''}>${m}</option>`)}</select></label></div>
      ${trial ? '' : html`<label class="field"><span>分類</span><input class="in" value="${(r.tags ?? []).join('、')}" placeholder="例:ハード系、惣菜" data-oninput="tags"><small>「、」で区切ると複数付けられます</small></label>
      <label class="field"><span>紹介文</span><textarea class="in" data-oninput="t" data-k="intro">${r.intro}</textarea></label>`}

      <section class="sec"><div class="sec-head"><h2>INGREDIENTS</h2><span class="n re-hyd">加水率 ${C.fmtPct(C.hydration(r.ingredients))}%</span></div>
        <datalist id="ing-names">${names.map((n) => html`<option value="${n}"></option>`)}</datalist>
        ${ingEditor(r, ng, flour)}</section>

      <section class="sec"><div class="sec-head"><h2>PROCESS</h2><span>${C.fmtDuration(C.totalSeconds(r.steps))}</span></div>
        ${r.steps.length ? html`<ol class="proc">${r.steps.map((s, i) => html`<li style="--c:${tempColor(s.temp)}"><span class="n proc-i">${i + 1}</span><button data-act="step" data-i="${i}"><h3>${s.name}</h3><p class="proc-m"><b>${C.fmtDuration(s.sec)}</b>${s.temp != null ? html`<b class="n">${s.temp}℃</b>` : ''}</p></button>${icon('next', 'go')}</li>`)}</ol>` : html`<p class="sub" style="margin-bottom:12px">工程を入れると、BAKING MODE と予定の逆算が使えます。</p>`}
        <div class="stack" style="margin-top:12px"><button class="btn" data-act="step" data-i="${r.steps.length}">${icon('plus')}工程を追加</button>${r.steps.length ? '' : html`<button class="btn" data-act="template">基本の7工程を入れる</button>`}</div></section>
      <label class="field"><span>メモ</span><textarea class="in" data-oninput="t" data-k="memo">${r.memo}</textarea></label>
      <div class="dock"><button class="btn primary big" data-act="save" ${r.name.trim() ? '' : 'disabled'}>保存する</button></div>`;
  },
  actions: {
    t(c, el) { c.state.r[el.dataset.k] = el.value; touch(c); },
    n(c, el) { c.state.r[el.dataset.k] = num(el.value); touch(c); },
    tags(c, el) { c.state.r.tags = el.value.split(/[、,，]/).map((s) => s.trim()).filter(Boolean); c.state.dirty = true; },
    ing(c, el) {
      const g = c.state.r.ingredients[el.dataset.i], k = el.dataset.k;
      const wasRef = C.isRef(g);
      g[k] = k === 'g' ? num(el.value) : el.value;
      if (k === 'name' && !C.isRef(g)) { const role = guessRole(g.name); if (role && !g.fixed) g.role = role; }
      if (k === 'role') g.fixed = true;
      // 前種(全量):別のグループを丸ごと入れる行。重さは持たない(二重に数えない)
      if (k === 'role' && C.isRef(g) && !wasRef) { g.ref = groupNames(c.state.r, c.state.ng).find((x) => x !== g.group) ?? ''; g.name = g.ref; g.g = null; }
      if (k === 'role' && !C.isRef(g) && wasRef) { delete g.ref; g.g = 0; g.name = ''; }
      if (k === 'ref') g.name = g.ref;
      if (k === 'group') { if (!g.group) delete g.group; sortByGroup(c); }
      if (g.role === 'liquid') g.waterPct = guessWater(g.name); else delete g.waterPct;
      touch(c);
    },
    addIng(c, el) {
      const list = c.state.r.ingredients, group = el.dataset.g || undefined;
      const row = { k: db.uid(), id: db.uid(), name: '', role: 'other', g: 0, ...(group ? { group } : {}) };
      const last = group ? list.findLastIndex((x) => x.group === group) : -1;
      if (last >= 0) list.splice(last + 1, 0, row); else list.push(row);
      c.state.ng = c.state.ng.filter((x) => x !== group);
      sortByGroup(c); touch(c);
      c.el.querySelector(`.re-ings li[data-key="i${row.k}"] [data-k=name]`)?.focus();
    },
    addGroup: (c) => groupSheet(c),
    grpName(c, el) {
      const from = el.dataset.g, to = el.value.trim();
      if (!to || to === from || groupNames(c.state.r, c.state.ng).includes(to)) { el.value = from; if (to && to !== from) toast(`「${to}」はすでにあります`); return; }
      for (const x of c.state.r.ingredients) { if (x.group === from) x.group = to; if (x.ref === from) { x.ref = to; if (x.name === from) x.name = to; } }
      c.state.ng = c.state.ng.map((x) => (x === from ? to : x));
      touch(c);
    },
    rmIng(c, el) { const list = c.state.r.ingredients, i = Number(el.dataset.i), [x] = list.splice(i, 1); keyAll(list); touch(c); toast(`${x.name || '材料'}を外しました`, { action: '取り消す', onAction: () => { list.splice(i, 0, x); touch(c); } }); },
    up(c, el) {                                                  // 同じグループの 1 つ上と入れ替える
      const list = c.state.r.ingredients, i = Number(el.dataset.i);
      const j = list.findLastIndex((x, k) => k < i && (x.group ?? '') === (list[i].group ?? ''));
      if (j < 0) return;
      keyAll(list); [list[j], list[i]] = [list[i], list[j]]; touch(c);
    },
    template(c) { c.state.r.steps = TEMPLATE.map(([kind, name, m, temp]) => ({ kind, name, sec: m * 60, temp, note: '', cue: '' })); touch(c); },
    step: (c, el) => stepSheet(c, Number(el.dataset.i)),
    focus(c, el, ev) {
      const img = el.querySelector('img');
      const b = (img ?? el).getBoundingClientRect();
      if (!b.width || !b.height) return;
      const clamp = (v) => Math.round(Math.min(100, Math.max(0, v)));
      c.state.r.photoPos = { x: clamp(((ev.clientX - b.left) / b.width) * 100), y: clamp(((ev.clientY - b.top) / b.height) * 100) };
      touch(c);
    },
    focusOpen(c) { c.state.fo = !(c.state.fo ?? !!c.state.r.photoPos); c.render(); },
    focusReset(c) { delete c.state.r.photoPos; touch(c); },
    async cover(c, el) {
      const files = [...el.files];
      el.value = '';
      const [p] = await addFiles(files, { kind: 'finish', recipeId: c.state.r.id });
      if (p) { c.state.r.photoId = p.id; delete c.state.r.photoPos; touch(c); }   // 写真を替えたら位置は中央から
    },
    async save(c) {
      const r = c.state.r;
      const out = { ...r, name: r.name.trim(), pieces: r.pieces > 0 ? r.pieces : 1, ingredients: r.ingredients.filter((i) => i.name.trim()).map(({ k, fixed, ...i }) => ({ ...i, name: i.name.trim() })) };
      // 消した材料を工程の「使う材料」から外す
      const ids = new Set(out.ingredients.map((i) => i.id));
      out.steps = out.steps.map((s) => (s.uses?.length ? { ...s, uses: s.uses.filter((id) => ids.has(id)) } : s));
      if (c.state.isNew) {
        await db.put('recipes', omit(out, VKEYS));
        await R.migrate();                                       // 最初の版(Ver.1.0 = CURRENT BEST)を作る
        go(`recipe/${r.id}`, { replace: true });
        return toast('レシピを保存しました');
      }
      // 名前・写真・紹介文などはレシピに保存する。配合・工程(版の中身)は、版の決まりに従って保存する
      const prev = db.get('recipes', r.id);
      const saveMeta = () => db.put('recipes', { ...prev, ...omit(out, [...CONTENT, ...VKEYS, 'bestId']) });   // サンプルを直したら、自分のデータになる(今までどおり)
      const v = R.version(c.state.ver);
      const changed = v && (V.hasChanges(v, out) || (v.method ?? '') !== (out.method ?? ''));
      if (!changed) { await saveMeta(); back(`recipe/${r.id}`); return toast('レシピを保存しました'); }
      if (R.editable(v)) {
        await saveMeta();
        await R.saveContent(v.id, out);
        if (c.state.trial) { go(`compare/${r.id}?a=${v.parentId ?? prev.bestId}&b=${v.id}&trial=1`, { replace: true }); return null; }
        // 直した版を表示する(BEST 以外の版なら ?v= を付ける。履歴の「戻る」だと BEST の画面に戻ってしまうため)
        if (v.id === prev.bestId) back(`recipe/${r.id}`); else go(`recipe/${r.id}?v=${v.id}`, { replace: true });
        return toast(`${v.label} を保存しました`);
      }
      return newVersionSheet(c, prev, v, out, saveMeta);
    },
    async cancel(c) {
      if (c.state.dirty && !await confirmSheet({ title: '変更を捨てますか', text: '保存していない変更があります。', yes: '変更を捨てる' })) return;
      // 試作を作った直後に何も変えずに閉じたら、作った下書きは残さない(元の版と同じ中身のため)
      const v = c.state.trial && R.version(c.state.ver);
      if (v && R.removable(v) && !V.hasChanges(R.version(v.parentId) ?? v, v)) { await db.del('versions', v.id); back(`recipe/${c.state.r.id}?tab=lab`); return toast('試作の下書きを取りやめました'); }
      back(c.state.isNew ? 'recipe' : `recipe/${c.state.r.id}`);
    },
  },
};
const touch = (c) => { c.state.dirty = true; c.render(); };

/**
 * 製パン記録がある版の配合・工程を変えたとき:元の版は書き換えず、新しい版として保存する。
 * BEST にするかは利用者が選ぶ(自動では変えない)
 */
function newVersionSheet(c, prev, v, out, saveMeta) {
  const suggested = V.nextLabel(R.versionsOf(prev.id), v);
  const n = R.bakesOfVersion(v.id).length;
  const isBest = v.id === prev.bestId;
  let label = '';
  openSheet({
    title: '新しい版として保存',
    view: () => html`<p class="lead"><b class="n">${v.label}</b> には製パン記録が <span class="n">${n}</span>回あるため、書き換えずに新しい版として保存します。${v.label} と、その記録はそのまま残ります。</p>
      <label class="field"><span>新しい版の名前<small>空のままなら「${suggested}」</small></span><input class="in" placeholder="${suggested}" autocomplete="off" data-oninput="label"></label>
      <button class="btn ${isBest ? 'primary' : ''} big wide" data-act="ok" data-best="1">${icon('star')}新しい版にして、CURRENT BEST にする</button>
      <button class="btn ${isBest ? '' : 'primary'} wide" data-act="ok" data-best="">新しい版として保存する(BEST は ${R.bestOf(prev)?.label ?? ''} のまま)</button>`,
    actions: {
      label: (x, el) => { label = el.value; },
      async ok(x, el) {
        closeSheet();
        await saveMeta();
        const nv = await R.createTrial(prev.id, v.id, { label });
        await R.saveContent(nv.id, out);
        await R.patchVersion(nv.id, { status: 'ready' });
        if (el.dataset.best) await R.setBest(prev.id, nv.id, 'レシピを編集して新しい版にした');
        c.state.dirty = false;
        if (el.dataset.best) back(`recipe/${prev.id}`); else go(`recipe/${prev.id}?v=${nv.id}`, { replace: true });
        toast(`${nv.label} として保存しました${el.dataset.best ? '(CURRENT BEST)' : ''}`);
      },
    },
  });
}
const keyAll = (list) => list.forEach((g) => { g.k ??= db.uid(); });

/* ------------------------------------------------ 材料グループ(Ver.3.2 §05) */
const groupNames = (r, ng = []) => [...new Set([...C.groupsOf(r.ingredients), ...ng])];
/** グループの材料が並ぶようにそろえる(グループのない材料が先、グループは最初に出てきた順) */
function sortByGroup(c) {
  const list = c.state.r.ingredients, order = ['', ...groupNames(c.state.r)];
  keyAll(list);
  const sorted = list.map((x, i) => [x, i]).sort(([a, i], [b, j]) => order.indexOf(a.group ?? '') - order.indexOf(b.group ?? '') || i - j).map(([x]) => x);
  list.splice(0, list.length, ...sorted);
}

/** 材料の編集。グループのないレシピは今までどおりの 1 つの表 */
function ingEditor(r, ng, flour) {
  const groups = groupNames(r, ng);
  const roleOpts = (g) => html`${Object.entries(C.ROLES).map(([k, l]) => html`<option value="${k}" ${k === g.role ? 'selected' : ''}>${l}</option>`)}${groups.length > 1 || C.isRef(g) ? html`<option value="${C.REF}" ${C.isRef(g) ? 'selected' : ''}>前種(全量)</option>` : ''}`;
  const row = (g, i) => html`<li data-key="i${g.k ?? i}"><div class="re-l1">${C.isRef(g)
    ? html`<select class="in" aria-label="入れる前種" data-onchange="ing" data-i="${i}" data-k="ref">${groups.filter((x) => x !== g.group).map((x) => html`<option ${x === g.ref ? 'selected' : ''}>${x}</option>`)}</select><span class="re-all">全量 <b class="n">${C.fmtG(C.refWeight(r.ingredients, g))}</b>g</span>`
    : html`<input class="in" list="ing-names" aria-label="材料名" placeholder="材料名" value="${g.name}" data-oninput="ing" data-i="${i}" data-k="name"><span class="unit"><input class="in num" inputmode="decimal" aria-label="重さ" value="${g.g || ''}" placeholder="0" data-oninput="ing" data-i="${i}" data-k="g"><i>g</i></span>`}</div>
    <div class="re-l2 ${groups.length ? 'grp' : ''}"><select class="in" aria-label="役割" data-onchange="ing" data-i="${i}" data-k="role">${roleOpts(g)}</select>
      ${groups.length ? html`<select class="in re-grp" aria-label="グループ" data-onchange="ing" data-i="${i}" data-k="group"><option value="">グループなし</option>${groups.map((x) => html`<option ${x === g.group ? 'selected' : ''}>${x}</option>`)}</select>` : html`<span class="n">${g.role === 'filling' ? '' : `${C.fmtPct(C.bakersPct(g.g, flour))}%`}</span>`}
      <button class="ib" data-act="up" data-i="${i}" aria-label="${g.name}を上へ" ${r.ingredients.some((x, k) => k < i && (x.group ?? '') === (g.group ?? '')) ? '' : 'disabled'}>${icon('up2')}</button><button class="ib" data-act="rmIng" data-i="${i}" aria-label="${g.name}を削除">${icon('trash')}</button></div></li>`;
  const rows = r.ingredients.map((g, i) => [g, i]);
  if (!groups.length) {
    return html`<ul class="re-ings">${rows.map(([g, i]) => row(g, i))}</ul>
      <div class="row-2 re-add"><button class="btn" data-act="addIng">${icon('plus')}材料を追加</button><button class="btn quiet" data-act="addGroup">前種などに分ける</button></div>`;
  }
  const loose = rows.filter(([g]) => !g.group);
  return html`${loose.length ? html`<ul class="re-ings">${loose.map(([g, i]) => row(g, i))}</ul>` : ''}
    ${groups.map((name) => html`<div class="re-gh" data-key="g-${name}"><label><span class="sr">グループ名</span><input class="in" value="${name}" data-onchange="grpName" data-g="${name}" autocomplete="off"></label><span class="n">${C.fmtTotal(r.ingredients.filter((x) => x.group === name && !C.isRef(x)).reduce((a, x) => a + (x.g || 0), 0))}g</span></div>
      <ul class="re-ings">${rows.filter(([g]) => g.group === name).map(([g, i]) => row(g, i))}</ul>
      <button class="btn quiet wide re-gadd" data-act="addIng" data-g="${name}">${icon('plus')}${name}に材料を追加</button>`)}
    <button class="btn wide" data-act="addGroup">${icon('plus')}グループを追加</button>`;
}

/** グループを足す。初めて分けるときは、今の材料を「本生地」にまとめる。前種らしい名前なら先頭に置き、本生地に「全量」の行を入れる */
function groupSheet(c) {
  const r = c.state.r, first = !groupNames(r, c.state.ng).length;
  let name = first ? '前種' : '';
  openSheet({
    title: first ? '前種などに分ける' : 'グループを追加',
    view: () => html`${first ? html`<p class="lead">前種・本生地・フィリングなど、材料をまとまりごとに分けます。今の材料は「本生地」にまとめます。前種の粉や水も、レシピ全体の加水率に含めて計算します。</p>` : ''}
      <label class="field"><span>グループの名前</span><input class="in" value="${name}" placeholder="例:ビガ種、本生地、フィリング" autocomplete="off" data-oninput="name"></label>
      <button class="btn primary big wide" data-act="ok">追加する</button>`,
    actions: {
      name: (x, el) => { name = el.value; },
      ok() {
        const n = name.trim();
        if (!n) return toast('名前を入れてください');
        if (groupNames(r, c.state.ng).includes(n)) return toast(`「${n}」はすでにあります`);
        const list = r.ingredients;
        if (first) for (const x of list) x.group ??= '本生地';
        const pre = /種|ポーリッシュ|ルヴァン/.test(n);
        const row = { k: db.uid(), id: db.uid(), name: '', role: 'flour', g: 0, group: n };
        if (pre) {
          list.unshift(row);
          const main = groupNames(r).find((x) => x !== n);
          if (main && !list.some((x) => C.isRef(x) && x.ref === n)) list.splice(list.findIndex((x) => x.group === main), 0, { k: db.uid(), id: db.uid(), name: n, role: C.REF, ref: n, g: null, group: main });
        } else list.push(row);
        closeSheet(); sortByGroup(c); touch(c);
        c.el.querySelector(`.re-ings li[data-key="i${row.k}"] [data-k=name]`)?.focus();
      },
    },
  });
}

/** 空の項目は持たない(版の比較で「変更」にならないように) */
const DETAIL_KEYS = ['tempTo', 'minSec', 'maxSec', 'todo', 'uses', 'caution', 'cue', 'photoId'];
const cleanStep = (s) => { for (const k of DETAIL_KEYS) if (s[k] == null || s[k] === '' || (Array.isArray(s[k]) && !s[k].length)) delete s[k]; return s; };

function stepSheet(c, i) {
  const list = c.state.r.steps, isNew = i >= list.length;
  const s = isNew ? { kind: 'ferment', name: '', sec: 3600, temp: 26, note: '', cue: '', remind: null } : structuredClone(list[i]);
  let h = Math.floor(s.sec / 3600), m = Math.round((s.sec % 3600) / 60);
  // くわしく(任意):入っている項目があれば開いておく。時間の幅は、3 時間以上の工程は「時間」、それより短い工程は「分」で入れる
  let open = DETAIL_KEYS.some((k) => k !== 'cue' && s[k] != null && s[k] !== '' && !(Array.isArray(s[k]) && !s[k].length));
  const unit = s.sec >= 3 * 3600 ? 3600 : 60;
  const inUnit = (sec) => (sec ? String(Number((sec / unit).toFixed(2))) : '');
  const ings = c.state.r.ingredients.filter((x) => x.name.trim() || C.isRef(x));
  const groups = C.groupsOf(ings);
  const chip = (x) => html`<button class="chip" aria-pressed="${(s.uses ?? []).includes(x.id)}" data-act="use" data-id="${x.id}">${x.name}${C.isRef(x) ? '(全量)' : ''}</button>`;
  const picker = () => (groups.length
    ? html`${[...(ings.some((x) => !x.group) ? [''] : []), ...groups].map((g) => html`<p class="re-uh"><b>${g || 'グループなし'}</b><button class="btn sm2" data-act="useAll" data-g="${g}">すべて</button></p><div class="chips wrap">${ings.filter((x) => (x.group ?? '') === g).map(chip)}</div>`)}`
    : html`<div class="chips wrap">${ings.map(chip)}</div>`);
  openSheet({
    title: isNew ? '工程を追加' : '工程の編集',
    view: () => html`<label class="field"><span>種類</span><select class="in" data-onchange="kind">${Object.entries(KINDS).map(([k, v]) => html`<option value="${k}" ${k === s.kind ? 'selected' : ''}>${v.label}</option>`)}</select></label>
      <label class="field"><span>工程の名前</span><input class="in" value="${s.name}" placeholder="${KINDS[s.kind].label}" data-oninput="t" data-k="name"></label>
      <div class="grid-3"><label class="field"><span>時間</span><span class="unit"><input class="in num" inputmode="numeric" value="${h}" data-oninput="h"><i>時間</i></span></label><label class="field"><span>分</span><span class="unit"><input class="in num" inputmode="numeric" value="${m}" data-oninput="m"><i>分</i></span></label><label class="field"><span>温度</span><span class="unit"><input class="in num" inputmode="decimal" value="${s.temp ?? ''}" data-oninput="temp"><i>℃</i></span></label></div>
      <label class="field"><span>作業の内容</span><textarea class="in" data-oninput="t" data-k="note">${s.note}</textarea></label>
      <label class="field"><span>完了の目安</span><input class="in" value="${s.cue ?? ''}" placeholder="${KINDS[s.kind].check ? '例:約1.5倍' : '例:生地を伸ばすと薄い膜ができる'}" data-oninput="t" data-k="cue"></label>
      <button class="btn fold wide" data-act="more" aria-expanded="${open}">くわしく(任意)<small>手順・使う材料・注意・温度と時間の幅・参考写真</small>${icon('down', 'chev')}</button>
      ${open ? html`<div class="fold-in re-more">
        <label class="field"><span>作業手順<small>1 行に 1 つ。製パン中にチェックできます(チェックしなくても進めます)</small></span><textarea class="in" rows="4" data-oninput="todo" placeholder="例:ビガ種を細かくちぎる">${(s.todo ?? []).join('\n')}</textarea></label>
        ${ings.length ? html`<div class="field"><span class="flabel">使う材料<small>製パン中、この工程で量る材料として出します</small></span>${picker()}</div>` : ''}
        <label class="field"><span>注意(POINT)</span><textarea class="in" rows="2" data-oninput="t" data-k="caution" placeholder="例:前の水が吸収されてから次の水を加える">${s.caution ?? ''}</textarea></label>
        <div class="grid-2"><label class="field"><span>目標温度の上限</span><span class="unit"><input class="in num" inputmode="decimal" value="${s.tempTo ?? ''}" placeholder="なし" data-oninput="tempTo"><i>℃</i></span></label></div>
        <div class="grid-2"><label class="field"><span>最短の時間</span><span class="unit"><input class="in num" inputmode="decimal" value="${inUnit(s.minSec)}" placeholder="なし" data-oninput="range" data-k="minSec"><i>${unit === 3600 ? '時間' : '分'}</i></span></label><label class="field"><span>最長の時間</span><span class="unit"><input class="in num" inputmode="decimal" value="${inUnit(s.maxSec)}" placeholder="なし" data-oninput="range" data-k="maxSec"><i>${unit === 3600 ? '時間' : '分'}</i></span></label></div>
        <div class="field"><span class="flabel">参考写真</span>${s.photoId && db.get('photos', s.photoId) ? html`<div class="re-sp">${photo(db.get('photos', s.photoId), { cls: 'r45' })}<button class="btn quiet" data-act="rmPhoto">${icon('trash')}写真を外す</button></div>` : html`<div class="adder"><label>${icon('camera')}撮影する<input class="sr" type="file" accept="image/*" capture="environment" data-onchange="sphoto"></label><label>${icon('image')}写真から選ぶ<input class="sr" type="file" accept="image/*" data-onchange="sphoto"></label></div>`}</div>
      </div>` : ''}
      ${s.kind === 'proof' || s.kind === 'ferment' ? html`<label class="switch"><span>終わる前に予熱を知らせる<small>20分前に声をかけます</small></span><input type="checkbox" data-onchange="remind" ${s.remind ? 'checked' : ''}></label>` : ''}
      <div class="stack" style="margin-top:20px"><button class="btn primary big" data-act="ok">決定</button>
      ${isNew ? '' : html`<div class="row-2"><button class="btn" data-act="mv" data-d="-1" ${i ? '' : 'disabled'}>${icon('up2')}上へ</button><button class="btn" data-act="mv" data-d="1" ${i < list.length - 1 ? '' : 'disabled'}>${icon('down2')}下へ</button></div><button class="btn danger" data-act="rm">${icon('trash')}工程を削除</button>`}</div>`,
    actions: {
      kind(x, el) { s.kind = el.value; x.render(); },
      t: (x, el) => { s[el.dataset.k] = el.value; },
      h: (x, el) => { h = num(el.value); }, m: (x, el) => { m = num(el.value); },
      temp: (x, el) => { s.temp = el.value === '' ? null : num(el.value); },
      tempTo: (x, el) => { s.tempTo = el.value === '' ? null : num(el.value); },
      range: (x, el) => { s[el.dataset.k] = el.value === '' ? null : Math.round(num(el.value) * unit); },
      todo: (x, el) => { s.todo = el.value.split('\n').map((t) => t.trim()).filter(Boolean); },
      more: (x) => { open = !open; x.render(); },
      use(x, el) { const id = el.dataset.id, u = s.uses ?? []; s.uses = u.includes(id) ? u.filter((y) => y !== id) : [...u, id]; x.render(); },
      useAll(x, el) {
        const ids = ings.filter((y) => (y.group ?? '') === el.dataset.g).map((y) => y.id), u = s.uses ?? [];
        s.uses = ids.every((id) => u.includes(id)) ? u.filter((id) => !ids.includes(id)) : [...new Set([...u, ...ids])];
        x.render();
      },
      async sphoto(x, el) { const files = [...el.files]; el.value = ''; const [p] = await addFiles(files, { kind: 'process', recipeId: c.state.r.id }); if (p) { s.photoId = p.id; x.render(); } },
      rmPhoto(x) { s.photoId = null; x.render(); },
      remind: (x, el) => { s.remind = el.checked ? { beforeSec: 1200, text: 'オーブンを予熱', sec: 1200 } : null; },
      ok() {
        s.sec = h * 3600 + m * 60; s.name = s.name.trim() || KINDS[s.kind].label;
        if (s.minSec && s.maxSec && s.minSec > s.maxSec) return toast('最短の時間が最長の時間より長くなっています');
        // 使う材料はレシピの材料の順に並べる
        if (s.uses?.length) s.uses = c.state.r.ingredients.map((y) => y.id).filter((id) => s.uses.includes(id));
        list[i] = cleanStep(s); closeSheet(); touch(c);
      },
      mv(x, el) { const j = i + Number(el.dataset.d); [list[i], list[j]] = [list[j], list[i]]; closeSheet(); touch(c); },
      rm() { const [gone] = list.splice(i, 1); closeSheet(); touch(c); toast(`${gone.name}を外しました`, { action: '取り消す', onAction: () => { list.splice(i, 0, gone); touch(c); } }); },
    },
  });
}
