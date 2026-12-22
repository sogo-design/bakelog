// 複数の画面で使う部品。
import { html } from './html.js';
import { icon } from './icons.js';
import { tempColor } from '../core/plan.js';
import { endsAt, isPaused, remaining, fmtSpan } from '../core/timer.js';
import { fmtDuration, fmtG, isRef, refWeight, usesOf } from '../core/calc.js';

const W = '日月火水木金土';
const two = (n) => String(n).padStart(2, '0');
export const fmtTime = (t) => { const d = new Date(t); return `${d.getHours()}:${two(d.getMinutes())}`; };
/** 日時の短い表示。今日は時刻だけ、明日・昨日は「明日 9:00」、それ以外は「12/21(月) 9:00」(長い発酵の終了予定などに使う) */
export function fmtWhen(t, now = Date.now()) {
  const d = new Date(t), rel = relDay(t, now);
  return rel === '今日' ? fmtTime(t) : rel === '明日' || rel === '昨日' ? `${rel} ${fmtTime(t)}` : `${d.getMonth() + 1}/${d.getDate()}(${W[d.getDay()]}) ${fmtTime(t)}`;
}
export const fmtDay = (t, { year = false } = {}) => { const d = new Date(t); return `${year ? `${d.getFullYear()}年` : ''}${d.getMonth() + 1}月${d.getDate()}日(${W[d.getDay()]})`; };
export const fmtShort = (t) => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()}`; };
export const fmtEnDate = (t) => new Date(t).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }).toUpperCase();
export const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();
/** 今日 / 明日 / あと 3 日 / 2 日前 */
export function relDay(t, now = Date.now()) {
  const d = Math.round((new Date(t).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 86400000);
  if (d === 0) return '今日';
  if (d === 1) return '明日';
  if (d === -1) return '昨日';
  return d > 0 ? `あと${d}日` : d > -31 ? `${-d}日前` : `${Math.round(-d / 30)}か月前`;
}
/** <input type="datetime-local"> 用の文字列 */
export const toLocal = (t) => { const d = new Date(t); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`; };

/** 写真。仮データは「サンプル」と明示する */
/**
 * 写真。pos は切り抜く位置({ x, y } を 0〜100 の %)。レシピの写真は、編集画面で決めた位置で切り抜く
 * (縦長の一覧と横長の詳細で、パンが枠の外に出ないように)
 */
export function photo(p, { v = 'thumb', cls = '', alt = '', tag = false, pos = null } = {}) {
  if (!p) return html`<span class="ph none ${cls}">${icon('loaf')}</span>`;
  return html`<span class="ph ${cls}" style="${pos ? `--px:${pos.x}%;--py:${pos.y}%` : ''}">${p.url ? html`<img src="${p.url}" alt="${alt}" decoding="async" loading="${v === 'full' ? 'eager' : 'lazy'}">` : html`<img data-pid="${p.id}" data-v="${v}" alt="${alt}">`}${tag && p.sample ? html`<em class="sample-tag" style="font-style:normal">サンプル写真</em>` : ''}</span>`;
}

/** 温度の帯。長さは時間の平方根(10 時間の冷蔵と 2 分のパンチを同じ帯に収めるため) */
export function strip(steps, { index = null, cls = '' } = {}) {
  return html`<span class="strip ${index == null ? '' : 'done'} ${cls}" aria-hidden="true">${steps.map((s, i) => html`<i class="${index != null && i <= index ? 'on' : ''}" style="--w:${Math.max(6, Math.sqrt(s.sec || 60)).toFixed(1)};--c:${tempColor(s.temp)}"></i>`)}</span>`;
}

/** 温度の帯の凡例。色だけに頼らず、何の色かを文字で添える */
export const legend = () => html`<p class="legend"><span><i style="--c:${tempColor(4)}"></i>冷蔵</span><span><i style="--c:${tempColor(27)}"></i>発酵・室温</span><span><i style="--c:${tempColor(220)}"></i>焼成</span><span><i style="--c:${tempColor(null)}"></i>温度の指定なし</span><span>帯の長さは時間</span></p>`;

/** 残り時間。動いている間は data-end を見て毎秒書き換わる */
export function clock(t, cls = '') {
  if (!t) return '';
  if (isPaused(t)) { const r = remaining(t, Date.now()); return html`<span class="n ${cls} paused">${r < 0 ? '+' : ''}${fmtSpan(r)}</span>`; }
  return html`<span class="n ${cls}" data-end="${endsAt(t)}"></span>`;
}

/* ---- 工程の詳細(Ver.3.2 §06)。どれも任意で、入っているものだけを出す */
/** 目標温度。上限があれば「23〜25℃」 */
export const tempText = (st) => (st.temp == null ? '' : st.tempTo != null && st.tempTo !== st.temp ? `${st.temp}〜${st.tempTo}℃` : `${st.temp}℃`);
/** 時間の幅。「16時間〜24時間」 */
export const rangeText = (st) => (st.minSec || st.maxSec ? `${st.minSec ? fmtDuration(st.minSec) : ''}〜${st.maxSec ? fmtDuration(st.maxSec) : ''}` : '');
/** 工程で使う材料の行(今の分量で)。前種の参照は「全量」 */
export const useRows = (ings, st) => usesOf(ings, st.uses).map((i) => ({ name: i.name, ref: isRef(i), g: isRef(i) ? refWeight(ings, i) : i.g }));
/** レシピの工程一覧に出す詳細:使う材料・作業手順・POINT */
export function stepExtras(st, ings) {
  const uses = useRows(ings, st);
  return html`${uses.length ? html`<p class="proc-uses"><b>使う材料</b>${uses.map((u, k) => html`${k ? '、' : ''}<span>${u.name} <span class="n">${u.ref ? '全量' : `${fmtG(u.g)}g`}</span></span>`)}</p>` : ''}
    ${st.todo?.length ? html`<ul class="proc-todo" aria-label="作業手順">${st.todo.map((t) => html`<li>${t}</li>`)}</ul>` : ''}
    ${st.caution ? html`<p class="proc-point"><b>POINT</b>${st.caution}</p>` : ''}`;
}

export const bar = (title, { back = '', right = '' } = {}) => html`<header class="bar">${back ? html`<button class="ib" data-act="back" data-to="${back}" aria-label="戻る">${icon('back')}</button>` : ''}<h1>${title}</h1>${right}</header>`;
export const secHead = (title, { small = '', link = '', label = '' } = {}) => html`<div class="sec-head"><h2>${title}${small ? html`<small>${small}</small>` : ''}</h2>${link ? html`<a class="more-link" href="#/${link}">${label}${icon('next')}</a>` : ''}</div>`;
export const empty = (ic, text, action = '') => html`<div class="empty">${icon(ic)}<p>${text}</p>${action}</div>`;

export const num = (v) => { const n = Number(String(v).replace(/[０-９．]/g, (c) => (c === '．' ? '.' : String.fromCharCode(c.charCodeAt(0) - 0xfee0))).replace(/,/g, '')); return Number.isFinite(n) ? n : 0; };

/**
 * 長い一覧を少しずつ描く(Ver.3.2 性能。記録 1,000 件・写真 3,000 枚を一度に描かない)。
 * 画面の下に近づくと、次の分を自動で足す。ボタン「さらに表示」でも足せる(スクロールしない操作のため)。
 * 足した数は、詳細から戻ったときに同じ位置へ戻れるよう、アプリを開いている間だけ覚える
 */
export function pager(step) {
  let kept = step;
  const more = (ctx) => { kept = (ctx.state.limit ?? step) + step; ctx.set({ limit: kept }); };
  return {
    step,
    initial: () => kept,
    reset() { kept = step; return step; },
    more,
    enter(ctx) {
      let raf = 0;
      ctx.pagerScroll = () => {
        if (raf) return;
        raf = requestAnimationFrame(() => {
          raf = 0;
          if (ctx.el.querySelector('.pager') && innerHeight + scrollY > document.documentElement.scrollHeight - 1600) more(ctx);
        });
      };
      addEventListener('scroll', ctx.pagerScroll, { passive: true });
    },
    leave(ctx) { removeEventListener('scroll', ctx.pagerScroll); },
    button: (left) => (left > 0 ? html`<button class="btn quiet wide pager" data-act="more">さらに表示(残り <span class="n">${left}</span> 件)</button>` : ''),
  };
}
