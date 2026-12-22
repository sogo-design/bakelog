// 製パンスケジュール。開始時刻から、または焼き上がりの時刻から逆算して予定を作る。
import { html } from '../ui/html.js';
import { icon } from '../ui/icons.js';
import { photo, strip, bar, empty, fmtDay, fmtTime, relDay, sameDay, toLocal, num, tempText } from '../ui/parts.js';
import { go, toast, back, openSheet, closeSheet } from '../ui/app.js';
import * as db from '../data/db.js';
import { coverOfRecipe } from '../data/photos.js';
import { layout, startForBakedAt, bakedAt, tempColor, layoutPlan, bakedAtPlan, moveStep, planWarnings } from '../core/plan.js';
import { fmtDuration } from '../core/calc.js';
import { buzz } from '../ui/device.js';
import { startBake } from './recipes.js';
import * as R from '../data/research.js';

/** 予定に、その予定で作る版のレシピを付ける(版を決めずに作った前の予定は、移行で作った最初の版) */
export const planOf = (p) => ({ ...p, recipe: R.resolvePlan(p) });

/** 23 時〜6 時に始まる工程(手を動かす時刻)。冷蔵の発酵中など「待つだけ」の間は含めない */
const lateRows = (steps, startAt, times) => layoutPlan(steps, startAt, times).filter((r) => { const h = new Date(r.from).getHours(); return h >= 23 || h < 6; });
/** 焼成の時間帯 */
const ovenOf = (steps, startAt, times) => layoutPlan(steps, startAt, times).filter((r) => r.kind === 'bake').map((r) => [r.from, r.to]);
/** ほかの予定と、オーブンを使う時間が重なるか(同じオーブンを 1 台と考える) */
function ovenClash(p, others) {
  if (!p.recipe) return null;
  const mine = ovenOf(p.recipe.steps, p.startAt, p.times);
  for (const o of others) {
    if (o.id === p.id || !o.recipe) continue;
    for (const [a, b] of mine) for (const [c, d] of ovenOf(o.recipe.steps, o.startAt, o.times)) if (a < d && c < b) return { name: o.name, at: Math.max(a, c) };
  }
  return null;
}
const lateText = (rows) => html`深夜・早朝の作業があります:${rows.slice(0, 3).map((r) => html` <span class="n">${fmtTime(r.from)}</span> ${r.name}`)}${rows.length > 3 ? ` ほか${rows.length - 3}件` : ''}`;

/**
 * 時刻つきの工程表。日付が変わるところに見出しを入れる。
 * times:利用者が動かした工程の時刻(Ver.3.2)。edit なら各工程に「時刻を変える」ボタンを付ける
 */
const timeline = (steps, startAt, times = {}, { edit = false } = {}) => {
  const rows = layoutPlan(steps, startAt, times);
  const warns = new Map(planWarnings(steps, startAt, times).filter((w) => w.i != null).map((w) => [w.i, w]));
  return html`<ol class="tl ${edit ? 'edit' : ''}">${rows.map((r, i) => html`${i === 0 || !sameDay(r.from, rows[i - 1].from) ? html`<li class="tl-day">${fmtDay(r.from)}</li>` : ''}<li class="${r.moved ? 'moved' : ''}" style="--c:${tempColor(r.temp)};--h:${Math.min(96, 30 + Math.sqrt(r.sec / 60) * 4).toFixed(0)}px"><b class="n">${fmtTime(r.from)}</b><i></i><span>${r.name}<small>${r.sec ? fmtDuration(r.sec) : '時間未設定'}${r.temp != null ? html` <span class="n">${tempText(r)}</span>` : ''}${r.moved ? '・時刻を調整' : ''}</small>${warns.has(i) ? html`<small class="tl-warn">${icon('bell')}<span>${warns.get(i).text}</span></small>` : ''}</span>${edit ? html`<button class="ib" data-act="moveAt" data-i="${i}" aria-label="${r.name}の時刻を変える">${icon('timer')}</button>` : ''}</li>`)}<li class="tl-end"><b class="n">${fmtTime(rows.at(-1).to)}</b><i></i><span>終わり</span></li></ol>`;
};
/** 予定全体の注意(工程に付かないもの・まとめ) */
const warnList = (steps, startAt, times) => { const w = planWarnings(steps, startAt, times); return w.length ? html`${w.map((x) => html`<p class="warn ${x.kind === 'rough' ? 'soft' : ''}">${icon('bell')}<span>${x.text}</span></p>`)}` : ''; };

export const list = {
  nav: 'more', cls: 'schedule', title: '製パンスケジュール',
  load() {
    const rows = db.all('plans').sort((a, b) => a.startAt - b.startAt).map(planOf);
    return { rows: rows.map((p) => ({ ...p, clash: ovenClash(p, rows), late: p.recipe ? lateRows(p.recipe.steps, p.startAt, p.times) : [] })) };
  },
  view: ({ rows }) => html`${bar('製パンスケジュール', { back: 'more', right: html`<a class="ib" href="#/schedule/new" aria-label="予定を追加">${icon('plus')}</a>` })}
    ${rows.length ? html`<ul class="plans">${rows.map((p) => html`<li data-key="${p.id}"><a href="#/plan/${p.id}"><span class="pl-d"><b class="n">${new Date(p.startAt).getDate()}</b><small>${fmtDay(p.startAt).replace(/\d+日/, '')}</small></span><span class="grow"><strong class="title">${p.name}</strong><small><span class="n">${fmtTime(p.startAt)}</span> 開始 ${relDay(p.startAt)}</small>${p.recipe ? html`${strip(p.recipe.steps)}<small>焼き上がり ${sameDay(p.startAt, bakedAtPlan(p.recipe.steps, p.startAt, p.times)) ? '' : fmtDay(bakedAtPlan(p.recipe.steps, p.startAt, p.times))} <span class="n">${fmtTime(bakedAtPlan(p.recipe.steps, p.startAt, p.times))}</span></small>${planWarnings(p.recipe.steps, p.startAt, p.times).some((w) => w.kind !== 'rough') ? html`<small class="pl-warn">${icon('bell')}<span>予定に注意があります</span></small>` : ''}` : ''}${p.clash ? html`<small class="pl-warn">${icon('bell')}<span>${p.clash.name}とオーブンの時間が重なります(<span class="n">${fmtTime(p.clash.at)}</span>ごろ)</span></small>` : ''}${p.late.length ? html`<small class="pl-warn soft">${icon('bell')}<span>${lateText(p.late)}</span></small>` : ''}${p.note ? html`<small>${p.note}</small>` : ''}</span></a></li>`)}</ul>`
    : empty('calendar', 'まだ予定がありません。焼き上がりの時刻から逆算して作れます。', html`<a class="btn primary" href="#/schedule/new">予定を作る</a>`)}`,
};

export const detail = {
  nav: 'more', chrome: false, cls: 'plan has-dock', title: (s) => s.p?.name,
  load: ({ params }) => { const p = db.get('plans', params.id); return { p: p && planOf(p) }; },
  view({ p }) {
    if (!p) return html`${bar('予定', { back: 'schedule' })}${empty('calendar', 'この予定は見つかりませんでした。')}`;
    return html`${bar('製パン予定', { back: 'schedule' })}
      <div class="plan-top">${photo(coverOfRecipe(p.recipe), { cls: 'r45', pos: p.recipe?.photoPos })}<div><h1 class="title">${p.name}</h1><p><span class="n">${p.pieces}</span>個${p.recipe?.versionLabel ? html` / <span class="n">${p.recipe.versionLabel}</span>${p.recipe.versionId === db.get('recipes', p.recipeId)?.bestId ? ' CURRENT BEST' : ''}` : ''}</p><p>${fmtDay(p.startAt)} <b class="n">${fmtTime(p.startAt)}</b> 開始 ${relDay(p.startAt)}</p>${p.note ? html`<p class="sub">${p.note}</p>` : ''}</div></div>
      ${p.recipe ? html`${warnList(p.recipe.steps, p.startAt, p.times)}${timeline(p.recipe.steps, p.startAt, p.times)}` : html`<p class="lead">もとのレシピが削除されています。</p>`}
      <div class="row-2" style="margin-top:28px"><a class="btn" href="#/schedule/edit/${p.id}">${icon('note')}予定を変更</a><button class="btn danger" data-act="del">${icon('trash')}予定を削除</button></div>
      ${p.recipe ? html`<div class="dock"><a class="btn" href="#/recipe/${p.recipeId}" aria-label="レシピを見る">${icon('recipe')}</a><button class="btn primary big" data-act="start">いまから始める</button></div>` : ''}`;
  },
  actions: {
    start: (c) => startBake(c.state.p.recipe, c.state.p.pieces / c.state.p.recipe.pieces, c.state.p.id),
    async del(c) { const keep = db.get('plans', c.params.id); back('schedule'); await db.del('plans', keep.id); toast('予定を削除しました', { action: '取り消す', onAction: () => db.put('plans', keep, { keepSample: true }) }); },
  },
};

export const edit = {
  nav: 'more', chrome: false, cls: 'plan-edit has-dock', title: '製パン予定', manual: true,
  load({ params, query }) {
    const p = params.id && db.get('plans', params.id);
    const recipes = db.all('recipes').sort((a, b) => (b.favorite ? 1 : 0) - (a.favorite ? 1 : 0));
    // ?v= の版で予定を作る(なければ CURRENT BEST)。予定を直すときは、その予定の版
    const r = p ? R.resolvePlan(p) : R.resolve(db.get('recipes', query.recipe) ?? recipes[0], query.v);
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(9, 0, 0, 0);
    return { recipes, r, mode: p ? 'start' : query.mode ?? 'start', startAt: p?.startAt ?? d.getTime(), times: p?.times ?? {}, pieces: p?.pieces ?? r?.pieces, note: p?.note ?? '', id: p?.id };
  },
  view({ recipes, r, mode, startAt, times, pieces, note, id }) {
    if (!r) return html`${bar('製パン予定', { back: 'schedule' })}${empty('recipe', '先にレシピを登録してください。', html`<a class="btn primary" href="#/recipe-edit/new">レシピを追加</a>`)}`;
    if (mode === 'now') startAt = nowStart();
    const done = bakedAtPlan(r.steps, startAt, times);
    const past = mode !== 'now' && startAt < Date.now() - 60000;
    const adjusted = Object.keys(times).length > 0;
    return html`<header class="bar"><button class="ib" data-act="back" data-to="schedule" aria-label="閉じる">${icon('close')}</button><h1>${id ? '予定を変更' : '予定を作る'}</h1></header>
      <label class="field"><span>焼くパン</span><select class="in" data-onchange="recipe">${recipes.map((x) => html`<option value="${x.id}" ${x.id === r.id ? 'selected' : ''}>${x.name}</option>`)}</select></label>
      <div class="field"><span class="flabel">時刻の決め方</span><div class="seg"><button aria-pressed="${mode === 'now'}" data-act="mode" data-v="now">今から作る</button><button aria-pressed="${mode === 'end'}" data-act="mode" data-v="end">焼き上がりから</button><button aria-pressed="${mode === 'start'}" data-act="mode" data-v="start">手動で計画</button></div></div>
      ${mode === 'now' ? html`<p class="sub plan-how">今の時刻から、レシピの工程時間で順に並べます。</p>` : html`<label class="field" data-key="at-${mode}"><span>${mode === 'start' ? '始める日時' : '焼き上がってほしい日時'}</span><input class="in" type="datetime-local" step="300" value="${toLocal(mode === 'start' ? startAt : done)}" data-onchange="at"></label>`}
      <div class="when"><span>始める<b>${fmtDay(startAt)}</b><b class="n big">${fmtTime(startAt)}</b></span>${icon('next')}<span>焼き上がり<b>${fmtDay(done)}</b><b class="n big">${fmtTime(done)}</b></span></div>
      ${past ? html`<p class="warn">始める時刻が過ぎています。焼き上がりを遅らせるか、レシピを変えてください。</p>` : ''}
      ${warnList(r.steps, startAt, times)}
      ${(() => { const me = { id, name: r.name, recipe: r, startAt, times }; const clash = ovenClash(me, db.all('plans').map(planOf)); const late = lateRows(r.steps, startAt, times);
        return html`${clash ? html`<p class="warn">${icon('bell')}<span>${clash.name}の予定と、オーブンを使う時間が重なります(<span class="n">${fmtTime(clash.at)}</span>ごろ)。</span></p>` : ''}${late.length ? html`<p class="warn soft">${icon('bell')}<span>${lateText(late)}</span></p>` : ''}`; })()}
      <div class="grid-2"><label class="field"><span>個数</span><span class="unit"><input class="in num" inputmode="numeric" value="${pieces}" data-oninput="pieces"><i>個</i></span></label><label class="field"><span>メモ</span><input class="in" value="${note}" data-oninput="note"></label></div>
      <div class="sub-h tl-head"><h2>工程の時刻</h2>${adjusted ? html`<button class="btn sm2" data-act="resetTimes">${icon('undo')}調整を元に戻す</button>` : ''}</div>
      <p class="sub tl-hint">${icon('timer')}を押すと、その工程の時刻を変えられます。レシピの工程時間は変わりません。</p>
      ${timeline(r.steps, startAt, times, { edit: true })}
      <div class="dock">${mode === 'now' && !id ? html`<button class="btn big" data-act="save">予定に入れる</button><button class="btn primary big" data-act="startNow">いまから始める</button>` : html`<button class="btn primary big" data-act="save">${id ? '変更を保存' : '予定に入れる'}</button>`}</div>`;
  },
  actions: {
    recipe: (c, el) => {
      // レシピを変えたら、工程の時刻の調整は外す(工程が違うため)
      const r = R.resolve(db.get('recipes', el.value)), end = bakedAtPlan(c.state.r.steps, c.state.startAt, c.state.times);
      c.set({ r, pieces: r.pieces, times: {}, startAt: c.state.mode === 'end' ? startForBakedAt(r.steps, end) : c.state.startAt });
      c.el.querySelector('[data-oninput=pieces]').value = r.pieces;
    },
    mode: (c, el) => c.set({ mode: el.dataset.v, ...(c.state.mode === 'now' ? { startAt: nowStart() } : {}) }),
    at(c, el) {
      const t = new Date(el.value).getTime();
      if (!t) return;
      const { r, startAt, times, mode } = c.state;
      // 動かした工程の時刻も、同じだけずらす(調整した間隔を保つ)
      const d = mode === 'start' ? t - startAt : t - bakedAtPlan(r.steps, startAt, times);
      c.set({ startAt: startAt + d, times: Object.fromEntries(Object.entries(times).map(([k, v]) => [k, v + d])) });
    },
    moveAt: (c, el) => moveSheet(c, Number(el.dataset.i)),
    resetTimes: (c) => c.set({ times: {} }),
    startNow(c) { const { r, pieces } = c.state; if (!(pieces > 0)) throw new Error('個数を入れてください'); return startBake(r, pieces / r.pieces); },
    pieces: (c, el) => { c.state.pieces = num(el.value); },
    note: (c, el) => { c.state.note = el.value; },
    async save(c) {
      const { id, r, pieces, note, times, mode } = c.state;
      const startAt = mode === 'now' ? nowStart() : c.state.startAt;
      if (!(pieces > 0)) throw new Error('個数を入れてください');
      const { times: _old, ...prev } = id ? db.get('plans', id) : {};
      const p = await db.put('plans', { ...prev, recipeId: r.id, versionId: r.versionId, name: r.name, pieces, startAt, note: note.trim(), ...(Object.keys(times).length ? { times } : {}) });
      buzz();
      if (id) back(`plan/${p.id}`); else go(`plan/${p.id}`, { replace: true });
      toast(id ? '予定を変更しました' : '予定に入れました');
    },
  },
};

/** 「今から作る」の開始時刻(次の 1 分にそろえる) */
const nowStart = () => Math.ceil(Date.now() / 60000) * 60000;

/** 工程の予定時刻を変える(Ver.3.2 §08)。後ろの工程をまとめて動かすかを選べる。レシピの工程時間は変えない */
function moveSheet(c, i) {
  const { r } = c.state;
  if (c.state.mode === 'now') c.state.startAt = nowStart();
  const row = layoutPlan(r.steps, c.state.startAt, c.state.times)[i];
  let at = row.from, follow = true;
  openSheet({
    title: `${row.name}の時刻`,
    view: () => html`<p class="lead">いまの予定は ${fmtDay(row.from)} <b class="n">${fmtTime(row.from)}</b> です。</p>
      <label class="field"><span>始める日時</span><input class="in" type="datetime-local" step="300" value="${toLocal(at)}" data-onchange="at"></label>
      <label class="switch"><span>後ろの工程もまとめて動かす<small>切ると、後ろの工程はいまの時刻のままです(前の工程が延びる・縮む)</small></span><input type="checkbox" data-onchange="follow" ${follow ? 'checked' : ''}></label>
      <button class="btn primary big wide" data-act="ok">時刻を変える</button>`,
    actions: {
      at: (x, el) => { const v = new Date(el.value).getTime(); if (v) at = v; },
      follow: (x, el) => { follow = el.checked; },
      ok() {
        const m = moveStep(r.steps, c.state.startAt, c.state.times, i, at, follow);
        closeSheet();
        // 「今から作る」で最初の工程を動かしたら、手動で計画する扱いにする
        c.set({ ...m, mode: c.state.mode === 'now' ? 'start' : c.state.mode });
      },
    },
  });
}
