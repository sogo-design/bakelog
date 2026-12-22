// パン図鑑(2 列)と、ピンチで拡大・スワイプで切り替える写真ビューア。
import { html, render } from '../ui/html.js';
import { icon, pips } from '../ui/icons.js';
import { photo, bar, empty, fmtDay, fmtShort, pager } from '../ui/parts.js';
import { go } from '../ui/app.js';
import * as db from '../data/db.js';
import { PHOTO_KINDS, hydrate, releaseFull } from '../data/photos.js';

const nameOf = (p) => db.get('bakes', p.bakeId)?.name ?? db.get('recipes', p.recipeId)?.name ?? db.get('sessions', p.sessionId)?.name ?? '';
const ratingOf = (p) => db.get('bakes', p.bakeId)?.rating ?? 0;
const PREF = 'bakelog:gallery';
const pref = () => JSON.parse(localStorage.getItem(PREF) ?? '{}');
const KINDS = [['', 'すべて'], ['*pick', 'BEST'], ['*best', '高評価'], ...Object.entries(PHOTO_KINDS)];
/** 自分で選んだ BEST BAKE(自動では選ばない)。写真の best で持つ */
const isPick = (p) => !!p.best;

/** 左右の列に、いま低いほうから詰める。写真の縦横比はそのまま使う */
function masonry(list) {
  const cols = [[], []], h = [0, 0];
  for (const p of list) {
    const r = p.w && p.h ? Math.min(1.6, Math.max(0.6, p.h / p.w)) : 1.25;
    const k = h[0] <= h[1] ? 0 : 1;
    cols[k].push([p, r]); h[k] += r + 0.12;
  }
  return cols;
}
const monthOf = (t) => { const d = new Date(t); return `${d.getFullYear()}年${d.getMonth() + 1}月`; };
/** 絞り込んで、月ごと(新しい順)かパンごと(写真の多い順)にまとめる */
function arrange({ kind, bread, group, photos }) {
  const rows = photos.filter((p) => (!kind || (kind === '*best' ? ratingOf(p) >= 4 : kind === '*pick' ? isPick(p) : p.kind === kind)) && (!bread || nameOf(p) === bread));
  const groups = new Map();
  for (const p of rows) { const k = group === 'bread' ? nameOf(p) || 'そのほか' : monthOf(p.takenAt); const l = groups.get(k); if (l) l.push(p); else groups.set(k, [p]); }
  const list = group === 'bread' ? [...groups].sort((x, y) => y[1].length - x[1].length) : [...groups];
  return { rows, list };
}

/** 描く枚数を limit までに切る(まとまりの途中で切ってよい)。見出しの枚数は切る前の数 */
function cut(list, limit) {
  const out = [];
  let left = limit;
  for (const [k, ps] of list) { if (left <= 0) break; out.push([k, ps.slice(0, left), ps.length]); left -= ps.length; }
  return out;
}
const galPager = pager(120);

export default {
  nav: 'gallery', cls: 'gallery', title: 'GALLERY',
  enter: (ctx) => galPager.enter(ctx),
  leave: (ctx) => galPager.leave(ctx),
  load: ({ state }) => ({ limit: state.limit ?? galPager.initial(), kind: state.kind ?? '', bread: state.bread ?? '', group: state.group ?? pref().group ?? 'month', bare: state.bare ?? !!pref().bare, photos: db.all('photos').sort((a, b) => b.takenAt - a.takenAt) }),
  view({ kind, bread, group, bare, photos, limit }) {
    const breads = [...new Set(photos.map(nameOf).filter(Boolean))];
    const { rows, list } = arrange({ kind, bread, group, photos });
    const picks = !kind && !bread ? photos.filter(isPick) : [];
    const tile = ([p, r]) => html`<button class="g-item" data-act="open" data-id="${p.id}" data-key="${p.id}" style="--r:${r.toFixed(3)}">${photo(p, { alt: nameOf(p) })}${bare ? '' : html`<span class="g-cap"><b>${group === 'bread' ? html`<span class="n">${fmtShort(p.takenAt)}</span>` : nameOf(p)}</b>${p.kind !== 'finish' ? html`<small>${PHOTO_KINDS[p.kind]}</small>` : ''}</span>`}</button>`;
    return html`${bar('GALLERY', { right: html`<span class="n g-n">${rows.length}</span><button class="ib" data-act="bare" aria-pressed="${bare}" aria-label="${bare ? '名前を表示する' : '写真だけを表示する'}">${icon(bare ? 'list' : 'image')}</button>` })}
      ${photos.length ? html`<div class="g-filter">
          <div class="chips scroll" role="group" aria-label="写真の種類">${KINDS.filter(([v]) => v !== '*pick' || photos.some(isPick)).map(([v, l]) => html`<button class="chip" aria-pressed="${kind === v}" data-act="kind" data-v="${v}">${kind === v ? icon('check') : ''}${l}</button>`)}
            ${breads.length > 1 ? html`<label class="chip g-bread ${bread ? 'on' : ''}"><span class="sr">パンで絞り込む</span><select data-onchange="bread"><option value="">すべてのパン</option>${breads.map((b) => html`<option value="${b}" ${b === bread ? 'selected' : ''}>${b}</option>`)}</select>${icon('down')}</label>` : ''}</div>
          <div class="seg g-group" role="group" aria-label="まとめ方"><button aria-pressed="${group === 'month'}" data-act="group" data-v="month">月ごと</button><button aria-pressed="${group === 'bread'}" data-act="group" data-v="bread">パンごと</button></div>
        </div>
        ${picks.length ? html`<section class="g-best" aria-label="BEST BAKE(自分で選んだ写真)"><h2 class="g-h">BEST BAKE<small>自分で選んだ写真</small></h2>
          <div class="g-best-row">${picks.map((p) => html`<button class="g-best-item" data-act="open" data-id="${p.id}" data-key="best-${p.id}" data-from="best">${photo(p, { v: 'full', alt: nameOf(p) })}${bare ? '' : html`<span class="g-cap"><b>${nameOf(p)}</b><small class="n">${fmtShort(p.takenAt)}</small></span>`}</button>`)}</div></section>` : ''}
        ${cut(list, limit).map(([k, ps, n]) => html`<section class="g-sec ${bare ? 'bare' : ''}" data-key="g-${k}"><h2 class="g-h">${k}<small class="n">${n}</small></h2>
          <div class="g-cols">${masonry(ps).map((col) => html`<div>${col.map(tile)}</div>`)}</div></section>`)}
        ${galPager.button(rows.length - limit)}
        ${rows.length ? '' : empty('image', kind === '*best' ? '評価 4 以上の記録の写真がまだありません。' : 'この条件の写真はまだありません。')}
        ${photos.length && !photos.some(isPick) ? html`<p class="hint g-tip">${icon('star')}写真を開いて「BEST」を押すと、ここに大きく並べられます。</p>` : ''}`
      : empty('gallery', '焼いたパンの写真を登録すると、自分だけの図鑑になります。', html`<a class="btn primary" href="#/quick">写真から記録をつける</a>`)}`;
  },
  actions: {
    // 絞り込みを変えたら、描く枚数は初めに戻す
    kind: (c, el) => c.set({ kind: el.dataset.v, limit: galPager.reset() }),
    bread: (c, el) => c.set({ bread: el.value, limit: galPager.reset() }),
    more: (c) => galPager.more(c),
    group(c, el) { localStorage.setItem(PREF, JSON.stringify({ ...pref(), group: el.dataset.v })); c.set({ group: el.dataset.v }); },
    bare(c) { const bare = !c.state.bare; localStorage.setItem(PREF, JSON.stringify({ ...pref(), bare })); c.set({ bare }); },
    open(c, el) {
      // まとめた順に送れるようにする
      const all = arrange(c.state).list.flatMap(([, ps]) => ps);
      openViewer(el.dataset.from === 'best' ? c.state.photos.filter(isPick) : all, el.dataset.id, el);
    },
  },
};

/* ------------------------------------------------ ビューア */
export function openViewer(list, id, from = null) {
  let i = Math.max(0, list.findIndex((p) => p.id === id));
  const el = document.createElement('dialog');
  el.className = 'viewer';
  el.setAttribute('aria-label', '写真');
  document.body.append(el);
  el.showModal();
  let z = { s: 1, x: 0, y: 0 }, drag = 0, anim = false;
  const pts = new Map();

  const paint = () => {
    const p = list[i], b = db.get('bakes', p.bakeId);
    const slide = (q, d) => (q ? html`<div class="v-s" data-key="${q.id}" style="--d:${d}">${photo(q, { v: 'full', alt: nameOf(q) })}</div>` : '');
    render(el, html`<div class="v-track">${slide(list[i - 1], -1)}${slide(p, 0)}${slide(list[i + 1], 1)}</div>
      <header><button class="ib" data-v-act="close" aria-label="閉じる">${icon('close')}</button><span class="n">${i + 1} / ${list.length}</span></header>
      <button class="ib v-arrow l" data-v-act="prev" aria-label="前の写真" ${i ? '' : 'hidden'}>${icon('back')}</button><button class="ib v-arrow r" data-v-act="next" aria-label="次の写真" ${i < list.length - 1 ? '' : 'hidden'}>${icon('next')}</button>
      <footer><div><b>${nameOf(p)}</b><small><span>${fmtDay(p.takenAt, { year: true })}</span><span>${PHOTO_KINDS[p.kind]}</span>${p.sample ? html`<span>サンプル写真</span>` : ''}</small>${b?.rating ? pips(b.rating) : ''}</div><button class="v-best" data-v-act="best" aria-pressed="${!!p.best}" aria-label="${p.best ? 'BEST から外す' : 'BEST に選ぶ'}">${icon('star', p.best ? 'fill' : '')}BEST</button>${b ? html`<button class="v-rec" data-v-act="rec">記録${icon('next')}</button>` : ''}</footer>`);
    hydrate(el);
    place();
  };
  const place = () => {
    const tr = el.querySelector('.v-track');
    tr.classList.toggle('anim', anim);
    tr.style.setProperty('--x', `${drag}px`);
    const im = tr.querySelector('[style*="--d:0"] img');
    if (im) im.style.transform = z.s === 1 ? '' : `translate(${z.x}px, ${z.y}px) scale(${z.s})`;
    el.classList.toggle('zoomed', z.s > 1);
  };
  const clamp = () => { const mx = (innerWidth * (z.s - 1)) / 2, my = (innerHeight * (z.s - 1)) / 2; z.x = Math.min(mx, Math.max(-mx, z.x)); z.y = Math.min(my, Math.max(-my, z.y)); };
  const move = (d) => {
    const j = i + d;
    anim = true;
    if (!list[j]) { drag = 0; place(); return; }
    drag = -d * innerWidth;
    place();
    setTimeout(() => { el.querySelectorAll('img').forEach((im) => { im.style.transform = ''; }); i = j; drag = 0; anim = false; z = { s: 1, x: 0, y: 0 }; paint(); }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 220);
  };
  const close = () => { el.close(); el.remove(); removeEventListener('hashchange', close); releaseFull(); };

  let start = null, tapAt = 0, moved = false, tapTimer = 0;
  const two = () => { const [a, b] = [...pts.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
  el.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    el.setPointerCapture(e.pointerId);
    anim = false;
    moved = pts.size > 1;
    start = { x: e.clientX, y: e.clientY, z: { ...z }, pinch: pts.size === 2 ? two() : null, t: e.timeStamp };
  });
  el.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId) || !start) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2 && start.pinch) {
      const n = two(), s = Math.min(5, Math.max(1, (start.z.s * n.d) / start.pinch.d)), k = s / start.z.s;
      const cx = start.pinch.x - innerWidth / 2, cy = start.pinch.y - innerHeight / 2;      // つまんだ位置を中心に拡大する
      z = { s, x: cx - (cx - start.z.x) * k + (n.x - start.pinch.x), y: cy - (cy - start.z.y) * k + (n.y - start.pinch.y) };
      clamp();
    } else if (pts.size === 1) {
      const dx = e.clientX - start.x, dy = e.clientY - start.y;
      if (Math.hypot(dx, dy) > 6) moved = true;
      if (z.s > 1) { z.x = start.z.x + dx; z.y = start.z.y + dy; clamp(); } else if (Math.abs(dx) > Math.abs(dy)) drag = dx * (list[i - Math.sign(dx)] ? 1 : 0.3);
    }
    place();
  });
  const up = (e) => {
    if (!pts.delete(e.pointerId)) return;
    if (pts.size === 1) { const [a] = pts.values(); start = { x: a.x, y: a.y, z: { ...z }, pinch: null, t: e.timeStamp }; return; }
    if (z.s <= 1.02) z = { s: 1, x: 0, y: 0 };
    if (!moved && e.type === 'pointerup') {                                                   // ダブルタップで拡大
      if (e.timeStamp - tapAt < 320) { clearTimeout(tapTimer); z = z.s > 1 ? { s: 1, x: 0, y: 0 } : { s: 2.5, x: (innerWidth / 2 - e.clientX) * 1.5, y: (innerHeight / 2 - e.clientY) * 1.5 }; clamp(); tapAt = 0; } else {
        // 1 回だけ軽く押したら、名前やボタンを消して写真だけにする(もう一度押すと戻る)
        tapAt = e.timeStamp; clearTimeout(tapTimer); tapTimer = setTimeout(() => el.classList.toggle('bare'), 330);
      }
    } else if (z.s === 1 && drag) {
      const fast = Math.abs(drag) / Math.max(1, e.timeStamp - start.t) > 0.35;
      move(Math.abs(drag) > innerWidth * 0.28 || (fast && Math.abs(drag) > 24) ? -Math.sign(drag) : 0);
      if (Math.abs(drag) < innerWidth * 0.28 && !fast) { drag = 0; anim = true; }
    }
    place();
  };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('click', (e) => {
    const a = e.target.closest('[data-v-act]')?.dataset.vAct;
    if (a === 'close') close(); else if (a === 'prev') move(-1); else if (a === 'next') move(1); else if (a === 'rec') { const to = list[i].bakeId; close(); go(`record/${to}`); } else if (a === 'best') {
      // 選ぶのは自分で。サンプルの写真もサンプルのまま印だけ付ける
      const p = list[i];
      db.patch('photos', p.id, { best: !p.best }, { keepSample: !!p.sample }).then((n) => { list[i] = n; paint(); });
    }
  });
  el.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') move(-1); if (e.key === 'ArrowRight') move(1); });
  el.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  addEventListener('hashchange', close);
  paint();
  grow(el, from, list[i]);
}

/** 押したサムネイルの位置から、写真を 280ms で広げて開く(動きを減らす設定では広げない) */
function grow(dlg, from, p) {
  const img = from?.querySelector('img');
  const slide = dlg.querySelector('.v-s[style*="--d:0"]');
  if (!img || !slide || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const a = img.getBoundingClientRect(), t = slide.getBoundingClientRect();
  if (!a.width || !t.width) return;
  // ビューアの中で写真が実際に占める大きさ(縦横比を保って画面に収める)
  const r = p.w && p.h ? p.h / p.w : a.height / a.width;
  const cw = Math.min(t.width, t.height / r), ch = cw * r;
  const s = Math.min(a.width / cw, a.height / ch);
  const dx = a.left + a.width / 2 - (t.left + t.width / 2), dy = a.top + a.height / 2 - (t.top + t.height / 2);
  const ease = 'cubic-bezier(0.2, 0.8, 0.2, 1)';
  slide.animate([{ transform: `translate(${dx}px, ${dy}px) scale(${s})` }, { transform: 'none' }], { duration: 280, easing: ease });
  dlg.animate([{ backgroundColor: 'rgb(15 16 18 / 0)' }, { backgroundColor: 'rgb(15 16 18 / 1)' }], { duration: 280, easing: ease });
  for (const x of dlg.querySelectorAll('header, footer, .v-arrow')) x.animate([{ opacity: 0 }, { opacity: 0, offset: 0.5 }, { opacity: 1 }], { duration: 280 });
}
