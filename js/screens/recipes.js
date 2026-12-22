// レシピの一覧・詳細・計量モード。
import { html } from '../ui/html.js';
import { icon, pips } from '../ui/icons.js';
import { photo, strip, bar, secHead, empty, fmtShort, fmtDay, num, legend, stepExtras, tempText, rangeText } from '../ui/parts.js';
import { go, openSheet, closeSheet, toast, back } from '../ui/app.js';
import * as db from '../data/db.js';
import { coverOfRecipe, coverOfBake } from '../data/photos.js';
import { keepAwake, buzz } from '../ui/device.js';
import { saveSession, activeSessions } from '../data/alarms.js';
import { createSession } from '../core/session.js';
import { tempColor } from '../core/plan.js';
import * as C from '../core/calc.js';
import * as R from '../data/research.js';
import { researchPane, labActions, labSummary, labLine, LAB_FILTERS, badge } from './lab.js';
import { STATUS_VIEW } from '../core/versions.js';

/* ------------------------------------------------ 一覧 */
const VIEW_KEY = 'bakelog:recipe-view';
const LEGEND_KEY = 'bakelog:recipe-legend';     // 帯の色の見方を開いておくか(最初は閉じる)
export const list = {
  nav: 'recipe', cls: 'recipes', title: 'RECIPE', manual: true,
  // 並び順は画面を開いたときに決め、お気に入りを切り替えても行を動かさない(押した指の下から行が逃げないように)
  load: ({ query }) => ({ q: '', tag: query.fav ? '*fav' : '', grid: localStorage.getItem(VIEW_KEY) === 'grid', key: localStorage.getItem(LEGEND_KEY) === '1', order: rankOf(db.all('recipes')) }),
  view({ q, tag, grid, key: showKey, order }) {
    const all = db.all('recipes');
    const tags = [...new Set(all.flatMap((r) => r.tags ?? []))];
    const key = q.trim().toLowerCase();
    const sum = new Map(all.map((r) => [r.id, labSummary(r)]));
    const labF = LAB_FILTERS.find(([k]) => k === tag);
    const rows = all.filter((r) => (!tag || (tag === '*fav' ? r.favorite : labF ? labF[2](sum.get(r.id)) : r.tags?.includes(tag)))
      && (!key || `${r.name} ${(r.tags ?? []).join(' ')} ${r.ingredients.map((i) => i.name).join(' ')}`.toLowerCase().includes(key)))
      .sort((a, b) => (order.get(a.id) ?? -1) - (order.get(b.id) ?? -1));
    const meta = (r) => html`<span class="n">${C.fmtPct(C.hydration(r.ingredients))}%</span> 加水・<span class="n">${r.pieces}</span>個・${C.fmtDuration(C.totalSeconds(r.steps))}`;
    // お気に入りは、行とは別のボタン(48px 角)で切り替える。行を押すと詳細へ
    const favBtn = (r) => html`<button class="ib r-fav" data-act="fav" data-id="${r.id}" aria-pressed="${!!r.favorite}" aria-label="${r.name}をお気に入り${r.favorite ? 'から外す' : 'にする'}">${icon('heart', r.favorite ? 'fill' : '')}</button>`;
    return html`${bar('RECIPE', { right: html`<button class="ib" data-act="view" aria-label="${grid ? '一覧で表示' : '写真を並べて表示'}">${icon(grid ? 'list' : 'gallery')}</button><a class="btn add-btn" href="#/recipe-edit/new">${icon('plus')}追加</a>` })}
      <label class="search">${icon('search')}<span class="sr">レシピを検索</span><input class="in" type="search" enterkeyhint="search" placeholder="パンの名前、材料" value="${q}" data-oninput="q"></label>
      ${all.length ? html`<div class="chips scroll" role="group" aria-label="絞り込み">${[['', 'すべて'], ['*fav', 'お気に入り'], ...LAB_FILTERS.map(([k, l]) => [k, l]), ...tags.map((t) => [t, t])].map(([v, l]) => html`<button class="chip" aria-pressed="${tag === v}" data-act="tag" data-v="${v}">${tag === v ? icon('check') : ''}${l}</button>`)}</div>` : ''}
      ${rows.length ? (grid
        ? html`<ul class="rgrid">${rows.map((r) => html`<li data-key="${r.id}"><a href="#/recipe/${r.id}">${photo(coverOfRecipe(r), { alt: r.name, cls: 'r45', pos: r.photoPos })}<strong>${r.name}</strong><small>${meta(r)}</small></a>${favBtn(r)}</li>`)}</ul>`
        : html`<div class="key-row"><span><span class="n">${rows.length}</span>件</span><button class="key-btn" data-act="key" aria-expanded="${showKey}">${icon('info')}帯の色の見方</button></div>
        ${showKey ? legend() : ''}<ul class="rlist">${rows.map((r) => html`<li data-key="${r.id}"><a href="#/recipe/${r.id}">
        ${photo(coverOfRecipe(r), { alt: r.name, cls: 'rl-ph', pos: r.photoPos })}
        <span class="rl-tx"><strong>${r.name}</strong>
          <span class="rl-d">${meta(r)}</span>
          ${labLine(sum.get(r.id))}
          ${strip(r.steps)}</span></a>${favBtn(r)}</li>`)}</ul>`)
      : all.length ? empty('search', '条件に合うレシピがありません。') : empty('recipe', '最初のレシピを登録しましょう。', html`<a class="btn primary" href="#/recipe-edit/new">レシピを追加</a>`)}`;
  },
  actions: {
    q: (c, el) => c.set({ q: el.value }),
    tag: (c, el) => c.set({ tag: el.dataset.v }),
    view(c) { const grid = !c.state.grid; localStorage.setItem(VIEW_KEY, grid ? 'grid' : 'list'); c.set({ grid }); },
    key(c) { const key = !c.state.key; localStorage.setItem(LEGEND_KEY, key ? '1' : '0'); c.set({ key }); },
    async fav(c, el) {
      const r = db.get('recipes', el.dataset.id);
      await db.patch('recipes', r.id, { favorite: !r.favorite });
      buzz(10);
      c.set({});
      popLater(`.r-fav[data-id="${r.id}"]`);
    },
  },
};

/** お気に入りを先に、新しい順。id → 順位 */
const rankOf = (all) => new Map([...all].sort((a, b) => (b.favorite ? 1 : 0) - (a.favorite ? 1 : 0) || (b.createdAt ?? 0) - (a.createdAt ?? 0)).map((r, i) => [r.id, i]));

/** 描き直しのあとで、押したボタンの印を 200ms だけ弾ませる(お気に入り) */
export const popLater = (sel) => requestAnimationFrame(() => requestAnimationFrame(() => {
  for (const el of document.querySelectorAll(sel)) { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); setTimeout(() => el.classList.remove('pop'), 260); }
}));

/* ------------------------------------------------ 分量の調整(詳細と計量モードで共通) */
const scaleKey = (id) => `bakelog:scale:${id}`;
const loadFactor = (id) => Number(sessionStorage.getItem(scaleKey(id))) || 1;
const saveFactor = (id, f) => sessionStorage.setItem(scaleKey(id), f);

function scaled(r, factor) {
  const ings = C.scaleIngredients(r.ingredients, factor);
  return { ings, flour: C.flourTotal(ings), dough: C.doughTotal(ings), pieces: r.pieces * factor };
}
const fmtPieces = (p) => String(Number(p.toFixed(1)));

export async function startBake(r, factor, planId = null) {
  const { ings, pieces } = scaled(r, factor);
  if (!r.steps.length) throw new Error('工程がありません。レシピの編集で追加してください');
  const s = await saveSession(createSession({ id: db.uid(), recipe: r, pieces: Number(fmtPieces(pieces)), ingredients: ings, now: Date.now(), planId }));
  if (planId) await db.del('plans', planId);
  buzz();
  go(`baking/${s.id}`);
}

/* ------------------------------------------------ 詳細 */
/** 名前の上の版の帯:いま見ている版・状態・試作と製パンの回数・「試作する」。BEST 以外を見ているときは、はっきり知らせる */
function verBar(r, vid) {
  const all = R.versionsOf(r.id), nb = R.bakesOfRecipe(r.id).length;
  const st = vid ? R.statusOf(R.version(vid)) : 'best';
  const best = R.bestOf(db.get('recipes', r.id));
  return html`<div class="vbar"><button class="vpick" data-act="vpick" aria-label="表示する版を選ぶ(いまは ${r.versionLabel ?? '–'})"><b class="n">${r.versionLabel ?? 'Ver.1.0'}</b>${badge(st, `${st}-${r.versionId}`)}${icon('down', 'chev')}</button>
    <span class="vbar-m">${all.length > 1 ? html`<span class="n">${all.length}</span>版・` : ''}製パン <span class="n">${nb}</span>回</span></div>
  ${vid ? html`<div class="vnote" role="note" data-key="vnote-${vid}"><p>${icon('info')}<span><b>${r.versionLabel}</b>(${STATUS_VIEW[st].ja})を表示しています。いつもの材料・計量・製パン開始は CURRENT BEST の <b>${best?.label ?? ''}</b> です。</span></p>
    <div class="row-2"><a class="btn sm2" href="#/recipe/${r.id}">BEST を表示</a><button class="btn sm2" data-act="mkBest">${icon('star')}この版を BEST にする</button></div></div>` : ''}`;
}

const TABS = [['about', '概要'], ['ings', '材料'], ['proc', '工程'], ['recs', '記録'], ['lab', '研究']];
const tabKey = (id) => `bakelog:recipe-tab:${id}`;
/** 秒を「4時間30分」に。数字は大きく、単位は小さく組む */
const durHtml = (sec) => { const m = Math.round(sec / 60), h = Math.floor(m / 60); return html`${h ? html`<span>${h}<i>時間</i></span>` : ''}${m % 60 || !h ? html`<span>${m % 60}<i>分</i></span>` : ''}`; };

export const detail = {
  nav: 'recipe', chrome: false, cls: 'recipe has-dock', title: (s) => s.r?.name,
  load({ params, state, query }) {
    // ?v= で版を選んで見る(見るだけで CURRENT BEST は変えない)。指定がなければ CURRENT BEST
    const base = db.get('recipes', params.id);
    const vid = query.v && query.v !== base?.bestId && R.version(query.v)?.recipeId === params.id ? query.v : null;
    const r = base ? R.resolve(base, vid) : null;
    const tab = state.tab ?? query.tab ?? sessionStorage.getItem(tabKey(params.id)) ?? 'ings';
    return { r, vid, tab, factor: state.factor ?? loadFactor(params.id), mode: state.mode ?? 'pieces', bakes: base ? R.bakesOfRecipe(params.id) : [] };
  },
  view({ r, vid, tab, factor, mode, bakes }) {
    if (!r) return html`${bar('レシピ', { back: 'recipe' })}${empty('recipe', 'このレシピは見つかりませんでした。')}`;
    const { ings, flour, dough, pieces } = scaled(r, factor);
    const main = ings.filter((i) => i.role !== 'filling');
    const fill = ings.filter((i) => i.role === 'filling');
    const fillG = fill.reduce((a, i) => a + i.g, 0);
    const cover = coverOfRecipe(r);
    const line = (i) => (C.isRef(i)
      ? html`<li class="ing-ref"><span class="ing-n">${i.name}<small>全量</small></span><b class="n">${C.fmtG(C.refWeight(ings, i))}<i>g</i></b></li>`
      : html`<li><span class="ing-n">${i.name}${i.role === 'filling' ? '' : html`<small class="n">${C.fmtPct(C.bakersPct(i.g, flour))}%</small>`}</span><b class="n">${C.fmtG(i.g)}<i>g</i></b></li>`);
    // Ver.3.2:材料グループ(前種・本生地など)。グループのないレシピは今までどおりの表
    const groups = C.groupsOf(ings);
    const sm = groups.length ? C.summary(ings) : null;
    const preNames = new Set(sm?.pre.map((p) => p.name));
    const num = (v, u) => html`<b class="n">${v}<i>${u}</i></b>`;
    const grouped = () => html`${ings.some((i) => !i.group) ? html`<ul class="ings">${ings.filter((i) => !i.group).map(line)}</ul>` : ''}
      ${groups.map((g) => html`<h3 class="sub-h ing-h ing-g">${g}${preNames.has(g) ? html`<small>前種</small>` : ''}</h3><ul class="ings">${ings.filter((i) => i.group === g).map(line)}</ul>`)}
      <div class="ing-sum">
        <span>総粉量</span>${num(C.fmtTotal(sm.flour), 'g')}<span>総水量</span>${num(C.fmtTotal(sm.water), 'g')}
        <span>全体加水率</span>${num(C.fmtPct(sm.hydration), '%')}${sm.pre.map((p) => html`<span>${sm.pre.length > 1 ? `${p.name}の` : '前種'}加水率</span>${num(C.fmtPct(p.hydration), '%')}`)}
        ${sm.pre.length ? html`<span>前発酵粉比率</span>${num(C.fmtPct(sm.preFlourPct), '%')}` : ''}
        <span>塩分率</span>${num(C.fmtPct(sm.salt), '%')}<span>イースト比率</span>${num(C.fmtPct(sm.yeast), '%')}
        <span>生地総重量</span>${num(C.fmtTotal(dough), 'g')}<span>1個あたり</span>${num(C.fmtG(dough / pieces), 'g')}</div>
      ${fill.length ? html`<div class="ing-sum"><span>具材の合計</span>${num(C.fmtTotal(fillG), 'g')}<span>生地と具材の総量</span>${num(C.fmtTotal(dough + fillG), 'g')}</div>` : ''}`;
    const panes = {
      about: () => html`
        ${r.intro ? html`<p class="r-intro">${r.intro}</p>` : ''}
        <dl class="facts">
          <div><dt>総生地重量(具材を除く)</dt><dd><span class="n">${C.fmtTotal(dough)}</span><i>g</i></dd></div>
          <div><dt>1個あたり</dt><dd><span class="n">${C.fmtG(dough / pieces)}</span><i>g</i></dd></div>
          <div><dt>発酵方法</dt><dd>${r.method || '未設定'}</dd></div>
          <div><dt>工程</dt><dd><span class="n">${r.steps.length}</span><i>工程</i></dd></div>
        </dl>
        ${r.memo ? html`<h3 class="sub-h">メモ</h3><p class="r-memo">${r.memo}</p>` : ''}
        <div class="row-2 r-tools"><a class="btn" href="#/recipe-edit/${r.id}${vid ? `?ver=${vid}` : ''}">${icon('note')}編集</a><button class="btn" data-act="menu">${icon('more')}その他</button></div>`,
      ings: () => html`
        <div class="scaler">
          <div class="seg" role="group" aria-label="分量の基準"><button aria-pressed="${mode === 'pieces'}" data-act="mode" data-v="pieces">完成個数で合わせる</button><button aria-pressed="${mode === 'flour'}" data-act="mode" data-v="flour">粉の量で合わせる</button></div>
          <div class="stepper wide"><button data-act="step" data-d="-1" aria-label="減らす">${icon('minus')}</button>
            <label><span class="sr">${mode === 'pieces' ? '完成個数' : '粉の量(g)'}</span><input inputmode="decimal" enterkeyhint="done" value="${mode === 'pieces' ? fmtPieces(pieces) : C.fmtG(flour)}" data-oninput="value"><small>${mode === 'pieces' ? '個' : 'g'}</small></label>
            <button data-act="step" data-d="1" aria-label="増やす">${icon('plus')}</button></div>
          ${factor !== 1 ? html`<p class="scaled">元の分量の <span class="n">${C.fmtPct(factor * 100)}%</span> で表示しています<button class="btn quiet" data-act="reset">元に戻す</button></p>` : ''}
        </div>
        <a class="btn wide big weigh-go" href="#/weigh/${r.id}${vid ? `?v=${vid}` : ''}">${icon('scale')}計量モードで量る</a>
        ${groups.length ? grouped() : html`${fill.length ? html`<h3 class="sub-h ing-h">生地<small>ベーカーズ%は粉の合計を 100 とした割合</small></h3>` : ''}
        <ul class="ings">${main.map(line)}</ul>
        <div class="ing-sum"><span>総生地重量</span><b class="n">${C.fmtTotal(dough)}<i>g</i></b><span>1個あたり</span><b class="n">${C.fmtG(dough / pieces)}<i>g</i></b><span>加水率</span><b class="n">${C.fmtPct(C.hydration(ings))}<i>%</i></b></div>
        ${fill.length ? html`<h3 class="sub-h ing-h">具材<small>生地の重さには含めません</small></h3><ul class="ings">${fill.map(line)}</ul>
          <div class="ing-sum"><span>具材の合計</span><b class="n">${C.fmtTotal(fillG)}<i>g</i></b><span>生地と具材の総量</span><b class="n">${C.fmtTotal(dough + fillG)}<i>g</i></b></div>` : ''}`}
        <button class="btn quiet wide" data-act="shop">${icon('cart')}足りない材料を買い物リストへ</button>`,
      proc: () => html`${legend()}
        <ol class="proc">${r.steps.map((x, i) => html`<li style="--c:${tempColor(x.temp)}"><span class="n proc-i">${i + 1}</span><div><h3>${x.name}</h3><p class="proc-m"><b>${C.fmtDuration(x.sec)}</b>${rangeText(x) ? html`<span class="proc-rg">許容 ${rangeText(x)}</span>` : ''}${x.temp != null ? html`<b class="n">${tempText(x)}</b>` : ''}</p>${x.note ? html`<p>${x.note}</p>` : ''}${stepExtras(x, ings)}${x.cue ? html`<p class="cue">${icon('check')}<span><small>完了の目安</small>${x.cue}</span></p>` : ''}</div></li>`)}</ol>`,
      lab: () => researchPane(db.get('recipes', r.id)),
      recs: () => (bakes.length ? html`<ul class="rows">${bakes.map((b) => html`<li><a class="row" href="#/record/${b.id}">${photo(coverOfBake(b.id), { cls: 'th' })}<span class="grow"><strong><span class="n">${fmtDay(b.date)}</span> ${b.rating ? pips(b.rating) : ''}</strong><small><span class="n">${R.version(R.versionIdOfBake(b))?.label ?? b.versionLabel ?? '使用バージョン不明'}</span>・${b.comment || `${b.pieces}個`}</small></span>${icon('next', 'go')}</a></li>`)}</ul>` : html`<p class="sub r-none">まだ焼いた記録がありません。焼き終えると、ここに並びます。</p>`),
    };
    return html`
      <div class="hero bleed ${cover ? '' : 'no-ph'}">${photo(cover, { v: 'full', alt: r.name, tag: true, pos: r.photoPos })}
        ${cover ? '' : html`<a class="btn hero-add" href="#/recipe-edit/${r.id}">${icon('camera')}写真を追加</a>`}
        <button class="ib on-ph l" data-act="back" data-to="recipe" aria-label="戻る">${icon('back')}</button>
        <button class="ib on-ph r" data-act="fav" aria-pressed="${!!r.favorite}" aria-label="お気に入り">${icon('heart', r.favorite ? 'fill' : '')}</button></div>
      ${verBar(r, vid)}
      <h1 class="r-name title">${r.name}</h1>
      <dl class="kpis">
        <div><dt>加水率</dt><dd class="n">${C.fmtPct(C.hydration(ings))}<i>%</i></dd></div>
        <div><dt>完成個数</dt><dd class="n">${fmtPieces(pieces)}<i>個</i></dd></div>
        <div><dt>総所要時間</dt><dd class="n dur">${durHtml(C.totalSeconds(r.steps))}</dd></div>
      </dl>
      ${factor !== 1 ? html`<p class="scaled-note">分量を変更中(元の <span class="n">${C.fmtPct(factor * 100)}%</span>)</p>` : ''}
      <span class="r-anchor"></span><div class="tabs sticky r-tabs" role="tablist" aria-label="レシピの内容" style="--i:${Math.max(0, TABS.findIndex(([k]) => k === tab))};--n:${TABS.length}">${TABS.map(([k, l]) => html`<button role="tab" aria-selected="${tab === k}" data-act="tab" data-v="${k}">${l}${k === 'recs' && bakes.length ? html`<small class="n">${bakes.length}</small>` : ''}</button>`)}</div>
      <section class="r-pane" role="tabpanel">${panes[tab]?.() ?? panes.ings()}</section>

      <div class="dock"><a class="btn sm" href="#/schedule/new?recipe=${r.id}${vid ? `&v=${vid}` : ''}">${icon('calendar')}予定</a><a class="btn sm" href="#/weigh/${r.id}${vid ? `?v=${vid}` : ''}">${icon('scale')}計量</a><button class="btn primary big" data-act="bake">${vid ? 'この版で作る' : 'このレシピで作る'}</button></div>`;
  },
  actions: {
    ...labActions,
    tab(c, el) {
      sessionStorage.setItem(tabKey(c.params.id), el.dataset.v);
      c.set({ tab: el.dataset.v });
      // 下までスクロールしてから切り替えたときは、切り替えた先の頭から見せる
      const top = c.el.querySelector('.r-anchor').offsetTop;
      if (scrollY > top) scrollTo(0, top);
    },
    fav: async (c) => { await db.patch('recipes', c.state.r.id, { favorite: !c.state.r.favorite }, { keepSample: true }); buzz(); popLater('.on-ph.r'); },
    mode: (c, el) => c.set({ mode: el.dataset.v }),
    step(c, el) {
      const { r, factor, mode } = c.state;
      const d = Number(el.dataset.d);
      let f;
      if (mode === 'pieces') { const p = r.pieces * factor; f = C.factorByPieces(r, Math.max(1, d > 0 ? Math.floor(p + 1 + 1e-9) : Math.ceil(p - 1 - 1e-9))); }
      else { const g = C.flourTotal(r.ingredients) * factor; f = C.factorByFlour(r, Math.max(10, Math.round((g + d * 10) / 10) * 10)); }
      saveFactor(r.id, f); buzz(8); c.set({ factor: f });
      const inp = c.el.querySelector('.stepper input');
      inp.value = mode === 'pieces' ? fmtPieces(r.pieces * f) : C.fmtG(C.flourTotal(r.ingredients) * f);
    },
    value(c, el) {
      const v = num(el.value);
      if (v <= 0) return;
      const { r, mode } = c.state;
      const f = mode === 'pieces' ? C.factorByPieces(r, v) : C.factorByFlour(r, v);
      saveFactor(r.id, f); c.set({ factor: f });
    },
    reset(c) { saveFactor(c.state.r.id, 1); c.set({ factor: 1 }); },
    bake: (c) => startBake(c.state.r, c.state.factor),
    async shop(c) {
      const { r, factor } = c.state;
      const stock = new Map(db.all('materials').map((m) => [m.name, m]));
      const open = new Set(db.all('shopping').filter((s) => !s.done).map((s) => s.name));
      // 前種と本生地に同じ材料があるときは合計する。前種の参照(全量)の行は材料ではないので入れない
      const need = new Map();
      for (const i of scaled(r, factor).ings) if (!C.isRef(i) && i.g > 0) need.set(i.name, (need.get(i.name) ?? 0) + i.g);
      const short = [...need].map(([name, g]) => ({ name, g })).filter((i) => i.name !== '水' && (stock.get(i.name)?.stock ?? 0) < i.g);   // 残りが未入力の材料も「足りないかもしれない」として入れる
      const add = short.filter((i) => !open.has(i.name));
      if (!short.length) return toast('材料は足りています');
      if (!add.length) return toast('足りない材料は、もう買い物リストにあります');
      const rows = await Promise.all(add.map((i, k) => db.put('shopping', { name: i.name, qty: `${C.fmtG(i.g)}g`, done: false, createdAt: Date.now() + k })));
      return toast(`${add.map((i) => i.name).join('、')}を買い物リストに入れました`, { action: '取り消す', onAction: () => rows.forEach((x) => db.del('shopping', x.id)) });
    },
    menu(c) {
      const { r } = c.state;
      openSheet({
        title: r.name,
        view: () => html`<div class="stack"><button class="btn" data-act="dup">${icon('plus')}複製して新しいレシピにする</button><button class="btn danger" data-act="del">${icon('trash')}レシピを削除</button></div>`,
        actions: {
          async dup() { const { id, sample, bestId, versionId, versionLabel, isBest, ...rest } = r; const n = await db.put('recipes', { ...rest, name: `${r.name}(コピー)`, version: 1, createdAt: Date.now() }); closeSheet(); go(`recipe-edit/${n.id}`); },
          async del() { closeSheet(); const keep = { ...r }; back('recipe'); await db.del('recipes', r.id); toast(`${r.name}を削除しました`, { action: '取り消す', onAction: () => db.put('recipes', keep, { keepSample: true }) }); },
        },
      });
    },
  },
};

/* ------------------------------------------------ 計量モード */
const weighKey = (id) => `bakelog:weigh:${id}`;
export const weigh = {
  nav: 'recipe', chrome: false, cls: 'weigh has-dock', title: '計量モード', manual: true,
  load({ params, query }) {
    // Ver.3.2 §07:製パン中の工程から開いたとき(?session=&step=)は、その工程で使う材料だけを、セッションの分量で量る
    if (query.session) {
      const s = db.get('sessions', query.session), k = Number(query.step), st = s?.steps[k];
      const key = weighKey(`${query.session}:${k}`);
      const saved = JSON.parse(localStorage.getItem(key) ?? 'null');
      return { r: st ? { id: s.recipeId, name: s.name, versionLabel: s.versionLabel, pieces: s.pieces, ingredients: C.usesOf(s.ingredients, st.uses) } : null, allIngs: s?.ingredients ?? [], sess: s, stepName: st?.name, key, factor: 1, done: saved?.done ?? [], run: false };
    }
    // ?v= の版を量る(なければ CURRENT BEST)。量り終えた印は版ごとに覚える(版で材料が違うため)
    const base = db.get('recipes', params.id);
    const vid = query.v && R.version(query.v)?.recipeId === params.id ? query.v : null;
    const key = weighKey(vid ? `${params.id}:${vid}` : params.id);
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null');
    return { r: base ? R.resolve(base, vid) : null, vid, key, factor: loadFactor(params.id), done: saved && Date.now() - saved.at < 6 * 3600000 ? saved.done : [], run: false };
  },
  enter: () => keepAwake(true),
  leave: () => keepAwake(false),
  view({ r, vid, factor, done, run, sess, allIngs, stepName }) {
    if (!r) return html`${bar('計量モード', { back: sess ? `baking/${sess.id}` : 'recipe' })}`;
    const { ings, pieces } = scaled(r, factor);
    const w = (i) => C.weightOf(sess ? allIngs : ings, i);           // 前種の参照(全量)は前種の重さ
    let acc = 0;
    const all = ings.length > 0 && done.length >= ings.length;
    const next = ings.findIndex((_, k) => !done.includes(k));      // 次に量る材料(上から順)
    const live = sess ?? activeSessions().find((s) => s.recipeId === r.id);  // このレシピで進行中の製パン(あれば戻り先にする)
    const home = sess ? `baking/${sess.id}` : `recipe/${r.id}${vid ? `?v=${vid}` : ''}`;
    return html`
      <header class="bar"><button class="ib" data-act="back" data-to="${home}" aria-label="閉じる">${icon('close')}</button><h1>計量モード</h1><span class="w-count"><span class="n">${done.length}</span> / <span class="n">${ings.length}</span></span></header>
      <p class="w-sub">${r.name}${r.versionLabel ? html` <span class="n">${r.versionLabel}</span>` : ''}・${sess ? html`<b>${stepName}</b>で使う材料` : html`<span class="n">${fmtPieces(pieces)}</span>個分`}${factor !== 1 ? html`(元の <span class="n">${C.fmtPct(factor * 100)}%</span>)` : ''}</p>
      <div class="seg" role="group" aria-label="量り方"><button aria-pressed="${!run}" data-act="run" data-v="">1つずつ量る</button><button aria-pressed="${run}" data-act="run" data-v="1">足しながら量る</button></div>
      <p class="w-hint">${run ? '同じボウルに足していきます。はかりを 0 にしてから始め、「秤の目標重量」になるまで足してください。' : '量り終えたら材料の行を押します。もう一度押すと外せます。'}</p>
      ${run ? html`<p class="w-cols" aria-hidden="true"><span>材料・追加する量</span><span>秤の目標重量</span></p>` : ''}
      <ul class="w-list ${run ? 'run' : ''}">${ings.map((i, k) => { const g = w(i); acc += g; const on = done.includes(k); return html`<li class="${k === next ? 'next' : ''}"><button aria-pressed="${on}" data-act="check" data-k="${k}" aria-label="${i.name} ${C.isRef(i) ? '全量' : ''}${C.fmtG(g)}g${on ? '(量り済み。押すと外します)' : ''}"><span class="w-mark">${icon('check')}</span><span class="w-name">${k === next ? html`<em>つぎ</em>` : on ? html`<em class="w-ok">量り済み</em>` : ''}${i.name}${C.isRef(i) ? html`<small>全量</small>` : ''}${run ? html`<small>追加する量 <span class="n">${C.fmtG(g)}</span>g</small>` : ''}</span><b class="n">${run ? html`<small>秤の目標</small>` : ''}${run ? C.fmtTotal(acc) : C.fmtG(g)}<i>g</i></b></button></li>`; })}</ul>
      ${all ? html`<div class="w-done">${icon('check')}<p><strong>すべて量りました</strong><small>${live ? 'このレシピの製パンが進行中です。BAKING MODE に戻って続けられます。' : 'このまま工程を始めると、BAKING MODE で最初の工程から進みます。'}</small></p></div>` : ''}
      ${done.length ? html`<button class="btn quiet wide" data-act="clear">チェックをすべて外す</button>` : ''}
      <div class="dock">${sess ? html`<a class="btn ${all ? 'primary' : ''} big" style="flex:1" href="#/baking/${sess.id}">BAKING MODE に戻る</a>` : all ? html`<a class="btn sm" href="#/recipe/${r.id}">${icon('recipe')}レシピ</a>${live ? html`<a class="btn primary big" href="#/baking/${live.id}">BAKING MODE に戻る</a>` : html`<button class="btn primary big" data-act="bake">工程を始める</button>`}` : html`<button class="btn big" style="flex:1" data-act="back" data-to="recipe/${r.id}">レシピに戻る</button>`}</div>`;
  },
  actions: {
    run: (c, el) => c.set({ run: !!el.dataset.v }),
    check(c, el) {
      const k = Number(el.dataset.k);
      const done = c.state.done.includes(k) ? c.state.done.filter((x) => x !== k) : [...c.state.done, k];
      localStorage.setItem(c.state.key, JSON.stringify({ at: Date.now(), done }));
      buzz(10); c.set({ done });
      // 量り終えたら、次の材料が画面の外にあれば見える位置まで送る(動きを減らす設定では一瞬で)
      if (!c.state.done.includes(k)) return;
      const nx = c.el.querySelector('.w-list li.next');
      const dock = document.querySelector('#screen .dock')?.getBoundingClientRect().top ?? innerHeight;
      if (nx) { const b = nx.getBoundingClientRect(); if (b.bottom > dock - 8 || b.top < 0) scrollBy({ top: b.top - Math.max(80, (dock - b.height) / 2), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }
    },
    clear(c) {
      const prev = c.state.done;
      localStorage.removeItem(c.state.key); c.set({ done: [] });
      toast('チェックをすべて外しました', { action: '取り消す', onAction: () => { localStorage.setItem(c.state.key, JSON.stringify({ at: Date.now(), done: prev })); c.set({ done: prev }); } });
    },
    bake(c) { localStorage.removeItem(c.state.key); return startBake(c.state.r, c.state.factor); },
  },
};

