// 材料管理と買い物リスト。
import { html } from '../ui/html.js';
import { icon } from '../ui/icons.js';
import { bar, empty, num } from '../ui/parts.js';
import { openSheet, closeSheet, toast } from '../ui/app.js';
import * as db from '../data/db.js';
import { buzz } from '../ui/device.js';

const CATS = ['粉', '酵母', '調味料', '乳製品', '具材', 'その他'];
const amount = (g) => (g >= 1000 ? html`<b class="n">${Number((g / 1000).toFixed(2))}</b>kg` : html`<b class="n">${Math.round(g)}</b>g`);
/** 残りの量は正確でなくてよい(Ver.3.0 §15.5)。量が空欄、または「買い足す目安」が 0 のときは知らせない */
export const isLow = (m) => m.stock != null && m.low > 0 && m.stock <= m.low;

async function toShopping(m) {
  if (db.all('shopping').some((s) => !s.done && s.name === m.name)) return toast(`${m.name}は、もう買い物リストにあります`);
  const row = await db.put('shopping', { name: m.name, qty: m.packG ? `${m.packG}g` : '', done: false, createdAt: Date.now() });
  buzz();
  return toast(`${m.name}を買い物リストに入れました`, { action: '取り消す', onAction: () => db.del('shopping', row.id) });
}

function materialSheet(m = {}) {
  const s = { name: '', stock: 0, low: 0, price: 0, packG: 0, category: '粉', ...m };
  const n = (k, l, u, ph = '0') => html`<label class="field"><span>${l}</span><span class="unit"><input class="in num" inputmode="decimal" value="${s[k] ?? ''}" placeholder="${ph}" data-oninput="n" data-k="${k}"><i>${u}</i></span></label>`;
  openSheet({
    title: m.id ? '材料の編集' : '材料を追加',
    view: () => html`<label class="field"><span>材料名</span><input class="in" value="${s.name}" data-oninput="name"><small>レシピと同じ名前にすると、足りない量を自動で調べられます</small></label>
      <div class="field"><span class="flabel">分類</span><div class="chips">${CATS.map((c) => html`<button class="chip" aria-pressed="${s.category === c}" data-act="cat" data-v="${c}">${c}</button>`)}</div></div>
      <p class="hint">残りの量はおおよそで構いません。空欄なら「未入力」として扱い、残りわずかの知らせも出しません。</p>
      <div class="grid-2">${n('stock', '残りの量(およそ)', 'g', '空欄でも可')}${n('low', '買い足す目安', 'g')}${n('packG', '1袋の量', 'g')}${n('price', '1袋の値段', '円')}</div>
      <div class="stack" style="margin-top:20px"><button class="btn primary big" data-act="save">保存する</button>${m.id ? html`<button class="btn" data-act="shop">${icon('cart')}買い物リストに入れる</button><button class="btn danger" data-act="del">${icon('trash')}材料を削除</button>` : ''}</div>`,
    actions: {
      name: (c, el) => { s.name = el.value; }, n: (c, el) => { s[el.dataset.k] = el.dataset.k === 'stock' && el.value.trim() === '' ? null : num(el.value); },
      cat: (c, el) => { s.category = el.dataset.v; c.render(); },
      async save() { if (!s.name.trim()) return toast('材料名を入れてください'); closeSheet(); await db.put('materials', { order: Date.now(), ...s, name: s.name.trim() }); return toast('保存しました'); },
      shop() { closeSheet(); return toShopping(s); },
      async del() { closeSheet(); await db.del('materials', m.id); toast(`${m.name}を削除しました`, { action: '取り消す', onAction: () => db.put('materials', m, { keepSample: true }) }); },
    },
  });
}

export const materials = {
  nav: 'more', cls: 'materials', title: '材料管理',
  load: () => ({ rows: db.all('materials').sort((a, b) => (a.order ?? 0) - (b.order ?? 0)) }),
  view({ rows }) {
    const low = rows.filter(isLow);
    return html`${bar('材料管理', { back: 'more', right: html`<button class="ib" data-act="add" aria-label="材料を追加">${icon('plus')}</button>` })}
      ${low.length ? html`<section class="lowbox"><p><strong>${low.length}品が残り少なくなっています</strong><small>${low.map((m) => m.name).join('、')}</small></p><button class="btn" data-act="allLow">${icon('cart')}まとめて買い物リストへ</button></section>` : ''}
      ${rows.length ? [...CATS, ...new Set(rows.map((m) => m.category).filter((c) => !CATS.includes(c)))].map((cat) => { const list = rows.filter((m) => m.category === cat); return list.length ? html`<h2 class="sub-h">${cat}</h2><ul class="rows">${list.map((m) => html`<li data-key="${m.id}"><button class="row" data-act="edit" data-id="${m.id}"><span class="grow"><strong>${m.name}</strong><small>${m.packG && m.price ? html`100gあたり <span class="n">${Math.round((m.price / m.packG) * 100)}</span>円` : '値段は未登録'}</small></span><span class="m-st ${isLow(m) ? 'low' : ''}">${isLow(m) ? html`<em>残りわずか</em>` : ''}<span>${m.stock == null ? html`<span class="m-none">未入力</span>` : amount(m.stock)}</span></span></button></li>`)}</ul>` : ''; })
      : empty('jar', '粉や酵母の残りを登録すると、足りない材料がすぐ分かります。', html`<button class="btn primary" data-act="add">材料を追加</button>`)}`;
  },
  actions: {
    add: () => materialSheet(), edit: (c, el) => materialSheet(db.get('materials', el.dataset.id)),
    async allLow(c) {
      const open = new Set(db.all('shopping').filter((s) => !s.done).map((s) => s.name));
      const add = c.state.rows.filter((m) => isLow(m) && !open.has(m.name));
      if (!add.length) return toast('残り少ない材料は、もう買い物リストにあります');
      const made = await Promise.all(add.map((m, i) => db.put('shopping', { name: m.name, qty: m.packG ? `${m.packG}g` : '', done: false, createdAt: Date.now() + i })));
      return toast(`${add.length}品を買い物リストに入れました`, { action: '取り消す', onAction: () => made.forEach((x) => db.del('shopping', x.id)) });
    },
  },
};

export const shopping = {
  nav: 'more', cls: 'shopping', title: '買い物リスト',
  load: () => ({ rows: db.all('shopping').sort((a, b) => a.createdAt - b.createdAt) }),
  view({ rows }) {
    const todo = rows.filter((r) => !r.done), done = rows.filter((r) => r.done);
    const item = (r) => html`<li data-key="${r.id}"><button class="row s-item" aria-pressed="${r.done}" data-act="toggle" data-id="${r.id}"><span class="w-mark">${icon('check')}</span><span class="grow"><strong>${r.name}</strong></span><span class="n s-q">${r.qty}</span></button></li>`;
    return html`${bar('買い物リスト', { back: 'more' })}
      <form class="s-add" data-onsubmit="add"><label><span class="sr">買うもの</span><input class="in" name="t" placeholder="買うもの(例:強力粉 1kg)" enterkeyhint="done" autocomplete="off"></label><button class="btn primary" aria-label="追加">${icon('plus')}</button></form>
      ${todo.length ? html`<ul class="rows">${todo.map(item)}</ul>` : empty('cart', rows.length ? '買うものは全部そろいました。' : '買うものを追加してください。レシピの「足りない材料」からも入れられます。')}
      ${done.length ? html`<div class="sec-head" style="margin-top:36px"><h2>買ったもの</h2><button class="more-link" data-act="clear">まとめて片づける</button></div><ul class="rows s-done">${done.map(item)}</ul>` : ''}`;
  },
  actions: {
    async add(c, el, ev) {
      ev.preventDefault();
      const t = el.t.value.trim();
      if (!t) return;
      const m = t.match(/^(.+?)[\s ]+([\d.,]+\s*\S*)$/);
      el.t.value = '';
      await db.put('shopping', { name: m ? m[1] : t, qty: m ? m[2] : '', done: false, createdAt: Date.now() });
    },
    async toggle(c, el) {
      const r = db.get('shopping', el.dataset.id);
      buzz(10);
      await db.put('shopping', { ...r, done: !r.done }, { keepSample: true });
      if (r.done) return;
      const mat = db.all('materials').find((m) => m.name === r.name);
      const g = /^([\d.]+)\s*(kg|g)$/i.exec(r.qty);
      if (!mat || !g) return;
      const plus = Number(g[1]) * (g[2].toLowerCase() === 'kg' ? 1000 : 1);
      toast(`${r.name}を買いました`, { action: `在庫に+${plus}g`, onAction: () => db.put('materials', { ...db.get('materials', mat.id), stock: mat.stock + plus }) });
    },
    async clear(c) {
      const done = c.state.rows.filter((r) => r.done);
      await Promise.all(done.map((r) => db.del('shopping', r.id)));
      toast(`${done.length}件を片づけました`, { action: '取り消す', onAction: () => done.forEach((r) => db.put('shopping', r, { keepSample: true })) });
    },
  },
};
