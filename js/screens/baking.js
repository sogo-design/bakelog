// BAKE(開始・進行中の一覧)と BAKING MODE。
import { html } from '../ui/html.js';
import { icon } from '../ui/icons.js';
import { photo, strip, clock, bar, secHead, empty, fmtTime, fmtDay, relDay, fmtWhen, tempText, useRows } from '../ui/parts.js';
import { go, openSheet, closeSheet, toast, confirmSheet, refresh } from '../ui/app.js';
import * as db from '../data/db.js';
import { coverOfRecipe, addFiles, photosOfSession } from '../data/photos.js';
import { sessionsByAttention, saveSession } from '../data/alarms.js';
import * as S from '../core/session.js';
import { createTimer, extend, isPaused, pause, resume, endsAt, fmtSpan } from '../core/timer.js';
import { tempColor } from '../core/plan.js';
import { fmtDuration, totalSeconds, fmtG } from '../core/calc.js';
import { keepAwake, buzz, wakeSupported, wakeActive, chime } from '../ui/device.js';
import { liveCard } from './home.js';
import { planOf } from './schedule.js';
import { startBake } from './recipes.js';

const MIN = 60000;

/* ------------------------------------------------ 単独・追加タイマーのシート */
const PRESETS = [['予熱', 20], ['予熱', 30], ['ベンチ', 15], ['冷ます', 60]];
export function timerSheet(onAdd) {
  openSheet({
    title: 'タイマーを追加',
    load: () => ({ label: '予熱', min: 20 }),
    view: ({ label, min }) => html`
      <div class="chips">${PRESETS.map(([l, m]) => html`<button class="chip" data-act="preset" data-l="${l}" data-m="${m}" aria-pressed="${l === label && m === min}">${l} ${m}分</button>`)}</div>
      <label class="field"><span>名前</span><input class="in" value="${label}" maxlength="20" data-oninput="label"></label>
      <div class="field"><span class="flabel">時間</span><div class="stepper wide"><button data-act="d" data-d="-5" aria-label="5分減らす">${icon('minus')}</button><label><span class="sr">分</span><input inputmode="numeric" value="${min}" data-oninput="min"><small>分</small></label><button data-act="d" data-d="5" aria-label="5分増やす">${icon('plus')}</button></div></div>
      <button class="btn primary big wide" style="margin-top:20px" data-act="add">タイマーを始める</button>`,
    actions: {
      preset: (c, el) => { c.set({ label: el.dataset.l, min: Number(el.dataset.m) }); },
      label: (c, el) => { c.state.label = el.value; },
      min: (c, el) => { c.state.min = Math.max(0, Number(el.value) || 0); },
      d(c, el) { const min = Math.max(1, c.state.min + Number(el.dataset.d)); c.set({ min }); c.el.querySelector('.stepper input').value = min; },
      async add(c) { const { label, min } = c.state; if (min <= 0) return toast('時間を入れてください'); closeSheet(); await onAdd({ label: label.trim() || 'タイマー', sec: min * 60 }); return buzz(); },
    },
  });
}
export const addSolo = ({ label, sec }) => db.put('timers', createTimer({ id: db.uid(), label, ms: sec * 1000, now: Date.now() }));

const sideRow = (t, act) => html`<li class="side-item" data-key="${t.id}"><span class="grow"><b>${t.label}</b>${clock(t, 'side-clock')}</span>
  <button class="ib" data-act="${act}" data-do="pause" data-id="${t.id}" aria-label="${isPaused(t) ? '再開' : '一時停止'}">${icon(isPaused(t) ? 'play' : 'pause')}</button>
  <button class="side-5 n" data-act="${act}" data-do="ext" data-id="${t.id}">+5分</button>
  <button class="ib" data-act="${act}" data-do="stop" data-id="${t.id}" aria-label="終える">${icon('close')}</button></li>`;
const applySide = (t, what) => (what === 'pause' ? (isPaused(t) ? resume(t, Date.now()) : pause(t, Date.now())) : extend(t, 5 * MIN, Date.now()));

/* ------------------------------------------------ BAKE */
export const hub = {
  nav: 'bake', cls: 'hub', title: 'BAKE',
  load() {
    const plans = db.all('plans').sort((a, b) => a.startAt - b.startAt).slice(0, 3).map(planOf);
    const last = new Map();
    for (const b of db.all('bakes')) last.set(b.recipeId, Math.max(last.get(b.recipeId) ?? 0, b.date));
    // 単独のタイマーも、動いているもの(終わりの早い順)→ 一時停止中の順に
    const solo = db.all('timers').sort((a, b) => (endsAt(a) ?? Infinity) - (endsAt(b) ?? Infinity));
    return { live: sessionsByAttention(), solo, plans, recipes: db.all('recipes').sort((a, b) => (b.favorite ? 1 : 0) - (a.favorite ? 1 : 0) || (last.get(b.id) ?? 0) - (last.get(a.id) ?? 0)) };
  },
  view: ({ live, solo, plans, recipes }) => html`${bar('BAKE', { right: live.length + solo.length ? html`<span class="hub-n">進行中 <span class="n">${live.length + solo.length}</span></span>` : '' })}
    ${live.length ? html`<section class="lives bleed" aria-label="進行中の製パン(気にするべき順)">${live.map(liveCard)}</section>` : ''}
    ${solo.length ? html`<ul class="side-list hub-solo" aria-label="タイマー">${solo.map((t) => sideRow(t, 'solo'))}</ul>` : ''}
    ${plans.length ? html`<section class="${live.length ? 'sec' : ''}">${secHead('PLANNED', { small: '予定から始める' })}<ul class="rows">${plans.map((p) => html`<li class="row" data-key="${p.id}"><a class="grow plan-link" href="#/plan/${p.id}"><strong>${p.name}</strong><small>${fmtDay(p.startAt)} <span class="n">${fmtTime(p.startAt)}</span> ${relDay(p.startAt)}</small></a><button class="btn" data-act="plan" data-id="${p.id}">始める</button></li>`)}</ul></section>` : ''}
    <section class="sec">${secHead(live.length ? 'START ANOTHER' : 'START', { small: 'レシピを選んで始める' })}
      ${recipes.length ? html`<ul class="pick">${recipes.map((r) => html`<li data-key="${r.id}"><a href="#/recipe/${r.id}">${photo(coverOfRecipe(r), { cls: 'r45', pos: r.photoPos })}<strong>${r.name}</strong><small>${fmtDuration(totalSeconds(r.steps))}</small></a></li>`)}</ul>` : empty('recipe', '先にレシピを登録してください。', html`<a class="btn primary" href="#/recipe-edit/new">レシピを追加</a>`)}
    </section>
    <section class="sec stack"><button class="btn big" data-act="timer">${icon('timer')}タイマーだけ使う</button><a class="btn big" href="#/quick">${icon('note')}焼いたパンを記録する</a></section>`,
  actions: {
    timer: () => timerSheet(addSolo),
    async solo(c, el) {
      const t = db.get('timers', el.dataset.id);
      if (!t) return;
      if (el.dataset.do === 'stop') { await db.del('timers', t.id); toast(`${t.label}のタイマーを終えました`, { action: '取り消す', onAction: () => db.put('timers', t) }); } else await db.put('timers', applySide(t, el.dataset.do));
    },
    plan(c, el) {
      const p = planOf(db.get('plans', el.dataset.id));
      if (!p.recipe) throw new Error('予定のレシピが見つかりません');
      return startBake(p.recipe, p.pieces / p.recipe.pieces, p.id);
    },
  },
};

/* ------------------------------------------------ BAKING MODE */
let stepChangedAt = 0;          // 工程が変わった時刻(続けて押して 2 工程進むのを防ぐ)
const GUARD_MS = 900;
/** 画面を点けたままにするか(Ver.3.2 §12)。長い発酵などの待つ工程では点けない。工程ごとに切り替えられる */
const awakeFor = (s) => !!s && s.status === 'active' && S.wantsAwake(S.current(s));
const update = async (c, f, msg) => {
  const prev = db.get('sessions', c.params.id);
  const next = await saveSession(f(prev, Date.now()));
  if (next.index !== prev.index || next.status !== prev.status) stepChangedAt = Date.now();
  keepAwake(awakeFor(next));
  buzz(14);
  if (msg) toast(msg, { action: '取り消す', onAction: () => saveSession(prev) });
  return next;
};

export const baking = {
  nav: 'bake', chrome: false, cls: 'baking', title: 'BAKING MODE',
  load: ({ params }) => ({ s: db.get('sessions', params.id), shots: photosOfSession(params.id).length }),
  enter: (ctx) => keepAwake(awakeFor(db.get('sessions', ctx.params.id))),
  leave: () => keepAwake(false),
  view({ s, shots }) {
    if (!s) return html`${bar('BAKING MODE', { back: 'bake' })}${empty('loaf', 'この製パンは見つかりませんでした。')}`;
    if (s.status !== 'active') return html`${bar('BAKING MODE', { back: 'bake' })}${empty('check', 'この製パンは終わっています。', html`<a class="btn primary" href="#/records">記録を見る</a>`)}`;
    const st = S.current(s), next = S.nextStep(s), t = st.timer, K = S.KINDS[st.kind] ?? {};
    const paused = t && isPaused(t);
    const over = t && !paused && endsAt(t) < Date.now();
    const lastCheck = st.checks.at(-1);
    const armed = st.sec > 0 && !t;                       // 焼成など、入れてから始めるタイマー
    // Ver.3.2:日付をまたぐ製パンは「2日目」と出す。工程の材料・手順・POINT は入っているものだけ
    const day = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(s.startedAt).setHours(0, 0, 0, 0)) / 86400000) + 1;
    const uses = useRows(s.ingredients, st);
    const todoDone = st.todoDone ?? [];
    const awake = S.wantsAwake(st);
    return html`
    <div class="bk" style="--field:${tempColor(st.temp)}">
      <header class="bk-head"><button class="ib" data-act="go" data-to="bake" aria-label="BAKING MODE を閉じる(タイマーは動き続けます)">${icon('close')}</button><span class="n">BAKING MODE</span><button class="ib" data-act="steps" aria-label="工程の一覧">${icon('list')}</button></header>
      <div class="bk-where"><p>${s.name}${day > 1 ? html`<span class="bk-day">${day}日目</span>` : ''}</p><p class="n">STEP ${String(s.index + 1).padStart(2, '0')} / ${s.steps.length}</p></div>
      ${strip(s.steps, { index: s.index })}

      ${s.side.length ? html`<ul class="side-list">${s.side.map((x) => sideRow(x, 'side'))}</ul>` : ''}

      <div class="bk-main">
        <h1 class="title">${st.name}</h1>
        ${t ? html`<p class="bk-clock ${t.ms >= 3600000 ? 'long' : ''} ${paused ? 'is-paused' : ''}" role="timer" data-key="clk-${s.index}-run">${clock(t)}</p>` : armed ? html`<p class="bk-clock ${st.sec >= 3600 ? 'long' : ''} idle" data-key="clk-${s.index}-arm"><span class="n">${fmtClockOf(st.sec)}</span></p>` : html`<p class="bk-clock work" role="timer" data-key="clk-${s.index}-work"><span class="n" data-since="${st.startedAt}"></span></p>`}
        <p class="bk-state ${paused ? 'is-paused' : over ? 'is-over' : !t && !armed ? 'is-work' : ''}">${t ? (paused ? html`${icon('pause')}一時停止中` : over ? html`${icon('bell')}予定より超過` : html`<span class="n">${fmtWhen(endsAt(t))}</span> まで`) : armed ? (st.kind === 'bake' ? 'オーブンに入れたら始める' : `目安 ${fmtDuration(st.sec)}`) : html`作業の工程・経過時間<small>終わったら「工程完了」を押します</small>`}</p>
        ${st.temp != null ? html`<p class="bk-temp">${st.kind === 'bake' ? 'オーブン' : '目標温度'} <b class="n">${tempText(st)}</b><button class="bk-act" data-act="atemp" aria-label="実際の温度を記録">${st.actualTemp != null ? html`実測 <b class="n">${st.actualTemp}℃</b>` : '実測を記録'}</button></p>` : ''}
        ${st.note ? html`<p class="bk-note">${st.note}</p>` : ''}
      </div>
      ${uses.length ? html`<section class="bk-card bk-uses" aria-label="この工程で使う材料"><h2>今回使用する材料</h2><ul>${uses.map((u) => html`<li><span>${u.name}</span><b class="n">${u.ref ? html`<small>全量</small>` : ''}${fmtG(u.g)}<i>g</i></b></li>`)}</ul>
        <a class="btn wide" href="#/weigh/${s.recipeId}?session=${s.id}&step=${s.index}">${icon('scale')}計量する</a></section>` : ''}
      ${st.todo?.length ? html`<section class="bk-card bk-todo" aria-label="作業手順"><h2>作業手順<small><span class="n">${todoDone.length}</span> / <span class="n">${st.todo.length}</span></small></h2>
        <ul>${st.todo.map((x, k) => html`<li><button aria-pressed="${todoDone.includes(k)}" data-act="todo" data-k="${k}"><span class="bk-box">${icon('check')}</span><span>${x}</span></button></li>`)}</ul></section>` : ''}
      ${st.caution ? html`<p class="bk-card bk-point"><b>POINT</b><span>${st.caution}</span></p>` : ''}
      ${st.cue && !K.check ? html`<p class="bk-card bk-point"><b>完了の目安</b><span>${st.cue}</span></p>` : ''}
      ${st.photoId && db.get('photos', st.photoId) ? html`<figure class="bk-card bk-ref">${photo(db.get('photos', st.photoId), { cls: 'r45' })}<figcaption>参考写真</figcaption></figure>` : ''}

      ${K.check ? html`<div class="bk-check"><p><b>生地の状態</b>${lastCheck ? html`<span>${S.CHECKS[lastCheck.state]} <span class="n">${fmtTime(lastCheck.at)}</span></span>` : over ? html`<span class="bk-ask">${icon('bell')}生地を確認してください</span>` : html`<span class="bk-none">未確認</span>`}</p>${st.cue ? html`<p class="bk-cue"><small>目安</small><span>${st.cue}</span></p>` : ''}
        <div class="seg">${Object.entries(S.CHECKS_SHORT).map(([k, l]) => html`<button aria-pressed="${lastCheck?.state === k}" aria-label="${S.CHECKS[k]}" data-act="check" data-v="${k}">${lastCheck?.state === k ? icon('check') : ''}${l}</button>`)}</div></div>` : ''}

      ${t ? html`<div class="bk-adj"><button class="n" data-act="ext" data-m="-1">−1分</button><button data-act="pause" class="${paused ? 'resume' : ''}">${icon(paused ? 'play' : 'pause')}${paused ? '再開する' : '一時停止'}</button><button class="n" data-act="ext" data-m="5">+5分</button></div>` : ''}

      <div class="bk-tools">
        <label>${icon('camera')}写真${shots ? html`<b class="n">${shots}</b>` : ''}<input class="sr" type="file" accept="image/*" capture="environment" data-onchange="shot"></label>
        <button data-act="note">${icon('note')}メモ${s.notes.length ? html`<b class="n">${s.notes.length}</b>` : ''}</button>
        <button data-act="timer">${icon('timer')}別タイマー</button>
      </div>
      ${wakeSupported && db.setting('wake', true) ? html`<label class="switch bk-awake"><span>画面を点けたままにする<small>${S.isLongWait(st) ? '長い待ち時間の工程なので、ふだんは点けません' : 'この工程の間だけ'}</small></span><input type="checkbox" data-onchange="awake" ${awake ? 'checked' : ''}></label>` : ''}
      ${!wakeSupported ? html`<p class="bk-hint">この端末では画面が自動で消えます。端末の自動ロックを長めにしてください。</p>` : ''}
    </div>
    <div class="bk-dock" style="--field:${tempColor(st.temp)}">
      ${armed ? html`<button class="bk-done start" data-act="start">${icon('play')}${st.kind === 'bake' ? '焼成を始める' : 'タイマーを始める'}</button>` : html`<button class="bk-done" data-act="done">${S.isLast(s) ? '焼き上がり 記録へ進む' : '工程完了'}</button>`}
      <div class="bk-next">${s.index ? html`<button data-act="prev" aria-label="前の工程 ${S.prevStep(s).name} を見る">${icon('back')}前の工程</button>` : html`<span></span>`}
        <p><span class="n">NEXT</span><b>${next ? next.name : '記録'}</b></p>
        <button data-act="${armed ? 'done' : 'skip'}">${armed ? '完了にする' : 'スキップ'}${icon('next')}</button></div>
    </div>`;
  },
  actions: {
    start: (c) => update(c, S.startTimer),
    pause: (c) => update(c, S.togglePause),
    ext: (c, el) => update(c, (s, now) => S.extendStep(s, Number(el.dataset.m) * MIN, now)),
    check(c, el) { return update(c, (s, now) => S.addCheck(s, el.dataset.v, now), `生地の状態を「${S.CHECKS[el.dataset.v]}」で記録しました`); },
    async done(c) {
      if (Date.now() - stepChangedAt < GUARD_MS) return;
      const name = S.current(c.state.s).name; const s = await update(c, S.completeStep, `${name}を完了しました`); if (s.status === 'done') await finish(s); },
    async skip(c) {
      const name = S.current(c.state.s).name;
      if (!await confirmSheet({ title: `${name}をスキップしますか`, text: 'この工程は「スキップ」として記録され、次の工程に進みます。あとから工程の一覧で戻せます。', yes: 'スキップする', danger: false })) return;
      const s = await update(c, S.skipStep, `${name}をスキップしました`);
      if (s.status === 'done') await finish(s);
    },
    async side(c, el) {
      const { id, do: what } = el.dataset;
      const label = c.state.s.side.find((t) => t.id === id)?.label;
      if (what === 'stop') await update(c, (s) => S.removeSide(s, id), `${label}を終えました`); else await update(c, (s) => S.updateSide(s, id, (t) => applySide(t, what)));
    },
    timer: (c) => timerSheet((t) => update(c, (s, now) => S.addSide(s, { id: db.uid(), ...t, now }))),
    async shot(c, el) {
      const s = c.state.s;
      const [p] = await addFiles(el.files, { kind: 'process', sessionId: s.id, recipeId: s.recipeId });
      el.value = '';
      if (p) { await db.patch('photos', p.id, { caption: S.current(s).name }); toast(`${S.current(s).name}の写真を保存しました`); }
    },
    note: (c) => noteSheet(c),
    todo: (c, el) => update(c, (s) => S.toggleTodo(s, s.index, Number(el.dataset.k))),
    awake: (c, el) => update(c, (s) => S.setAwake(s, s.index, el.checked)),
    atemp: (c) => tempSheet(c),
    prev: (c) => stepsSheet(c, c.state.s.index - 1),
    steps: (c) => stepsSheet(c, c.state.s.index),
  },
};
const fmtClockOf = (sec) => fmtSpan(sec * 1000);
/** 終わりの時刻。始まりと同じ日なら時刻だけ */
const sameDayTime = (a, b) => (new Date(a).toDateString() === new Date(b).toDateString() ? fmtTime(b) : fmtWhen(b));

const QUICK_NOTES = ['生地がべたつく', '生地がかたい', '膨らみが早い', '膨らみが遅い', '室温が高い', '焼き色が早い'];
function noteSheet(c) {
  openSheet({
    title: '簡易メモ', load: () => ({ text: '' }),
    view: () => html`<div class="chips">${QUICK_NOTES.map((t) => html`<button class="chip" data-act="quick" data-t="${t}">${t}</button>`)}</div>
      <label class="field"><span>自由に書く</span><textarea class="in" data-oninput="text" placeholder="例:水を 5g 減らした"></textarea></label>
      <button class="btn primary big wide" style="margin-top:12px" data-act="save">メモを残す</button>
      ${c.state.s.notes.length ? html`<ul class="rows" style="margin-top:20px">${c.state.s.notes.toReversed().map((n) => html`<li class="row"><span class="grow">${n.text}<small>${n.step} <span class="n">${fmtTime(n.at)}</span></small></span></li>`)}</ul>` : ''}`,
    actions: {
      text: (x, el) => { x.state.text = el.value; },
      async quick(x, el) { closeSheet(); await update(c, (s, now) => S.addNote(s, el.dataset.t, now), `「${el.dataset.t}」とメモしました`); },
      async save(x) { const t = x.state.text.trim(); if (!t) return; closeSheet(); await update(c, (s, now) => S.addNote(s, t, now), 'メモを残しました'); },
    },
  });
}

/** 実際の温度(捏ね上げ温度・オーブンの温度など)。入れなくても進められる */
function tempSheet(c) {
  const s = c.state.s, st = S.current(s), i = s.index;
  const label = st.kind === 'bake' ? 'オーブンの実際の温度' : st.kind === 'mix' ? '捏ね上げ温度' : '実際の温度';
  let v = st.actualTemp ?? '';
  openSheet({
    title: label,
    view: () => html`<p class="lead">予定は <b class="n">${tempText(st)}</b> です。測った値を残すと、記録と比較で予定と並べて見られます。</p>
      <label class="field"><span>${label}</span><span class="unit"><input class="in num" inputmode="decimal" value="${v}" placeholder="例:24.5" data-oninput="v"><i>℃</i></span></label>
      <button class="btn primary big wide" data-act="ok">記録する</button>${st.actualTemp != null ? html`<button class="btn quiet wide" data-act="clear">記録を消す</button>` : ''}`,
    actions: {
      v: (x, el) => { v = el.value; },
      async ok() { const n = Number(String(v).replace(',', '.')); if (v === '' || !Number.isFinite(n)) return toast('温度を入れてください'); closeSheet(); await update(c, (x) => S.setActualTemp(x, i, n), `${label}を ${n}℃ で記録しました`); return null; },
      async clear() { closeSheet(); await update(c, (x) => S.setActualTemp(x, i, null)); },
    },
  });
}

/** 工程の一覧。終わった工程は実際の時刻、これからの工程は今の工程の終わりから順に並べた予定の時刻(日付をまたぐときは日付も)を出す */
function stepsSheet(c, focus) {
  const s = c.state.s;
  const cur = S.current(s);
  let at = cur.timer && !isPaused(cur.timer) ? endsAt(cur.timer) : Math.max(Date.now(), (cur.startedAt ?? Date.now()) + cur.sec * 1000);
  const plan = s.steps.map((x, i) => { if (i <= s.index) return null; const from = at; at += (x.sec || 0) * 1000; return from; });
  openSheet({
    title: '工程の一覧',
    view: () => html`<ol class="proc sheet-proc">${s.steps.map((x, i) => { const a = S.actualSec(x); return html`<li id="sp-${i}" class="${i === s.index ? 'now' : x.status}" style="--c:${tempColor(x.temp)}"><span class="n proc-i">${x.status === 'done' ? icon('check') : i + 1}</span><div><h3>${x.name}${i === s.index ? html`<em>いま</em>` : x.status === 'skipped' ? html`<em>スキップ</em>` : ''}</h3><p class="proc-m"><b>${fmtDuration(x.sec)}</b>${x.temp != null ? html`<b class="n">${tempText(x)}</b>` : ''}${a != null ? html`<span>実際 ${fmtDuration(a)}</span>` : ''}${x.checks.length ? html`<span>${S.CHECKS[x.checks.at(-1).state]}</span>` : ''}</p>
        <p class="proc-at n">${x.startedAt ? `${fmtWhen(x.startedAt)}${x.endedAt ? `〜${sameDayTime(x.startedAt, x.endedAt)}` : ' から'}` : plan[i] ? `予定 ${fmtWhen(plan[i])}` : ''}</p>${x.note ? html`<p>${x.note}</p>` : ''}</div></li>`; })}</ol>
      <div class="stack" style="margin-top:20px">${s.index ? html`<button class="btn" data-act="reopen">${icon('undo')}ひとつ前の工程に戻る</button>` : ''}<button class="btn danger" data-act="quit">この製パンを中止する</button></div>`,
    enter: (x) => x.el.querySelector(`#sp-${focus}`)?.scrollIntoView({ block: 'center' }),
    actions: {
      async reopen() { closeSheet(); await update(c, (v) => S.reopenPrev(v)); toast(`${S.prevStep(s).name}に戻りました`); },
      async quit() {
        if (!await confirmSheet({ title: '製パンを中止しますか', text: 'タイマーを止めて、この製パンを終わりにします。記録は作られません。撮った写真はギャラリーに残ります。', yes: '中止する' })) return;
        go('bake');
        await db.patch('sessions', s.id, { status: 'cancelled', finishedAt: Date.now() });
        toast('製パンを中止しました', { action: '取り消す', onAction: () => saveSession(s) });
      },
    },
  });
}

/** 全工程が終わったら記録を作り、途中で撮った写真を移して、評価の入力へ進む */
async function finish(s) {
  chime();
  const bake = await db.put('bakes', S.toBake(s, { id: db.uid() }));
  await Promise.all(photosOfSession(s.id).map((p, i) => db.put('photos', { ...p, bakeId: bake.id, order: 100 + i })));
  go(`quick/${bake.id}?done=1`, { replace: true });
  refresh();
}
