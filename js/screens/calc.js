// 製パン計算機。結果を画面の上に固定し、入力するたびに更新する。
import { html } from '../ui/html.js';
import { icon } from '../ui/icons.js';
import { bar, num } from '../ui/parts.js';
import { go } from '../ui/app.js';
import * as C from '../core/calc.js';
import { buzz } from '../ui/device.js';

const TABS = [['dough', '分量'], ['hydration', '加水率'], ['temp', '仕込み水温'], ['yeast', 'イースト']];
const KEY = 'bakelog:calc';
const DEF = {
  dough: { pieces: 6, per: 85, loss: 2, rows: [{ name: '水', role: 'liquid', pct: 70 }, { name: '塩', role: 'salt', pct: 2 }, { name: 'イースト', role: 'yeast', pct: 0.5 }, { name: '砂糖', role: 'sugar', pct: 0 }, { name: '油脂', role: 'fat', pct: 0 }] },
  hydration: { flour: 300, water: 216, milk: 0, egg: 0, target: 75 },
  temp: { target: 25, room: 20, flour: 19, friction: 6 },
  yeast: { g: 3, from: 'instant' },
};
const stored = () => { try { return { ...structuredClone(DEF), ...JSON.parse(localStorage.getItem(KEY)) }; } catch { return structuredClone(DEF); } };

/** 入力欄。bad のときは枠を赤くし、読み上げでも「正しくない値」と伝える */
const f = (tab, k, label, unit, v, hint = '', bad = false) => html`<label class="cf"><span>${label}${hint ? html`<small>${hint}</small>` : ''}</span><span class="unit"><input class="in num" inputmode="decimal" enterkeyhint="done" value="${v}" aria-invalid="${bad}" data-oninput="v" data-tab="${tab}" data-k="${k}"><i>${unit}</i></span></label>`;
/**
 * 結果の欄(入力の上に固定)。数字は大きく、下に「何から求めたか」を 1 行で添える。
 * 計算できないときは数字の代わりに「–」と、直し方を出す
 */
const tray = (label, value, unit, sub, { err = '', extra = '' } = {}) => html`<div class="tray ${err ? 'is-err' : ''}" role="status" aria-live="polite"><span>${label}</span><b class="n">${err ? '–' : value}<i>${unit}</i></b>${extra}${err ? html`<p class="t-err">${icon('bell')}${err}</p>` : sub ? html`<p>${sub}</p>` : ''}</div>`;
const ROUND_G = html`<p class="hint round">表示の丸め:重さは 1g 未満を小数 2 桁、100g 未満を小数 1 桁、それ以上を整数で表示します(合計は小数 1 桁)。</p>`;
const pos = (v) => Number.isFinite(v) && v > 0;

const VIEWS = {
  dough({ dough: d }) {
    const rows = [{ name: '粉', role: 'flour', pct: 100 }, ...d.rows];
    const r = C.fromDoughWeight({ pieces: d.pieces, perPiece: d.per, lossPct: d.loss, rows });
    const lossBad = !(d.loss >= 0 && d.loss < 50);
    const rowBad = d.rows.some((x) => !(x.pct >= 0));
    const err = !pos(d.pieces) || !pos(d.per) ? '作る個数と 1 個の生地量は、0 より大きい数を入れてください'
      : lossBad ? '作業で減る分は 0〜50% の範囲で入れてください' : rowBad ? '配合の割合にマイナスは使えません' : '';
    return html`${tray('必要な粉の量', C.fmtG(r.flour), 'g', html`<span class="n">${d.pieces}</span>個 × <span class="n">${d.per}</span>g${d.loss ? html` + 減る分 <span class="n">${d.loss}</span>%` : ''} = 生地 <span class="n">${C.fmtTotal(r.total)}</span>g`, { err })}
      <div class="cf-group">${f('dough', 'pieces', '作る個数', '個', d.pieces, '', !pos(d.pieces))}${f('dough', 'per', '1個の生地量', 'g', d.per, '', !pos(d.per))}${f('dough', 'loss', '作業で減る分', '%', d.loss, 'ボウルや手に残る量。0〜50%', lossBad)}</div>
      <h2 class="sub-h">配合(粉を100%として)</h2>
      <ul class="mix">${d.rows.map((x, i) => html`<li><span>${x.name}</span><span class="unit"><input class="in num" inputmode="decimal" aria-label="${x.name}の割合" aria-invalid="${!(x.pct >= 0)}" value="${x.pct}" data-oninput="row" data-i="${i}"><i>%</i></span><b class="n">${err ? '–' : C.fmtG(r.rows[i + 1].g)}<i>g</i></b></li>`)}</ul>
      ${ROUND_G}
      <button class="btn wide" data-act="toRecipe" style="margin-top:20px">${icon('recipe')}この配合でレシピを作る</button>`;
  },
  hydration({ hydration: h }) {
    // 通常の加水率は「水 ÷ 粉」。牛乳・卵の水分は成分の平均からの推定なので、含めた値は「実効加水率(推定)」として分けて出す
    const ings = [{ role: 'flour', g: h.flour }, { role: 'liquid', g: h.water }, { role: 'liquid', g: h.milk, waterPct: 88 }, { role: 'liquid', g: h.egg, waterPct: 75 }];
    const plain = pos(h.flour) ? (h.water / h.flour) * 100 : null;
    const p = C.hydration(ings), need = (h.flour * h.target) / 100 - C.waterTotal(ings);
    const has = h.milk * 0.88 + h.egg * 0.75 > 0;
    const neg = [h.water, h.milk, h.egg].some((v) => !(v >= 0));
    const err = !pos(h.flour) ? '粉の合計を 0 より大きい数で入れてください(0 では割合を計算できません)' : neg ? '水・牛乳・卵にマイナスは使えません' : '';
    const shown = has ? p : plain;
    const guide = shown == null ? '' : shown < 60 ? 'ベーグルなど、かための生地に多い範囲' : shown < 70 ? '食パンなど、扱いやすい生地に多い範囲' : shown < 80 ? 'ハード系に多い範囲。ややべたつきやすい' : '高加水の範囲。折りたたみで生地をつなぐことが多い';
    return html`${tray(has ? '実効加水率(推定)' : '加水率', C.fmtPct(shown), '%', html`目安:${guide}`, { err, extra: has && !err ? html`<p class="t-sub">水だけの加水率 <b class="n">${C.fmtPct(plain)}</b>%</p>` : '' })}
      <div class="cf-group">${f('hydration', 'flour', '粉の合計', 'g', h.flour, '', !pos(h.flour))}${f('hydration', 'water', '水', 'g', h.water, '', !(h.water >= 0))}${f('hydration', 'milk', '牛乳', 'g', h.milk, '水分 88% と仮定(推定)', !(h.milk >= 0))}${f('hydration', 'egg', '卵', 'g', h.egg, '水分 75% と仮定(推定)', !(h.egg >= 0))}</div>
      <p class="hint">加水率 = 水 ÷ 粉 × 100。実効加水率(推定)は、牛乳と卵に含まれる水分(上の仮定)も水として足した値です。製品や卵の大きさで実際の水分は変わります。</p>
      <h2 class="sub-h">目標の加水率に合わせる</h2>
      <div class="cf-group">${f('hydration', 'target', has ? '目標(実効加水率)' : '目標', '%', h.target, '', !(h.target >= 0))}</div>
      <p class="c-ans">${err ? '–' : Math.abs(need) < 0.5 ? 'ちょうど目標の加水率です。' : html`水をあと <b class="n">${need > 0 ? '+' : '−'}${C.fmtG(Math.abs(need))}g</b> ${need > 0 ? '足します' : '減らします'}。`}</p>
      ${ROUND_G}`;
  },
  temp({ temp: t }) {
    const w = C.waterTemp(t);
    const bad = [t.target, t.room, t.flour, t.friction].some((v) => !Number.isFinite(v));
    return html`${tray('仕込み水の温度', C.fmtTotal(w), '℃', w > 40 ? '40℃を超える水はイーストを弱らせることがあります。粉や室温の値も見直してください' : w < 2 ? '0℃近くになります。氷水を使うか、室温・粉の温度を見直してください' : '小数 1 桁で表示しています', { err: bad ? 'すべての欄に数を入れてください' : '' })}
      <div class="cf-group">${f('temp', 'target', '目標の捏ね上げ温度', '℃', t.target)}${f('temp', 'room', '室温', '℃', t.room)}${f('temp', 'flour', '粉の温度', '℃', t.flour)}${f('temp', 'friction', '捏ねで上がる温度', '℃', t.friction, '手ごねは2〜4、機械は5〜10が目安')}</div>
      <p class="hint">目標 × 3 − 室温 − 粉の温度 − 捏ねで上がる温度</p>`;
  },
  yeast({ yeast: y }) {
    const err = !pos(y.g) ? 'レシピの量を 0 より大きい数で入れてください' : '';
    return html`${err ? html`<p class="c-err">${icon('bell')}${err}</p>` : ''}<div class="cf-group first">${f('yeast', 'g', 'レシピの量', 'g', y.g, '', !pos(y.g))}</div>
      <div class="field"><span class="flabel">レシピのイースト</span><div class="seg">${Object.entries(C.YEAST).map(([k, v]) => html`<button aria-pressed="${y.from === k}" data-act="from" data-v="${k}">${v.label}</button>`)}</div></div>
      <h2 class="sub-h">置き換える量</h2>
      <ul class="ings">${Object.entries(C.YEAST).map(([k, v]) => html`<li><span class="ing-n">${v.label}${k === y.from ? html`<small>レシピのまま</small>` : ''}</span><b class="n">${err ? '–' : C.fmtG(C.convertYeast(y.g, y.from, k))}<i>g</i></b></li>`)}</ul>
      <p class="hint">インスタントドライを 1 として、生イーストは 3 倍、アクティブドライは 1.25 倍の目安で換算しています。銘柄によって違うので、袋の表示があればそちらを優先してください。</p>
      ${ROUND_G}`;
  },
};

export default {
  nav: 'more', cls: 'calc', title: '製パン計算機', manual: true,
  load: ({ query }) => ({ tab: VIEWS[query.tab] ? query.tab : 'dough', ...stored() }),
  view: (s) => html`${bar('製パン計算機', { back: 'more' })}
    <div class="seg c-tabs" role="tablist" aria-label="計算の種類">${TABS.map(([k, l]) => html`<button role="tab" aria-selected="${s.tab === k}" data-act="tab" data-v="${k}">${l}</button>`)}</div>
    <div data-key="${s.tab}">${VIEWS[s.tab](s)}</div>`,
  actions: {
    tab: (c, el) => c.set({ tab: el.dataset.v }),
    from: (c, el) => { buzz(8); c.state.yeast.from = el.dataset.v; save(c); },
    v: (c, el) => { c.state[el.dataset.tab][el.dataset.k] = num(el.value); save(c); },
    row: (c, el) => { c.state.dough.rows[el.dataset.i].pct = num(el.value); save(c); },
    toRecipe(c) {
      const d = c.state.dough;
      const r = C.fromDoughWeight({ pieces: d.pieces, perPiece: d.per, lossPct: d.loss, rows: [{ name: '強力粉', role: 'flour', pct: 100 }, ...d.rows.filter((x) => x.pct > 0)] });
      sessionStorage.setItem('bakelog:draft', JSON.stringify({ pieces: d.pieces, ingredients: r.rows.map(({ name, role, g }) => ({ name, role, g: Number(C.fmtG(g)) })) }));
      go('recipe-edit/new?draft=1');
    },
  },
};
const save = (c) => { const { dough, hydration, temp, yeast } = c.state; localStorage.setItem(KEY, JSON.stringify({ dough, hydration, temp, yeast })); c.render(); };
