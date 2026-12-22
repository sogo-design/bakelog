// レシピの研究(Ver.3.1):研究タブ・版の選択・試作の作成・2 件の比較・検証ノート・CURRENT BEST の登録。
// 方針(修正指示書 Ver.3.2 §13):版の管理・BEST・試作・変更点・2 件比較・検証ノートを、少ない操作で。
// 研究の入力はすべて任意。ふだんの製パン(このレシピで作る)は今までどおり。
import { html } from '../ui/html.js';
import { icon } from '../ui/icons.js';
import { photo, bar, secHead, empty, fmtShort, fmtDay } from '../ui/parts.js';
import { go, openSheet, closeSheet, toast } from '../ui/app.js';
import * as db from '../data/db.js';
import * as R from '../data/research.js';
import * as V from '../core/versions.js';
import * as C from '../core/calc.js';
import * as P from '../data/photos.js';
import { buzz } from '../ui/device.js';
// recipes.js はこのファイルを読み込むので、製パン開始は使うときに読み込む(循環した読み込みで初期化前の値を使わないため)
const startBake = (...a) => import('./recipes.js').then((m) => m.startBake(...a));

/* ------------------------------------------------ 小さな部品 */
/** 版の状態の札。色だけでなく英字の名前でも区別する */
export const badge = (st, key = '') => html`<span class="vb ${st}" data-key="${key || st}">${st === 'best' ? icon('star') : ''}${V.STATUS_VIEW[st].en}</span>`;

/** 「14時間30分」を短く */
export const dur = (sec) => {
  if (!sec) return '–';
  const m = Math.round(sec / 60), h = Math.floor(m / 60);
  return h ? `${h}時間${m % 60 ? `${m % 60}分` : ''}` : `${m}分`;
};
/** 評価(0.5 刻み)の表示。未評価は「未評価」と書き、0 として扱わない */
export const stars = (n) => (n > 0
  ? html`<span class="pips" role="img" aria-label="評価 ${n} / 5">${[1, 2, 3, 4, 5].map((i) => html`<i class="${n >= i ? 'on' : n >= i - 0.5 ? 'half' : ''}"></i>`)}</span>`
  : html`<span class="unrated">未評価</span>`);
const fmtAvg = (r) => (r.n ? html`<span class="n">${r.avg.toFixed(1)}</span><small>(<span class="n">${r.n}</span>回)</small>` : html`<span class="unrated">未評価</span>`);

/** 評価の入力(0.5 刻み)。同じ星を押すたびに 0.5 下がり、もう一度で未評価に戻る */
export const rateInput = (n, key, label) => html`<div class="rate half" role="group" aria-label="${label}">${[1, 2, 3, 4, 5].map((i) => html`<button type="button" class="${n >= i ? 'on' : n >= i - 0.5 ? 'half' : ''}" aria-label="${label} ${i}" aria-pressed="${n === i || n === i - 0.5}" data-act="rate" data-k="${key}" data-n="${i}"><i></i></button>`)}<b class="rate-v n">${n > 0 ? n.toFixed(1) : '未評価'}</b></div>`;

/** 基本の評価項目(Ver.3.2 §13)。細かい項目は任意 */
export const BASIC_RATINGS = [['taste', '味'], ['texture', '食感'], ['look', '見た目'], ['work', '作業性']];

/** その版で焼いた記録の写真(新しい記録から)。版の写真として使う */
function photoOfVersion(v) {
  for (const b of R.bakesOfVersion(v.id)) { const p = P.coverOfBake(b.id); if (p) return p; }
  return null;
}

/** 版の 1 行(研究タブ・版の選択) */
function versionRow(r, v, { button = false, cur = null } = {}) {
  const st = R.statusOf(v, r);
  const f = R.versionFacts(v);
  const parent = R.version(v.parentId);
  const sum = parent ? V.summarize(parent, v, 3) : [];
  const inner = html`
    <span class="vrow-h"><b class="n">${v.label}</b>${badge(st)}${cur === v.id ? html`<em class="vrow-cur">表示中</em>` : ''}</span>
    ${v.research?.title ? html`<span class="vrow-t">${v.research.title}</span>` : ''}
    ${sum.length ? html`<span class="vrow-d">${sum.map((s) => html`<span>${s}</span>`)}</span>` : ''}
    <small class="vrow-m"><span class="n">${fmtShort(v.createdAt ?? 0)}</span>・製パン <span class="n">${f.bakes.length}</span>回・評価 ${fmtAvg(f.rating)}</small>`;
  return html`<li data-key="${v.id}">${button
    ? html`<button class="vrow ${st}" data-act="pick" data-id="${v.id}" aria-current="${cur === v.id}">${inner}</button>`
    : html`<a class="vrow ${st}" href="#/recipe/${r.id}?v=${v.id}&tab=ings">${inner}</a>`}</li>`;
}

/** 検証ノートの 1 行(罫線のノート) */
const noteRow = (n) => html`<li data-key="${n.id}"><button class="nrow" data-act="note" data-id="${n.id}">
  <b class="nrow-t">${n.title || '無題のノート'}</b>
  ${n.cats?.length ? html`<span class="tags">${n.cats.map((x) => html`<i>${x}</i>`)}</span>` : ''}
  ${n.changed ? html`<span class="nrow-l"><em>変えたこと</em>${n.changed}</span>` : ''}
  ${n.result ? html`<span class="nrow-l"><em>どうなったか</em>${n.result}</span>` : ''}
  ${n.next ? html`<span class="nrow-l"><em>次回</em>${n.next}</span>` : ''}
  <small class="nrow-m"><span class="n">${fmtShort(n.updatedAt ?? n.createdAt ?? 0)}</span>${n.bakeIds?.length ? html`・根拠の記録 <span class="n">${n.bakeIds.length}</span>件` : ''}${n.versionIds?.length ? html`・${n.versionIds.map((id) => R.version(id)?.label).filter(Boolean).join('・')}` : ''}</small></button></li>`;

/* ------------------------------------------------ レシピ詳細の「研究」タブ */
export function researchPane(r) {
  const best = R.bestOf(r);
  const vs = R.versionsOf(r.id);
  const f = best ? R.versionFacts(best) : null;
  const notes = R.notesOf(r.id);
  const log = R.bestLog(r.id);
  const cover = (best && photoOfVersion(best)) || P.coverOfRecipe(r);
  const all = R.bakesOfRecipe(r.id).length;
  return html`<div class="lab">
    ${best ? html`<section class="lab-best" aria-label="CURRENT BEST">
      <p class="lab-k">${badge('best', `best-${best.id}`)}<span>いまの基本レシピ</span></p>
      <div class="lab-best-in">${photo(cover, { cls: 'lab-ph', pos: r.photoPos })}
        <div><b class="lab-ver n">${best.label}</b>${best.research?.title ? html`<span class="lab-tt">${best.research.title}</span>` : ''}
          <dl class="lab-nums">
            <div><dt>加水率</dt><dd class="n">${C.fmtPct(f.hydration)}<i>%</i></dd></div>
            ${f.cold ? html`<div><dt>冷蔵発酵</dt><dd>${dur(f.cold)}</dd></div>` : html`<div><dt>発酵</dt><dd>${dur(f.ferment)}</dd></div>`}
            ${f.bakeTemp ? html`<div><dt>焼成</dt><dd><span class="n">${f.bakeTemp}</span>℃・${dur(f.bakeSec)}</dd></div>` : ''}
            <div><dt>評価</dt><dd>${fmtAvg(f.rating)}</dd></div>
          </dl></div></div>
    </section>` : ''}
    <button class="btn primary wide big" data-act="trial">${icon('plus')}新しい試作を作る</button>

    <section class="lab-sec">${secHead('VERSION HISTORY', { small: `${vs.length}版・製パン ${all}回` })}
      <ul class="vlist">${vs.map((v) => versionRow(r, v))}</ul>
      ${vs.length > 1 ? html`<a class="btn wide" href="#/compare/${r.id}">${icon('list')}バージョンを比較する</a>` : ''}
    </section>

    <section class="lab-sec">${secHead('RESEARCH NOTES', { small: notes.length ? `${notes.length}件` : '' })}
      ${notes.length ? html`<ul class="nlist">${notes.slice(0, 3).map(noteRow)}</ul>` : html`<p class="sub lab-empty">試作で分かったこと(何を変えて、どうなり、次にどうするか)を残しておくと、次の試作の手がかりになります。</p>`}
      <div class="row-2"><button class="btn" data-act="noteNew">${icon('note')}ノートを書く</button>${notes.length ? html`<a class="btn" href="#/notes/${r.id}">すべて見る<small class="n">${notes.length}</small></a>` : html`<span></span>`}</div>
    </section>

    ${log.length ? html`<details class="lab-log"><summary>CURRENT BEST の変更履歴<small class="n">${log.length}</small>${icon('down', 'chev')}</summary>
      <ol>${log.map((x, i) => html`<li><span class="n">${fmtDay(x.at, { year: true })}</span><b>${x.fromLabel ?? '–'} → ${x.toLabel}</b>${x.reason ? html`<small>${x.reason}</small>` : ''}
        ${i === 0 && x.from && R.version(x.from) && x.to === r.bestId ? html`<button class="btn quiet sm2" data-act="bestBack" data-v="${x.from}">${icon('undo')}${x.fromLabel} に戻す</button>` : ''}</li>`)}</ol></details>` : ''}
  </div>`;
}

/** レシピ詳細に足す操作(研究タブ・版の帯) */
export const labActions = {
  trial: (c) => go(`trial/${c.state.r.id}${c.state.vid ? `?base=${c.state.vid}` : ''}`),
  noteNew: (c) => noteSheet(c.state.r.id),
  note: (c, el) => noteSheet(c.state.r.id, db.get('notes', el.dataset.id)),
  bestBack: (c, el) => bestSheet(db.get('recipes', c.state.r.id), el.dataset.v, { revert: true }),
  vpick: (c) => versionSheet(db.get('recipes', c.state.r.id), c.state.r.versionId),
  mkBest: (c) => bestSheet(db.get('recipes', c.state.r.id), c.state.r.versionId, { after: () => go(`recipe/${c.state.r.id}`, { replace: true }) }),
};

/* ------------------------------------------------ 版を選ぶ(見るだけ。BEST は変えない) */
export function versionSheet(r, curId) {
  openSheet({
    title: 'バージョンを選ぶ',
    view: () => html`<p class="sub">見る版を選びます。見るだけでは CURRENT BEST は変わりません。</p><ul class="vlist">${R.versionsOf(r.id).map((v) => versionRow(r, v, { button: true, cur: curId }))}</ul>`,
    actions: { pick: (c, el) => { closeSheet(); go(`recipe/${r.id}${el.dataset.id === r.bestId ? '' : `?v=${el.dataset.id}`}`, { replace: true }); } },
  });
}

/* ------------------------------------------------ CURRENT BEST に登録する(確認つき) */
export function bestSheet(r, vid, { revert = false, after = null } = {}) {
  const v = R.version(vid), cur = R.bestOf(r);
  if (!r || !v) return;
  let reason = '';
  openSheet({
    title: revert ? 'CURRENT BEST を元に戻す' : '新しい BEST に登録する',
    view: () => html`<div class="best-sheet">
      <p class="best-swap"><span><small>いまの BEST</small><b class="n">${cur?.label ?? '–'}</b></span>${icon('next')}<span class="to"><small>新しい BEST</small><b class="n">${v.label}</b></span></p>
      <ul class="bullets">
        <li>材料・計量・製パン開始・新しい予定・買い物リストは、${v.label} の内容になります。</li>
        <li>すでに入っている予定と、製パン中のもの、過去の記録は変わりません。</li>
        <li>変更は履歴に残り、あとから元に戻せます。</li>
      </ul>
      <label class="field"><span>変える理由<small>任意。履歴に残ります</small></span><input class="in" value="" placeholder="${revert ? '例:前の版のほうが安定していた' : '例:穂先がかりっと焼けた'}" data-oninput="reason" enterkeyhint="done"></label>
      <button class="btn primary big wide" data-act="ok">${icon('star')}${v.label} を BEST にする</button>
      <button class="btn quiet wide" data-act="close">やめる</button></div>`,
    actions: {
      reason: (c, el) => { reason = el.value; },
      async ok() {
        closeSheet();
        await R.setBest(r.id, vid, reason || (revert ? `${v.label} に戻した` : ''));
        buzz(20);
        toast(`${v.label} を CURRENT BEST にしました`, cur ? { action: '取り消す', onAction: () => R.setBest(r.id, cur.id, '登録を取り消した') } : {});
        after?.();
      },
    },
  });
}

/* ------------------------------------------------ 新しい試作 */
export const trial = {
  nav: 'recipe', chrome: false, cls: 'trial has-dock', title: '新しい試作', manual: true,
  load({ params, query }) {
    const r = db.get('recipes', params.id);
    const note = query.note ? db.get('notes', query.note) : null;
    const base = query.base && R.version(query.base)?.recipeId === params.id ? query.base : r?.bestId;
    return { r, base, more: false, f: { label: '', title: note?.next ?? '', cats: [...(note?.cats ?? [])], purpose: '', hypothesis: '', memo: '' }, note: note?.id ?? null };
  },
  view({ r, base, f, more }) {
    if (!r) return html`${bar('新しい試作', { back: 'recipe' })}${empty('recipe', 'このレシピは見つかりませんでした。')}`;
    const vs = R.versionsOf(r.id);
    const b = R.version(base);
    const suggested = V.nextLabel(vs, b);
    return html`${bar('新しい試作', { back: `recipe/${r.id}?tab=lab` })}
      <p class="lead">${r.name}</p>
      <div class="field"><span class="flabel">元にする版<small>配合と工程を写します。元の版は変わりません</small></span>
        <div class="chips scroll">${vs.filter((v) => v.status !== 'archived' || v.id === base).map((v) => html`<button class="chip" aria-pressed="${v.id === base}" data-act="base" data-id="${v.id}">${v.id === base ? icon('check') : ''}<span class="n">${v.label}</span>${v.id === r.bestId ? html`<small>BEST</small>` : ''}</button>`)}</div></div>
      ${b ? html`<p class="sub trial-base">加水率 <span class="n">${C.fmtPct(C.hydration(b.ingredients))}</span>%・工程 <span class="n">${b.steps.length}</span>・完成 <span class="n">${b.pieces}</span>個</p>` : ''}
      <label class="field"><span>試作の名前<small>空のままなら「${suggested}」</small></span><input class="in" value="${f.label}" placeholder="${suggested}" autocomplete="off" data-oninput="t" data-k="label"></label>
      <label class="field"><span>テーマ<small>任意</small></span><input class="in" value="${f.title}" placeholder="例:加水率 75% を試す" autocomplete="off" data-oninput="t" data-k="title"></label>
      <div class="field"><span class="flabel">カテゴリー<small>任意・いくつでも</small></span>
        <div class="chips wrap">${R.researchCats().map((x) => html`<button class="chip" aria-pressed="${f.cats.includes(x)}" data-act="cat" data-v="${x}">${f.cats.includes(x) ? icon('check') : ''}${x}</button>`)}</div></div>
      <button class="btn quiet wide fold" data-act="more" aria-expanded="${more}">目的・仮説・メモ<small>任意</small>${icon('down', 'chev')}</button>
      ${more ? html`<div class="fold-in">
        <label class="field"><span>目的</span><textarea class="in" placeholder="例:内側の気泡を大きくしたい" data-oninput="t" data-k="purpose">${f.purpose}</textarea></label>
        <label class="field"><span>仮説</span><textarea class="in" placeholder="例:加水率を上げると気泡が増える" data-oninput="t" data-k="hypothesis">${f.hypothesis}</textarea></label>
        <label class="field"><span>メモ</span><textarea class="in" data-oninput="t" data-k="memo">${f.memo}</textarea></label></div>` : ''}
      <p class="hint">次の画面で材料と工程を直します。保存したあとに、元の版からの変更点を確かめられます。</p>
      <div class="dock"><button class="btn primary big" data-act="make">材料と工程を直す</button></div>`;
  },
  actions: {
    base: (c, el) => c.set({ base: el.dataset.id }),
    t: (c, el) => { c.state.f[el.dataset.k] = el.value; },
    cat(c, el) { const v = el.dataset.v, cats = c.state.f.cats; c.state.f.cats = cats.includes(v) ? cats.filter((x) => x !== v) : [...cats, v]; c.render(); },
    more: (c) => c.set({ more: !c.state.more }),
    async make(c) {
      const { r, base, f, note } = c.state;
      const research = { title: f.title.trim(), cats: f.cats, purpose: f.purpose.trim(), hypothesis: f.hypothesis.trim(), memo: f.memo.trim(), ...(note ? { noteId: note } : {}) };
      const v = await R.createTrial(r.id, base, { label: f.label, research });
      buzz(12);
      go(`recipe-edit/${r.id}?ver=${v.id}&trial=1`, { replace: true });
    },
  },
};

/* ------------------------------------------------ 2 件の比較(版どうし・製パン記録どうし) */
const ENV = [['room', '室温', '℃'], ['humidity', '湿度', '%'], ['water', '水温', '℃'], ['dough', '捏ね上げ温度', '℃'], ['fridge', '冷蔵庫', '℃'], ['place', '発酵させた場所', ''], ['ovenSet', 'オーブン設定', '℃'], ['ovenReal', 'オーブン実測', '℃'], ['equipment', '使った道具', ''], ['flour', '使った粉', '']];
export const ENV_FIELDS = ENV;

/** 比較する片側。'bake:ID' は製パン記録、それ以外は版の ID */
function sideOf(tok) {
  if (!tok) return null;
  if (tok.startsWith('bake:')) {
    const b = db.get('bakes', tok.slice(5));
    if (!b) return null;
    const v = R.version(R.versionIdOfBake(b));
    const env = { ...(b.env ?? {}), ...(b.roomTemp != null ? { room: b.roomTemp } : {}), ...(b.doughTemp != null ? { dough: b.doughTemp } : {}) };
    return {
      tok, kind: 'bake', title: `${fmtShort(b.date)} の製パン`, sub: v ? v.label : '使用バージョン不明', recipeId: b.recipeId, bakeId: b.id, versionId: v?.id ?? null,
      ings: b.ingredients ?? [], pieces: b.pieces || null,
      steps: (b.steps ?? []).filter((s) => s.status !== 'skipped').map((s) => ({ name: s.name, kind: s.kind, sec: s.actualSec ?? s.plannedSec ?? 0, temp: s.actualTemp ?? s.temp ?? null, note: '' })),
      oven: b.oven || '', env, rating: b.rating || 0, ratings: b.ratings ?? {}, photos: P.photosOfBake(b.id),
      memo: [['ひとこと', b.comment], ['良かった点', b.good], ['改善したい点', b.improve], ['次に変えること', b.next]],
    };
  }
  const v = R.version(tok);
  if (!v) return null;
  const f = R.versionFacts(v);
  const lastBake = f.bakes[0];
  const avgOf = (k) => V.avgRating(f.bakes, (b) => b.ratings?.[k]).avg;
  return {
    tok, kind: 'version', title: v.label, sub: V.STATUS_VIEW[R.statusOf(v)].ja, recipeId: v.recipeId, versionId: v.id,
    ings: v.ingredients ?? [], pieces: v.pieces, steps: v.steps ?? [], oven: '', env: null,
    rating: f.rating.avg ?? 0, ratingN: f.rating.n, ratings: Object.fromEntries(BASIC_RATINGS.map(([k]) => [k, avgOf(k) ?? 0])),
    photos: lastBake ? P.photosOfBake(lastBake.id) : [], photoNote: lastBake ? `${fmtShort(lastBake.date)} の製パン` : '',
    memo: [['テーマ', v.research?.title], ['目的', v.research?.purpose], ['仮説', v.research?.hypothesis], ['メモ', v.research?.memo]],
  };
}

const MARK = { changed: ['±', '変更'], added: ['＋', '追加'], removed: ['−', 'なくした'], moved: ['↕', '順番'], diff: ['≠', '違い'] };

/** 比較の行を作る。{ k: 項目, a, b, m: 印の種類(なければ同じ) } */
function groupsOf(A, B, unit) {
  const fa = C.flourTotal(A.ings), fb = C.flourTotal(B.ings);
  const amount = (x) => (x == null ? null : unit === 'pct' ? (x.pct == null ? '–' : `${C.fmtPct(x.pct)}%`) : `${C.fmtG(x.g)}g`);
  const ing = V.diffIngredients(A.ings, B.ings).map((x) => ({ k: x.name, a: amount(x.a), b: amount(x.b), m: x.type === 'same' ? (x.scaled && unit === 'g' ? 'scaled' : null) : x.type }));
  const ha = C.hydration(A.ings), hb = C.hydration(B.ings);
  const near = (x, y, eps) => (x == null && y == null) || (x != null && y != null && Math.abs(x - y) <= eps);
  const head = [
    { k: '加水率', a: `${C.fmtPct(ha)}%`, b: `${C.fmtPct(hb)}%`, m: near(ha, hb, 0.05) ? null : 'changed' },
    { k: '粉の合計', a: `${C.fmtG(fa)}g`, b: `${C.fmtG(fb)}g`, m: near(fa, fb, 0.05) ? null : 'scaled' },
    { k: '完成個数', a: A.pieces ? `${A.pieces}個` : '–', b: B.pieces ? `${B.pieces}個` : '–', m: (A.pieces ?? null) === (B.pieces ?? null) ? null : 'scaled' },
  ];
  const stepText = (s) => (s ? `${dur(s.sec ?? s.plannedSec)}${s.temp != null ? `・${s.temp}${s.tempTo != null && s.tempTo !== s.temp ? `〜${s.tempTo}` : ''}℃` : ''}` : null);
  // 時間と温度が同じで、手順・使う材料などだけが違うときは、そう書く(± だけで文字が同じだと分からないため)
  const steps = (keep) => V.diffSteps(A.steps.filter(keep), B.steps.filter(keep)).map((x) => ({ k: x.name, a: stepText(x.a), b: x.type === 'changed' && !x.fields.some((f) => f !== 'detail' && f !== 'note') ? `${stepText(x.b)}・${x.fields.includes('note') ? '説明・' : ''}手順などを変更` : stepText(x.b), m: x.type === 'same' ? null : x.type }));
  const bake = steps((s) => s.kind === 'bake');
  if (A.oven || B.oven) bake.push({ k: 'オーブン・焼成条件', a: A.oven || '–', b: B.oven || '–', m: (A.oven || '') === (B.oven || '') ? null : 'diff' });
  const env = A.env || B.env ? ENV.map(([k, l, u]) => {
    const x = A.env?.[k], y = B.env?.[k];
    if ((x == null || x === '') && (y == null || y === '')) return null;
    const t = (v) => (v == null || v === '' ? '未入力' : `${v}${u}`);
    return { k: l, a: t(x), b: t(y), m: x != null && x !== '' && y != null && y !== '' && String(x) !== String(y) ? 'diff' : null };
  }).filter(Boolean) : [];
  const rt = (n) => (n > 0 ? (Number.isInteger(n) ? `${n}.0` : n.toFixed(1)) : '未評価');
  const items = [['総合', A.rating, B.rating], ...BASIC_RATINGS.map(([k, l]) => [l, A.ratings[k] ?? 0, B.ratings[k] ?? 0])];
  const rate = items.filter(([, x, y]) => x > 0 || y > 0).map(([l, x, y]) => ({ k: l, a: rt(x), b: rt(y), m: x > 0 && y > 0 && x !== y ? 'diff' : null }));
  const memo = A.memo.map(([l, x], i) => [l, x, B.memo[i]?.[0], B.memo[i]?.[1]]).filter(([, x, , y]) => x || y)
    .map(([l, x, l2, y]) => ({ k: l === l2 ? l : `${l} / ${l2}`, a: x || '–', b: y || '–', m: null, long: true }));
  return [
    ['ings', '配合', [...head, ...ing]],
    ['steps', '工程', steps((s) => s.kind !== 'bake')],
    ['bake', '焼成', bake],
    ['env', '環境', env],
    ['rate', '評価', rate],
    ['photo', '写真', []],
    ['memo', 'メモ', memo],
  ];
}

const FILTERS = [['all', 'すべて'], ['diff', '変更点のみ'], ['ings', '配合'], ['steps', '工程'], ['bake', '焼成'], ['rate', '評価'], ['photo', '写真']];
const isChange = (m) => m && m !== 'scaled';

/** 写真:同じ種類どうしを横に並べる */
function photoPairs(A, B) {
  const kinds = [...new Set([...A.photos, ...B.photos].map((p) => p.kind))];
  return kinds.map((k) => [k, A.photos.find((p) => p.kind === k), B.photos.find((p) => p.kind === k)]);
}

export const compare = {
  nav: 'recipe', chrome: false, cls: 'compare', title: '比較',
  load({ params, query, state }) {
    const r = db.get('recipes', params.id);
    if (!r) return { r };
    const vs = R.versionsOf(r.id);
    const a = query.a ?? r.bestId;
    const b = query.b ?? (R.latestTrial(r.id)?.id ?? vs.find((v) => v.id !== a)?.id ?? null);
    return { r, a, b, trial: !!query.trial, filter: state.filter ?? (query.trial ? 'diff' : 'all'), unit: state.unit ?? 'g' };
  },
  view({ r, a, b, trial, filter, unit }) {
    if (!r) return html`${bar('比較', { back: 'recipe' })}${empty('recipe', 'このレシピは見つかりませんでした。')}`;
    const A = sideOf(a), B = sideOf(b);
    const head = html`<div class="cmp-sides sticky">
      <button class="cmp-side a" data-act="side" data-s="a"><small>A</small><b>${A?.title ?? '選ぶ'}</b><span>${A?.sub ?? ''}</span></button>
      <button class="cmp-side b" data-act="side" data-s="b"><small>B</small><b>${B?.title ?? '選ぶ'}</b><span>${B?.sub ?? ''}</span></button></div>`;
    if (!A || !B) return html`${bar('比較', { back: `recipe/${r.id}?tab=lab` })}<p class="lead">${r.name}</p>${head}<p class="sub">比べる 2 つを選んでください。版どうし、製パン記録どうしで比べられます。</p>`;
    const groups = groupsOf(A, B, unit);
    const changes = groups.reduce((n, [, , rows]) => n + rows.filter((x) => isChange(x.m)).length, 0);
    const pairs = photoPairs(A, B);
    const show = (k) => filter === 'all' || filter === 'diff' || filter === k;
    const row = (x) => html`<li class="cr ${isChange(x.m) ? 'ch' : ''} ${x.long ? 'long' : ''}">
      <p class="cr-k">${x.k}${x.m ? html`<em class="cr-m ${x.m}">${x.m === 'scaled' ? '分量のみ' : html`<span aria-hidden="true">${MARK[x.m][0]}</span>${MARK[x.m][1]}`}</em>` : ''}</p>
      <div class="cr-v"><span class="${x.a == null ? 'none' : ''}">${x.a ?? 'なし'}</span><span class="${x.b == null ? 'none' : ''}">${x.b ?? 'なし'}</span></div></li>`;
    const section = ([k, label, rows]) => {
      if (!show(k)) return '';
      if (k === 'photo') {
        if (filter === 'diff') return '';   // 写真は「違い」ではないので、変更点のみのときは出さない
        if (!pairs.length) return filter === 'photo' ? html`<p class="sub">写真がありません。</p>` : '';
        return html`<section class="cmp-g" data-key="g-photo"><h2>写真${A.photoNote || B.photoNote ? html`<small>版はそれぞれ最近の製パンの写真</small>` : ''}</h2>
          ${pairs.map(([kind, x, y]) => html`<p class="cr-k">${P.PHOTO_KINDS[kind] ?? kind}</p><div class="cmp-ph">${x ? html`<button data-act="ph" data-s="a" data-id="${x.id}">${photo(x, { cls: 'r45' })}</button>` : html`<span class="none">なし</span>`}${y ? html`<button data-act="ph" data-s="b" data-id="${y.id}">${photo(y, { cls: 'r45' })}</button>` : html`<span class="none">なし</span>`}</div>`)}</section>`;
      }
      const ch = rows.filter((x) => isChange(x.m)), same = rows.filter((x) => !isChange(x.m));
      if (!rows.length || (filter === 'diff' && !ch.length)) return '';
      return html`<section class="cmp-g" data-key="g-${k}"><h2>${label}${ch.length ? html`<small><span class="n">${ch.length}</span>件の違い</small>` : html`<small>違いなし</small>`}</h2>
        ${ch.length ? html`<ul class="crs">${ch.map(row)}</ul>` : ''}
        ${same.length && filter !== 'diff' ? html`<details class="cmp-same"><summary><span>変わらない項目 <span class="n">${same.length}</span>件</span>${icon('down', 'chev')}</summary><ul class="crs">${same.map(row)}</ul></details>` : ''}</section>`;
    };
    const vB = B.kind === 'version' ? R.version(B.versionId) : null;
    return html`${bar(trial ? '試作の変更点' : '比較', { back: trial ? `recipe/${r.id}?tab=lab` : `recipe/${r.id}?tab=lab` })}
      <p class="lead">${r.name}</p>
      ${trial && vB ? html`<p class="cmp-banner" role="status">${icon('check')}<span><b>${vB.label} を下書きとして保存しました</b><small>${A.title} からの変更点です。このまま作るか、あとで作れます。</small></span></p>` : ''}
      ${head}
      <div class="chips scroll cmp-f" role="group" aria-label="表示する項目">${FILTERS.map(([k, l]) => html`<button class="chip" aria-pressed="${filter === k}" data-act="filter" data-v="${k}">${filter === k ? icon('check') : ''}${l}</button>`)}</div>
      <div class="cmp-tools"><p class="cmp-count">${changes ? html`違い <b class="n">${changes}</b>件` : '配合と工程の違いはありません'}${V.scaleOnly(A.ings, B.ings) ? html`<small>(分量だけが違い、配合は同じ)</small>` : ''}</p>
        <div class="seg sm" role="group" aria-label="材料の単位"><button aria-pressed="${unit === 'g'}" data-act="unit" data-v="g">g</button><button aria-pressed="${unit === 'pct'}" data-act="unit" data-v="pct">ベーカーズ%</button></div></div>
      <div class="cmp-body" data-key="${a}|${b}|${filter}">${groups.map(section)}</div>
      <button class="btn wide" data-act="toNote">${icon('note')}この比較をノートに残す</button>
      ${trial && vB ? html`<div class="dock"><a class="btn sm" href="#/schedule/new?recipe=${r.id}&v=${vB.id}">${icon('calendar')}予定</a><a class="btn sm" href="#/recipe-edit/${r.id}?ver=${vB.id}&trial=1">${icon('note')}直す</a><button class="btn primary big" data-act="bake">この試作で作る</button></div>` : ''}`;
  },
  actions: {
    filter: (c, el) => c.set({ filter: el.dataset.v }),
    unit: (c, el) => c.set({ unit: el.dataset.v }),
    side: (c, el) => pickSheet(c, el.dataset.s),
    ph(c, el) {
      const s = sideOf(el.dataset.s === 'a' ? c.state.a : c.state.b);
      import('./gallery.js').then((g) => g.openViewer(s.photos, el.dataset.id, el));
    },
    toNote(c) {
      const A = sideOf(c.state.a), B = sideOf(c.state.b);
      const lines = A.kind === 'version' && B.kind === 'version' ? V.summarize(R.version(A.versionId), R.version(B.versionId), 8) : [];
      noteSheet(c.state.r.id, null, {
        title: `${A.title} と ${B.title} の比較`, changed: lines.join('\n'),
        versionIds: [...new Set([A.versionId, B.versionId].filter(Boolean))], bakeIds: [A.bakeId, B.bakeId].filter(Boolean),
      });
    },
    bake: (c) => startBake(R.resolve(db.get('recipes', c.state.r.id), c.state.b), 1),
  },
};

/** 比べる片側を選ぶ(版・製パン記録) */
function pickSheet(c, side) {
  const r = c.state.r;
  const other = side === 'a' ? c.state.b : c.state.a;
  const choose = (tok) => { closeSheet(); const q = { a: c.state.a, b: c.state.b, [side]: tok }; go(`compare/${r.id}?a=${q.a}&b=${q.b}`, { replace: true }); };
  openSheet({
    title: `${side.toUpperCase()} に比べるもの`,
    view: () => html`<h3 class="sub-h">バージョン</h3><ul class="vlist">${R.versionsOf(r.id).filter((v) => v.id !== other).map((v) => versionRow(r, v, { button: true, cur: c.state[side] }))}</ul>
      <h3 class="sub-h">製パン記録</h3><ul class="rows">${R.bakesOfRecipe(r.id).filter((b) => `bake:${b.id}` !== other).slice(0, 30).map((b) => html`<li><button class="row" data-act="bk" data-id="${b.id}">${photo(P.coverOfBake(b.id), { cls: 'th' })}<span class="grow"><strong><span class="n">${fmtShort(b.date)}</span> ${stars(b.rating)}</strong><small>${R.version(R.versionIdOfBake(b))?.label ?? '使用バージョン不明'}${b.comment ? `・${b.comment}` : ''}</small></span></button></li>`)}</ul>`,
    actions: { pick: (x, el) => choose(el.dataset.id), bk: (x, el) => choose(`bake:${el.dataset.id}`) },
  });
}

/* ------------------------------------------------ 検証ノート */
export function noteSheet(rid, n = null, pre = {}) {
  const f = { title: '', cats: [], changed: '', result: '', next: '', versionIds: [], bakeIds: [], ...(n ?? {}), ...pre };
  const bakes = R.bakesOfRecipe(rid).slice(0, 12);
  for (const id of f.bakeIds) if (!bakes.some((b) => b.id === id)) { const b = db.get('bakes', id); if (b) bakes.push(b); }
  openSheet({
    title: n ? 'ノートを直す' : '検証ノート', cls: 'note-sheet',
    view: () => html`<label class="field"><span>タイトル</span><input class="in" value="${f.title}" placeholder="例:加水率 74% は扱いにくい" autocomplete="off" data-oninput="t" data-k="title"></label>
      <label class="field ruled"><span>何を変えたか</span><textarea class="in" placeholder="例:水を 216g から 222g に(加水率 72% → 74%)" data-oninput="t" data-k="changed">${f.changed}</textarea></label>
      <label class="field ruled"><span>どうなったか</span><textarea class="in" placeholder="例:気泡は増えたが、成形で生地がだれた" data-oninput="t" data-k="result">${f.result}</textarea></label>
      <label class="field ruled"><span>次回どうするか</span><textarea class="in" placeholder="例:強力粉を増やして 75% を試す" data-oninput="t" data-k="next">${f.next}</textarea></label>
      <div class="field"><span class="flabel">カテゴリー<small>任意</small></span><div class="chips wrap">${R.researchCats().map((x) => html`<button class="chip" aria-pressed="${f.cats.includes(x)}" data-act="cat" data-v="${x}">${f.cats.includes(x) ? icon('check') : ''}${x}</button>`)}</div></div>
      ${bakes.length ? html`<div class="field"><span class="flabel">根拠にした製パン記録<small>任意</small></span><div class="chips wrap">${bakes.map((b) => html`<button class="chip" aria-pressed="${f.bakeIds.includes(b.id)}" data-act="bk" data-id="${b.id}">${f.bakeIds.includes(b.id) ? icon('check') : ''}<span class="n">${fmtShort(b.date)}</span>${R.version(R.versionIdOfBake(b))?.label ?? ''}</button>`)}</div></div>` : ''}
      <button class="btn primary big wide" data-act="save">保存する</button>
      ${n && f.next ? html`<button class="btn wide" data-act="try">${icon('plus')}「次回」の内容で試作を作る</button>` : ''}
      ${n ? html`<button class="btn danger wide" data-act="del">${icon('trash')}ノートを削除</button>` : ''}`,
    actions: {
      t: (c, el) => { f[el.dataset.k] = el.value; },
      cat(c, el) { const v = el.dataset.v; f.cats = f.cats.includes(v) ? f.cats.filter((x) => x !== v) : [...f.cats, v]; c.render(); },
      bk(c, el) { const v = el.dataset.id; f.bakeIds = f.bakeIds.includes(v) ? f.bakeIds.filter((x) => x !== v) : [...f.bakeIds, v]; c.render(); },
      async save() {
        if (![f.title, f.changed, f.result, f.next].some((x) => x?.trim())) return toast('タイトルか本文を入れてください');
        closeSheet();
        await R.saveNote({ ...f, recipeId: rid, title: f.title.trim(), changed: f.changed.trim(), result: f.result.trim(), next: f.next.trim() });
        buzz(12);
        return toast('ノートを保存しました');
      },
      try: () => { closeSheet(); go(`trial/${rid}?note=${n.id}`); },
      async del() {
        closeSheet();
        const keep = db.get('notes', n.id);
        await db.del('notes', n.id);
        toast('ノートを削除しました', { action: '取り消す', onAction: () => db.put('notes', keep, { keepSample: !!keep.sample }) });
      },
    },
  });
}

/** 検証ノートの一覧(レシピごと。カテゴリーで絞る) */
export const notes = {
  nav: 'recipe', cls: 'notes', title: '検証ノート',
  load: ({ params, state }) => ({ r: db.get('recipes', params.id), cat: state.cat ?? '' }),
  view({ r, cat }) {
    if (!r) return html`${bar('検証ノート', { back: 'recipe' })}${empty('note', 'このレシピは見つかりませんでした。')}`;
    const all = R.notesOf(r.id);
    const cats = [...new Set(all.flatMap((n) => n.cats ?? []))];
    const list = cat ? all.filter((n) => n.cats?.includes(cat)) : all;
    return html`${bar('検証ノート', { back: `recipe/${r.id}?tab=lab`, right: html`<button class="ib" data-act="add" aria-label="ノートを書く">${icon('plus')}</button>` })}
      <p class="lead">${r.name}</p>
      ${cats.length ? html`<div class="chips scroll" role="group" aria-label="カテゴリー">${[['', 'すべて'], ...cats.map((x) => [x, x])].map(([v, l]) => html`<button class="chip" aria-pressed="${cat === v}" data-act="cat" data-v="${v}">${cat === v ? icon('check') : ''}${l}</button>`)}</div>` : ''}
      ${list.length ? html`<ul class="nlist">${list.map(noteRow)}</ul>` : empty('note', '試作で分かったことを残しておくと、次の試作の手がかりになります。', html`<button class="btn primary" data-act="add">ノートを書く</button>`)}`;
  },
  actions: {
    cat: (c, el) => c.set({ cat: el.dataset.v }),
    add: (c) => noteSheet(c.state.r.id),
    note: (c, el) => noteSheet(c.state.r.id, db.get('notes', el.dataset.id)),
  },
};

/* ------------------------------------------------ レシピ一覧に出す研究の要約 */
const DAY = 86400000;
/** 一覧の 1 行ぶん:BEST の版・版の数・焼いた回数・最後に焼いた日・試作中か */
export function labSummary(r) {
  const vs = R.versionsOf(r.id);
  const sts = vs.map((v) => R.statusOf(v, r));
  const bakes = R.bakesOfRecipe(r.id);
  return {
    best: R.bestOf(r), n: vs.length, bakes: bakes.length, last: bakes[0]?.date ?? null,
    trial: sts.includes('draft'), untested: sts.includes('untested'), bestSet: R.bestLog(r.id).length > 0,
    recent: !!bakes[0] && Date.now() - bakes[0].date < 30 * DAY,
  };
}
/** 研究の絞り込み(一覧の札) */
export const LAB_FILTERS = [['*best', 'ベスト登録済み', (s) => s.bestSet], ['*trial', '試作中', (s) => s.trial], ['*untested', '未検証', (s) => s.untested], ['*recent', '最近作った', (s) => s.recent]];
/** 一覧の行の 1 行(BEST の版・版の数・回数・最後) */
export const labLine = (s) => html`<span class="rl-v">${s.best ? html`<b class="n">${s.best.label}</b>` : ''}${s.n > 1 ? html`<span><span class="n">${s.n}</span>版</span>` : ''}<span>製パン <span class="n">${s.bakes}</span>回</span>${s.last ? html`<span>最終 <span class="n">${fmtShort(s.last)}</span></span>` : ''}${s.trial ? html`<em class="vb draft">試作あり</em>` : ''}</span>`;

/* ------------------------------------------------ 製パン記録と研究(焼き上がりの画面・記録の詳細) */
/** 0.5 刻みの評価:同じ星をもう一度押すと 0.5 下がり、もう一度で未評価 */
export const nextRate = (cur, i) => (cur === i ? i - 0.5 : cur === i - 0.5 ? 0 : i);

/**
 * 記録と比べる相手:BEST 以外の版で焼いたら CURRENT BEST(その最新の記録、なければ版)、
 * BEST で焼いたら同じレシピの前回の記録
 */
export function compareTarget(b) {
  const r = b.recipeId && db.get('recipes', b.recipeId);
  if (!r) return null;
  const v = R.version(R.versionIdOfBake(b)), best = R.bestOf(r);
  if (best && v?.id !== best.id) {
    const last = R.bakesOfVersion(best.id).find((x) => x.id !== b.id);
    return { tok: last ? `bake:${last.id}` : best.id, label: `CURRENT BEST(${best.label})と比べる` };
  }
  const prev = R.bakesOfRecipe(r.id).find((x) => x.id !== b.id && (x.date ?? 0) <= (b.date ?? 0));
  return prev ? { tok: `bake:${prev.id}`, label: `前回(${fmtShort(prev.date)})の記録と比べる` } : null;
}

/** 記録の「研究」の欄:焼いた版・比べる・BEST にする・この記録から試作 */
export function bakeLab(b, { trial = true, viaSave = false } = {}) {
  // viaSave:焼き上がりの画面では、入れた評価を保存してから移る(移った先から戻っても、入れた内容が残るように)
  const link = (to, body, cls = 'btn wide') => (viaSave ? html`<button class="${cls}" data-act="saveGo" data-to="${to}">${body}</button>` : html`<a class="${cls}" href="#/${to}">${body}</a>`);
  const r = b.recipeId && db.get('recipes', b.recipeId);
  if (!r) return '';
  const v = R.version(R.versionIdOfBake(b));
  const st = v ? R.statusOf(v, r) : null;
  const to = compareTarget(b);
  return html`<section class="bk-lab" aria-label="研究">
    <p class="bk-lab-h"><span>${v ? html`<b class="n">${v.label}</b> で焼きました` : '使用バージョン不明の記録です'}</span>${st ? badge(st, `${st}-${v.id}`) : ''}</p>
    ${to ? link(`compare/${r.id}?a=${to.tok}&b=bake:${b.id}`, html`${icon('list')}${to.label}`) : ''}
    ${v && st !== 'best' ? html`<button class="btn wide" data-act="mkBestOf" data-v="${v.id}">${icon('star')}${v.label} を CURRENT BEST にする</button>` : ''}
    ${trial && v ? link(`trial/${r.id}?base=${v.id}`, html`${icon('plus')}この版をもとに試作を作る`, 'btn quiet wide') : ''}
  </section>`;
}

/** くわしい記録(任意):基本の 4 項目の評価・良かった点・改善したい点・次に変えること */
export const detailFields = (f) => html`<div class="rate-rows">${BASIC_RATINGS.map(([k, l]) => html`<div class="rate-row" data-key="rr-${k}"><span class="flabel">${l}</span>${rateInput(f.ratings?.[k] ?? 0, k, l)}</div>`)}</div>
  <label class="field"><span>良かった点</span><textarea class="in" data-oninput="t" data-k="good" placeholder="例:穂先がかりっと焼けた">${f.good ?? ''}</textarea></label>
  <label class="field"><span>改善したい点</span><textarea class="in" data-oninput="t" data-k="improve" placeholder="例:底の色が薄い">${f.improve ?? ''}</textarea></label>
  <label class="field"><span>次に変えること</span><textarea class="in" data-oninput="t" data-k="next" placeholder="例:天板も一緒に予熱する">${f.next ?? ''}</textarea></label>`;
export const hasDetail = (f) => !!(f.good || f.improve || f.next || BASIC_RATINGS.some(([k]) => f.ratings?.[k] > 0));

/** 記録の詳細に出す評価(入っているものだけ) */
export function bakeRatings(b) {
  const items = BASIC_RATINGS.filter(([k]) => b.ratings?.[k] > 0);
  const text = [['良かった点', b.good], ['改善したい点', b.improve]].filter(([, x]) => x);
  if (!items.length && !text.length) return '';
  return html`<section class="sec rec-eval">${secHead('EVALUATION')}
    ${items.length ? html`<dl class="rec-rates">${items.map(([k, l]) => html`<div><dt>${l}</dt><dd>${stars(b.ratings[k])}<span class="n">${b.ratings[k].toFixed(1)}</span></dd></div>`)}</dl>` : ''}
    ${text.map(([l, x]) => html`<div class="rec-txt"><b>${l}</b><p>${x}</p></div>`)}</section>`;
}
