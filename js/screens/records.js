// クイック記録・製パン記録の一覧と詳細・写真の整理。
import { html } from '../ui/html.js';
import { icon, pips } from '../ui/icons.js';
import { photo, bar, secHead, empty, fmtDay, fmtTime, fmtShort, toLocal, num, tempText, sameDay, pager } from '../ui/parts.js';
import { go, openSheet, closeSheet, toast, back } from '../ui/app.js';
import * as db from '../data/db.js';
import * as P from '../data/photos.js';
import { CHECKS } from '../core/session.js';
import { tempColor } from '../core/plan.js';
import { fmtDuration, fmtG, fmtPct, hydration, scaleIngredients } from '../core/calc.js';
import { buzz } from '../ui/device.js';
import { openViewer } from './gallery.js';
import { addToFreezer } from './freezer.js';
import * as R from '../data/research.js';
import { bakeLab, bakeRatings, detailFields, hasDetail, nextRate, bestSheet } from './lab.js';

const RATE_WORDS = ['', 'もう一度', 'まずまず', 'よい', 'とてもよい', '最高'];
const rateWord = (n) => (!n ? '' : Number.isInteger(n) ? RATE_WORDS[n] : n.toFixed(1));
/** 総合評価(0.5 刻み。同じものをもう一度押すと 0.5 下がり、もう一度で未評価) */
const rate = (n) => html`<div class="rate half" role="group" aria-label="総合評価">${[1, 2, 3, 4, 5].map((i) => html`<button type="button" class="${n >= i ? 'on' : n >= i - 0.5 ? 'half' : ''}" aria-pressed="${n === i || n === i - 0.5}" aria-label="${i} ${RATE_WORDS[i]}" data-act="rate" data-n="${i}"><i></i></button>`)}</div>`;

const adder = (kind, big = false) => html`<div class="adder ${big ? 'big' : ''}"><label>${icon('camera')}撮影する<input class="sr" type="file" accept="image/*" capture="environment" data-onchange="files" data-kind="${kind}"></label><label>${icon('image')}写真から選ぶ<input class="sr" type="file" accept="image/*" multiple data-onchange="files" data-kind="${kind}"></label></div>`;

/* ------------------------------------------------ クイック記録(名前・写真・個数・評価・ひとこと) */
export const quick = {
  nav: 'bake', chrome: false, cls: 'quickrec has-dock', title: 'クイック記録', manual: true,
  load({ params, query }) {
    const b = params.id && db.get('bakes', params.id);
    const last = db.all('recipes').sort((a, z) => lastBaked(z.id) - lastBaked(a.id)).slice(0, 5);
    return b ? { b: structuredClone(b), existing: true, recipes: last, more: hasDetail(b), justDone: !!query?.done } : { b: { id: db.uid(), name: '', recipeId: null, pieces: 0, rating: 0, comment: '', date: Date.now() }, existing: false, recipes: last };
  },
  view({ b, existing, recipes, busy, more, justDone }) {
    const shots = P.photosOfBake(b.id);
    return html`<header class="bar"><button class="ib" data-act="cancel" aria-label="閉じる">${icon('close')}</button><h1>${existing ? '焼き上がりの記録' : 'クイック記録'}</h1></header>
      ${justDone ? html`<p class="done-banner" role="status"><svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="17"/><path d="m12.500 20.500 5 5 10-11"/></svg><span><b>焼き上がりました</b><small>工程の記録は保存済みです。写真と評価を残しましょう。</small></span></p>` : ''}
      ${shots.length ? html`<div class="q-shots">${shots.map((p) => html`<button data-act="shot" data-id="${p.id}" data-key="${p.id}" aria-label="写真の設定">${photo(p, { cls: 'r45' })}<em>${P.PHOTO_KINDS[p.kind]}</em></button>`)}</div>` : ''}
      ${adder('finish')}${busy ? html`<p class="sub" role="status">写真を保存しています</p>` : ''}
      ${!existing && recipes.length ? html`<div class="field"><span class="flabel">最近のレシピから選ぶ<small>名前と個数が入ります</small></span><div class="chips scroll q-recent">${recipes.map((r) => html`<button class="chip" aria-pressed="${b.recipeId === r.id}" data-act="pick" data-id="${r.id}">${b.recipeId === r.id ? icon('check') : ''}${r.name}</button>`)}</div></div>` : ''}
      <label class="field"><span>パンの名前</span><input class="in" value="${b.name}" placeholder="例:ベーコンエピ" enterkeyhint="done" autocomplete="off" data-oninput="name"></label>
      <div class="field"><span class="flabel">制作個数</span><div class="stepper wide"><button data-act="pc" data-d="-1" aria-label="減らす">${icon('minus')}</button><label><span class="sr">個数</span><input inputmode="numeric" value="${b.pieces || ''}" placeholder="0" data-oninput="pieces"><small>個</small></label><button data-act="pc" data-d="1" aria-label="増やす">${icon('plus')}</button></div></div>
      <div class="field"><span class="flabel">総合評価 <b>${rateWord(b.rating)}</b></span>${rate(b.rating)}</div>
      <label class="field"><span>一言メモ</span><input class="in" value="${b.comment}" placeholder="例:底がかりかりに焼けた" enterkeyhint="done" data-oninput="comment"></label>
      <button class="btn quiet wide fold" data-act="more" aria-expanded="${!!more}">くわしく記録する<small>任意</small>${icon('down', 'chev')}</button>
      ${more ? html`<div class="fold-in">${detailFields(b)}</div>` : ''}
      ${existing ? bakeLab(b, { viaSave: true }) : ''}
      <p class="hint">温度や発酵の条件は、保存したあとに記録の画面から追記できます。</p>
      <div class="dock"><button class="btn primary big" data-act="save" ${b.name.trim() ? '' : 'disabled'}>保存する</button></div>`;
  },
  actions: {
    name(c, el) { c.state.b.name = el.value; c.render(); },
    comment: (c, el) => { c.state.b.comment = el.value; },
    pieces: (c, el) => { c.state.b.pieces = num(el.value); },
    pc(c, el) { const b = c.state.b; b.pieces = Math.max(0, (b.pieces || 0) + Number(el.dataset.d)); buzz(8); c.render(); c.el.querySelector('.stepper input').value = b.pieces || ''; },
    rate(c, el) {
      const n = Number(el.dataset.n), b = c.state.b, k = el.dataset.k;
      if (k) b.ratings = { ...(b.ratings ?? {}), [k]: nextRate(b.ratings?.[k] ?? 0, n) };   // くわしい評価は 0.5 刻み
      else b.rating = nextRate(b.rating ?? 0, n);
      buzz(10); c.render();
    },
    more: (c) => c.set({ more: !c.state.more }),
    t: (c, el) => { c.state.b[el.dataset.k] = el.value; },
    mkBestOf: (c, el) => bestSheet(db.get('recipes', c.state.b.recipeId), el.dataset.v, { after: () => c.render() }),
    pick(c, el) {
      const r = db.get('recipes', el.dataset.id), b = c.state.b;
      Object.assign(b, { recipeId: r.id, name: r.name, pieces: r.pieces, ingredients: r.ingredients });
      c.render();
      c.el.querySelector('[data-oninput=name]').value = r.name;
      c.el.querySelector('.stepper input').value = b.pieces;
    },
    files: (c, el) => takeFiles(c, el, c.state.b),
    shot: (c, el) => photoSheet(el.dataset.id, () => c.render()),
    /** 比べる・試作を作る:入れた評価などを保存してから移る */
    async saveGo(c, el) {
      if (c.state.b.name.trim()) await persist(c);
      go(el.dataset.to);
    },
    async save(c) {
      const b = await persist(c);
      c.saved = true;
      buzz(20);
      go(`record/${b.id}`, { replace: true });
      toast('記録しました', b.pieces ? { action: '冷凍庫に入れる', onAction: () => addToFreezer(b) } : {});
    },
    async cancel(c) {
      const shots = P.photosOfBake(c.state.b.id);
      if (!c.state.existing) for (const p of shots) await P.removePhoto(p.id);      // 保存しなかった記録の写真は残さない
      back('home');
    },
  },
};
/** クイック記録・焼き上がりの内容を保存する(画面は移らない) */
async function persist(c) {
  const { justDone, ...rest } = c.state.b;   // 前の版で記録に入ってしまった画面用の印は保存しない
  const b = { ...rest, name: rest.name.trim(), comment: rest.comment.trim(), ...['good', 'improve', 'next'].reduce((o, k) => (rest[k] != null ? { ...o, [k]: rest[k].trim() } : o), {}) };
  if (b.recipeId && b.ingredients) { const r = db.get('recipes', b.recipeId); if (r && !c.state.existing && b.pieces) b.ingredients = scaleIngredients(r.ingredients, b.pieces / r.pieces); }
  for (const p of P.photosOfBake(b.id)) if (b.recipeId && p.recipeId !== b.recipeId) await db.patch('photos', p.id, { recipeId: b.recipeId });
  await db.put('bakes', b);
  return b;
}
const lastBaked = (rid) => Math.max(0, ...db.all('bakes').filter((b) => b.recipeId === rid).map((b) => b.date));

async function takeFiles(c, el, b) {
  const files = [...el.files];
  el.value = '';
  if (!files.length) return;
  c.state.busy = true;
  c.render();
  try { await P.addFiles(files, { kind: el.dataset.kind, bakeId: b.id, recipeId: b.recipeId }); } finally { c.state.busy = false; c.render(); }
}

/** 写真 1 枚の設定:種類・メイン・並び順・削除 */
export function photoSheet(id, done = () => {}) {
  const act = async (f) => { await f(); done(); };
  openSheet({
    title: '写真の設定', live: true,
    load: () => { const p = db.get('photos', id); const list = p?.bakeId ? P.photosOfBake(p.bakeId) : []; return { p, i: list.findIndex((x) => x.id === id), n: list.length }; },
    view: ({ p, i, n }) => (p ? html`<div class="ps">${photo(p, { cls: 'r45' })}<div class="stack">
        <div class="seg">${Object.entries(P.PHOTO_KINDS).map(([k, l]) => html`<button aria-pressed="${p.kind === k}" data-act="kind" data-v="${k}">${l}</button>`)}</div>
        ${p.bakeId ? html`<button class="btn" data-act="main" aria-pressed="${!!p.main}">${icon('heart', p.main ? 'fill' : '')}${p.main ? 'メイン写真です' : 'メイン写真にする'}</button>
        <div class="row-2"><button class="btn" data-act="mv" data-d="-1" ${i <= 0 ? 'disabled' : ''}>${icon('back')}前へ</button><button class="btn" data-act="mv" data-d="1" ${i >= n - 1 ? 'disabled' : ''}>後ろへ${icon('next')}</button></div>` : ''}
        <button class="btn danger" data-act="rm">${icon('trash')}写真を削除</button></div></div>` : ''),
    actions: {
      kind: (c, el) => act(() => db.patch('photos', id, { kind: el.dataset.v }, { keepSample: true })),
      main: (c) => act(() => P.setMain(c.state.p)),
      mv: (c, el) => act(() => P.move(c.state.p, Number(el.dataset.d))),
      async rm(c) {
        const p = c.state.p;
        closeSheet();
        await db.del('photos', id);                                                  // 実体は取り消しの間だけ残し、あとで消す
        done();
        const t = setTimeout(() => db.delBlob(id).catch(() => {}), 8000);
        toast('写真を削除しました', { action: '取り消す', onAction: async () => { clearTimeout(t); await db.put('photos', p, { keepSample: true }); done(); } });
      },
    },
  });
}

/* ------------------------------------------------ 一覧 */
const recPager = pager(60);
export const list = {
  nav: 'more', cls: 'records', title: '製パン記録',
  load: ({ state }) => ({ rows: db.all('bakes').sort((a, b) => b.date - a.date), limit: state.limit ?? recPager.initial() }),
  enter: (ctx) => recPager.enter(ctx),
  leave: (ctx) => recPager.leave(ctx),
  view({ rows, limit }) {
    const key = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
    // 月ごとの件数はすべての記録から数え、描くのは limit 件まで
    const count = new Map();
    for (const b of rows) count.set(key(b.date), (count.get(key(b.date)) ?? 0) + 1);
    const months = new Map();
    for (const b of rows.slice(0, limit)) { const k = key(b.date); const l = months.get(k); if (l) l.push(b); else months.set(k, [b]); }
    return html`${bar('製パン記録', { back: 'more', right: html`<a class="ib" href="#/quick" aria-label="記録を追加">${icon('plus')}</a>` })}
      ${rows.length ? [...months].map(([k, list]) => html`<section class="month" data-key="${k}"><h2 class="n">${k.replace('-', '.')}<small>${count.get(k)}回</small></h2><ul class="rows">${list.map((b) => html`<li data-key="${b.id}"><a class="row" href="#/record/${b.id}">${photo(P.coverOfBake(b.id), { cls: 'th' })}<span class="grow"><strong>${b.name}</strong><small><span class="n">${fmtShort(b.date)}</span> ${b.pieces ? `${b.pieces}個` : ''} ${b.comment}</small></span>${b.rating ? pips(b.rating) : ''}</a></li>`)}</ul></section>`)
      : ''}${rows.length ? recPager.button(rows.length - limit) : empty('book', '焼いたパンの記録がここに並びます。', html`<a class="btn primary" href="#/quick">クイック記録をつける</a>`)}`;
  },
  actions: { more: (c) => recPager.more(c) },
};

/* ------------------------------------------------ 詳細 */
export const detail = {
  nav: 'more', cls: 'record', title: (s) => s.b?.name,
  load: ({ params }) => ({ b: db.get('bakes', params.id), shots: P.photosOfBake(params.id) }),
  view({ b, shots, busy }) {
    if (!b) return html`${bar('記録', { back: 'records' })}${empty('book', 'この記録は見つかりませんでした。')}`;
    const r = b.recipeId && db.get('recipes', b.recipeId);
    const cond = [['室温', b.roomTemp, '℃'], ['捏ね上げ温度', b.doughTemp, '℃'], ['オーブン', b.oven, '']].filter(([, v]) => v != null && v !== '');
    // 工程の記録から、発酵(一次・最終)と焼成の時間と温度を拾う
    const of = (k) => (b.steps ?? []).filter((s) => s.kind === k && s.status !== 'skipped');
    const sumSec = (ss) => ss.reduce((a, s) => a + (s.actualSec ?? s.plannedSec ?? 0), 0);
    const ferm = [...of('ferment'), ...of('proof')], bake = of('bake');
    const hyd = b.ingredients?.length ? hydration(b.ingredients) : null;
    return html`
      ${shots.length ? html`<div class="hero bleed"><button class="hero-btn" data-act="view" data-id="${shots[0].id}" aria-label="写真を大きく見る">${photo(shots[0], { v: 'full', alt: b.name, tag: true })}</button><button class="ib on-ph l" data-act="back" data-to="records" aria-label="戻る">${icon('back')}</button></div>` : bar('製パン記録', { back: 'records' })}
      <h1 class="r-name title">${b.name}</h1>
      <p class="rec-when">${fmtDay(b.date, { year: true })}${b.rating ? pips(b.rating) : ''}</p>
      ${r ? html`<p class="r-ver rec-src"><a href="#/recipe/${r.id}${R.versionIdOfBake(b) && R.versionIdOfBake(b) !== r.bestId ? `?v=${R.versionIdOfBake(b)}` : ''}">${icon('recipe')}${r.name}</a><span class="n">${R.version(R.versionIdOfBake(b))?.label ?? b.versionLabel ?? '使用バージョン不明'}</span></p>` : ''}
      ${b.comment ? html`<p class="rec-say title">${b.comment}</p>` : ''}
      ${shots.length > 1 ? html`<div class="rec-shots">${shots.slice(1).map((p) => html`<button data-act="view" data-id="${p.id}" data-key="${p.id}">${photo(p, { cls: 'r45' })}<em>${p.caption || P.PHOTO_KINDS[p.kind]}</em></button>`)}</div>` : ''}
      ${adder('finish')}${busy ? html`<p class="sub" role="status">写真を保存しています</p>` : ''}
      ${shots.length ? html`<button class="btn quiet wide" data-act="arrange">写真の並べ替えと分類</button>` : ''}

      ${b.next ? html`<div class="rec-next"><b>次に変えること</b><p>${b.next}</p></div>` : ''}
      ${bakeRatings(b)}
      <dl class="facts"><div><dt>制作個数</dt><dd class="n">${b.pieces || '–'}<i>個</i></dd></div>${hyd != null ? html`<div><dt>加水率</dt><dd class="n">${fmtPct(hyd)}<i>%</i></dd></div>` : ''}${ferm.length ? html`<div><dt>発酵(一次・最終の合計)</dt><dd>${fmtDuration(sumSec(ferm))}${ferm.some((s) => s.temp != null) ? html`<small class="n">${[...new Set(ferm.map((s) => s.temp).filter((t) => t != null))].join('・')}℃</small>` : ''}</dd></div>` : ''}${bake.length ? html`<div><dt>焼成</dt><dd>${fmtDuration(sumSec(bake))}${bake[0].temp != null ? html`<small class="n">${bake[0].temp}℃</small>` : ''}</dd></div>` : ''}${b.startedAt && b.finishedAt ? html`<div><dt>かかった時間</dt><dd>${fmtDuration((b.finishedAt - b.startedAt) / 1000)}</dd></div>` : ''}${cond.map(([k, v, u]) => html`<div><dt>${k}</dt><dd>${v}${u}</dd></div>`)}</dl>

      ${b.steps?.length ? html`<section class="sec">${secHead('PROCESS', { small: '計画値と実測値' })}<ol class="proc">${b.steps.map((s, i) => html`<li style="--c:${tempColor(s.temp)}"><span class="n proc-i">${i + 1}</span><div><h3>${s.name}</h3><p class="proc-m">${s.actualSec != null ? html`<b>${fmtDuration(s.actualSec)}</b>` : ''}${s.status === 'skipped' ? html`<span>スキップ</span>` : html`<span>予定 ${fmtDuration(s.plannedSec)}${s.temp != null && s.actualTemp == null ? html`・<span class="n">${tempText(s)}</span>` : ''}</span>`}${s.check ? html`<span>${CHECKS[s.check]}</span>` : ''}</p>${s.actualTemp != null ? html`<p class="proc-m"><b class="n">${s.actualTemp}℃</b>${s.temp != null ? html`<span>予定 ${tempText(s)}</span>` : ''}</p>` : ''}${s.startedAt ? html`<p class="proc-at n">${fmtShort(s.startedAt)} ${fmtTime(s.startedAt)}${s.endedAt ? `〜${sameDay(s.startedAt, s.endedAt) ? '' : `${fmtShort(s.endedAt)} `}${fmtTime(s.endedAt)}` : ''}</p>` : ''}${outOfRange(s) ? html`<p class="proc-warn">${icon('bell')}${outOfRange(s)}</p>` : ''}</div></li>`)}</ol></section>` : ''}
      ${b.notes?.length ? html`<section class="sec">${secHead('NOTES')}<ul class="rows">${b.notes.map((n) => html`<li class="row"><span class="grow">${n.text}<small>${n.step} <span class="n">${fmtTime(n.at)}</span></small></span></li>`)}</ul></section>` : ''}
      ${b.ingredients?.length ? html`<section class="sec">${secHead('INGREDIENTS')}<ul class="ings">${b.ingredients.map((i) => html`<li><span class="ing-n">${i.name}</span><b class="n">${fmtG(i.g)}<i>g</i></b></li>`)}</ul></section>` : ''}
      ${r ? html`<div style="margin-top:32px">${bakeLab(b)}</div>` : ''}
      <div class="stack" style="margin-top:32px"><button class="btn" data-act="edit">${icon('note')}条件・評価・次に変えることを追記する</button>${b.pieces ? html`<button class="btn" data-act="freeze">${icon('snow')}冷凍庫に入れる</button>` : ''}${r ? html`<a class="btn" href="#/recipe/${r.id}">${icon('recipe')}レシピを見る</a>` : ''}<button class="btn danger" data-act="del">${icon('trash')}記録を削除</button></div>`;
  },
  actions: {
    view: (c, el) => openViewer(c.state.shots, el.dataset.id, el),
    files: (c, el) => takeFiles(c, el, c.state.b),
    freeze: (c) => addToFreezer(c.state.b),
    arrange: (c) => openSheet({
      title: '並べ替えと分類', live: true,
      load: () => ({ shots: P.photosOfBake(c.params.id) }),
      view: ({ shots }) => html`<p class="lead">写真を選ぶと、種類・順番・メイン写真を変えられます。</p><div class="q-shots">${shots.map((p) => html`<button data-act="one" data-id="${p.id}" data-key="${p.id}">${photo(p, { cls: 'r45' })}<em>${p.main ? 'メイン ' : ''}${P.PHOTO_KINDS[p.kind]}</em></button>`)}</div>`,
      actions: { one: (x, el) => photoSheet(el.dataset.id) },
    }),
    edit: (c) => editSheet(c.state.b),
    mkBestOf: (c, el) => bestSheet(db.get('recipes', c.state.b.recipeId), el.dataset.v),
    async del(c) {
      const { b, shots } = c.state;
      back('records');
      await Promise.all(shots.map((p) => db.del('photos', p.id)));
      await db.del('bakes', b.id);
      const t = setTimeout(() => shots.forEach((p) => db.delBlob(p.id).catch(() => {})), 8000);
      toast('記録を削除しました', { action: '取り消す', onAction: async () => { clearTimeout(t); await db.put('bakes', b, { keepSample: true }); await Promise.all(shots.map((p) => db.put('photos', p, { keepSample: true }))); } });
    },
  },
};

/** 実際の時間が、レシピの最短・最長の幅を外れたか(記録に残すだけ。良し悪しは決めない) */
const outOfRange = (s) => (s.actualSec == null ? '' : s.maxSec && s.actualSec > s.maxSec ? `最長の ${fmtDuration(s.maxSec)} より長い` : s.minSec && s.actualSec < s.minSec ? `最短の ${fmtDuration(s.minSec)} より短い` : '');

/** 工程の実測値(時間・温度)を、終わったあとにまとめて直す欄。たたんでおく(Ver.3.2 §11) */
const stepFields = (f) => html`<details class="rec-steps"><summary>工程の実測値(時間・温度)${icon('down', 'chev')}</summary>
  <p class="sub">タイマーで計った時間は、自動で入っています。温度は測ったものだけ入れてください。</p>
  ${f.steps.map((s, i) => s.status === 'skipped' ? '' : html`<div class="rec-step" data-key="rs-${i}"><p class="rec-step-h"><span class="n">${i + 1}</span>${s.name}<small>予定 ${fmtDuration(s.plannedSec)}${s.temp != null ? html`・${tempText(s)}` : ''}</small></p>
    <div class="grid-3"><label class="field"><span>時間</span><span class="unit"><input class="in num" inputmode="numeric" value="${s.actualSec != null ? Math.floor(s.actualSec / 3600) : ''}" data-oninput="sh" data-i="${i}" aria-label="${s.name}の実際の時間(時間)"><i>時間</i></span></label><label class="field"><span>分</span><span class="unit"><input class="in num" inputmode="numeric" value="${s.actualSec != null ? Math.round((s.actualSec % 3600) / 60) : ''}" data-oninput="sm" data-i="${i}" aria-label="${s.name}の実際の時間(分)"><i>分</i></span></label><label class="field"><span>温度</span><span class="unit"><input class="in num" inputmode="decimal" value="${s.actualTemp ?? ''}" data-oninput="stemp" data-i="${i}" aria-label="${s.name}の実際の温度"><i>℃</i></span></label></div></div>`)}
</details>`;

function editSheet(b) {
  const f = { ...b, steps: (b.steps ?? []).map((s) => ({ ...s })) };
  // 時間は「時間」と「分」に分けて入れる。片方だけ消したときも、もう片方を残す
  const setSec = (i, h, m) => { const s = f.steps[i]; const cur = s.actualSec ?? 0; const H = h ?? Math.floor(cur / 3600), M = m ?? Math.round((cur % 3600) / 60); s.actualSec = (H || 0) * 3600 + (M || 0) * 60 || null; };
  const temp = (k, l) => html`<label class="field"><span>${l}</span><span class="unit"><input class="in num" inputmode="decimal" value="${f[k] ?? ''}" data-oninput="n" data-k="${k}"><i>℃</i></span></label>`;
  openSheet({
    title: '記録の編集',
    view: () => html`<label class="field"><span>パンの名前</span><input class="in" value="${f.name}" data-oninput="t" data-k="name"></label>
      <label class="field"><span>焼いた日時</span><input class="in" type="datetime-local" value="${toLocal(f.date)}" data-onchange="date"></label>
      <div class="field"><span class="flabel">総合評価</span>${rate(f.rating)}</div>
      <label class="field"><span>一言メモ</span><textarea class="in" data-oninput="t" data-k="comment">${f.comment}</textarea></label>
      <div class="grid-2">${temp('roomTemp', '室温')}${temp('doughTemp', '捏ね上げ温度')}</div>
      <label class="field"><span>制作個数</span><span class="unit"><input class="in num" inputmode="numeric" value="${f.pieces || ''}" data-oninput="n" data-k="pieces"><i>個</i></span></label>
      ${detailFields(f)}
      <label class="field"><span>オーブン・焼成条件</span><textarea class="in" data-oninput="t" data-k="oven" placeholder="例:電気オーブン、240℃で予熱、スチームあり">${f.oven ?? ''}</textarea></label>
      ${f.steps.length ? stepFields(f) : ''}
      <button class="btn primary big wide" style="margin-top:20px" data-act="save">保存する</button>`,
    actions: {
      t: (c, el) => { f[el.dataset.k] = el.value; },
      n: (c, el) => { f[el.dataset.k] = el.value === '' ? null : num(el.value); },
      date: (c, el) => { const t = new Date(el.value).getTime(); if (t) f.date = t; },
      sh: (c, el) => setSec(Number(el.dataset.i), el.value === '' ? 0 : num(el.value), null),
      sm: (c, el) => setSec(Number(el.dataset.i), null, el.value === '' ? 0 : num(el.value)),
      stemp: (c, el) => { const s = f.steps[Number(el.dataset.i)]; const v = String(el.value).replace(',', '.'); if (v === '' || !Number.isFinite(Number(v))) delete s.actualTemp; else s.actualTemp = Number(v); },
      rate: (c, el) => { const n = Number(el.dataset.n), k = el.dataset.k; if (k) f.ratings = { ...(f.ratings ?? {}), [k]: nextRate(f.ratings?.[k] ?? 0, n) }; else f.rating = nextRate(f.rating ?? 0, n); c.render(); },
      async save() { if (!f.name.trim()) return toast('パンの名前を入れてください'); closeSheet(); await db.put('bakes', { ...f, name: f.name.trim() }); return toast('保存しました'); },
    },
  });
}
