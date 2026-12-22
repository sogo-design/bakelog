// 冷凍庫管理。一覧の上で 1 タップで減らし、直後に取り消せる。
import { html } from '../ui/html.js';
import { icon } from '../ui/icons.js';
import { bar, empty, fmtShort } from '../ui/parts.js';
import { openSheet, closeSheet, toast } from '../ui/app.js';
import * as db from '../data/db.js';
import { buzz } from '../ui/device.js';
import { num } from '../ui/parts.js';

/** 在庫のある行。古いものから食べられるように並べる */
export const stockRows = () => db.all('freezer').filter((f) => f.qty > 0).sort((a, b) => a.frozenAt - b.frozenAt);

/** 直前に個数を変えた行(その数字だけを短く送って見せる) */
let rolled = { id: null, at: 0 };
export const justChanged = (id) => rolled.id === id && Date.now() - rolled.at < 1500;
export async function change(id, d) {
  const f = db.get('freezer', id);
  if (!f || f.qty + d < 0) return;
  rolled = { id, at: Date.now() };
  buzz(10);
  await db.put('freezer', { ...f, qty: f.qty + d, eatenAt: d < 0 ? Date.now() : f.eatenAt ?? null }, { keepSample: true });
  const left = f.qty + d;
  toast(d < 0 ? (left ? `${f.name}を1個食べました(残り${left}個)` : `${f.name}を食べきりました`) : `${f.name}を1個足しました(残り${left}個)`, { action: '取り消す', onAction: () => db.put('freezer', f, { keepSample: true }) });
}
export const eat = (id) => change(id, -1);
/** 冷凍した日を 1 日目として数える */
const days = (t) => Math.floor((Date.now() - new Date(t).setHours(0, 0, 0, 0)) / 86400000) + 1;

function editSheet(f = {}) {
  const s = { name: '', qty: 1, frozenAt: Date.now(), ...f };
  const names = [...new Set(db.all('recipes').map((r) => r.name))].slice(0, 6);
  const day = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  openSheet({
    title: f.id ? '冷凍パンの編集' : '冷凍庫に入れる',
    view: () => html`<label class="field"><span>パンの名前</span><input class="in" value="${s.name}" data-oninput="name" autocomplete="off"></label>
      ${f.id ? '' : html`<div class="chips" style="margin-top:8px">${names.map((n) => html`<button class="chip" aria-pressed="${s.name === n}" data-act="pick" data-n="${n}">${n}</button>`)}</div>`}
      <div class="field"><span class="flabel">個数</span><div class="stepper wide"><button data-act="d" data-d="-1" aria-label="減らす">${icon('minus')}</button><label><span class="sr">個数</span><input inputmode="numeric" value="${s.qty}" data-oninput="qty"><small>個</small></label><button data-act="d" data-d="1" aria-label="増やす">${icon('plus')}</button></div></div>
      <label class="field"><span>冷凍した日</span><input class="in" type="date" value="${day(s.frozenAt)}" data-onchange="at"></label>
      <div class="stack" style="margin-top:20px"><button class="btn primary big" data-act="save">${f.id ? '保存する' : '冷凍庫に入れる'}</button>${f.id ? html`<button class="btn danger" data-act="del">${icon('trash')}一覧から外す</button>` : ''}</div>`,
    actions: {
      name: (c, el) => { s.name = el.value; },
      pick(c, el) { s.name = el.dataset.n; c.render(); c.el.querySelector('[data-oninput=name]').value = s.name; },
      qty: (c, el) => { s.qty = num(el.value); },
      d(c, el) { s.qty = Math.max(1, (s.qty || 0) + Number(el.dataset.d)); c.render(); c.el.querySelector('.stepper input').value = s.qty; },
      at: (c, el) => { const t = new Date(`${el.value}T12:00`).getTime(); if (t) s.frozenAt = t; },
      async save() {
        if (!s.name.trim() || !(s.qty > 0)) return toast('名前と個数を入れてください');
        closeSheet();
        await db.put('freezer', { ...s, name: s.name.trim() });
        return toast(`${s.name.trim()}を${s.qty}個入れました`);
      },
      async del() { closeSheet(); const keep = db.get('freezer', f.id); await db.del('freezer', f.id); toast(`${keep.name}を一覧から外しました`, { action: '取り消す', onAction: () => db.put('freezer', keep, { keepSample: true }) }); },
    },
  });
}
export const addToFreezer = (b) => editSheet({ name: b.name, qty: b.pieces || 1, recipeId: b.recipeId ?? null });

export default {
  nav: 'more', cls: 'freezer', title: '冷凍庫',
  load: () => ({ rows: stockRows() }),
  view: ({ rows }) => html`${bar('FREEZER STOCK', { back: 'more', right: html`<button class="ib" data-act="add" aria-label="冷凍庫に入れる">${icon('plus')}</button>` })}
    <p class="fz-total"><span class="n">TOTAL</span><b class="n">${rows.reduce((a, r) => a + r.qty, 0)}</b><span>個</span></p>
    ${rows.length ? html`<ul class="rows">${rows.map((f) => html`<li class="row fz" data-key="${f.id}"><button class="grow" data-act="edit" data-id="${f.id}"><strong>${f.name}</strong><small><span class="n">${fmtShort(f.frozenAt)}</span> 冷凍・<span class="n">${days(f.frozenAt)}</span>日目${days(f.frozenAt) > 30 ? html` <em>${icon('bell')}1か月以上</em>` : ''}</small></button>
      <span class="n fz-q"><span class="${justChanged(f.id) ? 'roll' : ''}" data-key="q-${f.id}-${f.qty}">${f.qty}</span><small>個</small></span>
      <span class="stepper"><button data-act="dec" data-id="${f.id}" aria-label="${f.name}を1個食べた">${icon('minus')}</button><button data-act="inc" data-id="${f.id}" aria-label="${f.name}を1個足す">${icon('plus')}</button></span></li>`)}</ul>
      <p class="hint" style="margin-top:16px">古いものから順に並んでいます。名前を押すと編集できます。</p>`
    : empty('snow', '冷凍庫は空です。焼いたパンを入れておくと、残りの数が HOME にも出ます。', html`<button class="btn primary" data-act="add">冷凍庫に入れる</button>`)}`,
  actions: {
    dec: (c, el) => change(el.dataset.id, -1), inc: (c, el) => change(el.dataset.id, 1),
    add: () => editSheet(), edit: (c, el) => editSheet(db.get('freezer', el.dataset.id)),
  },
};
