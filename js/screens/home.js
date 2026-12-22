import { html } from '../ui/html.js';
import { icon, pips } from '../ui/icons.js';
import { photo, strip, clock, secHead, fmtDay, fmtTime, relDay, fmtShort, fmtWhen, sameDay } from '../ui/parts.js';
import { confirmSheet, refresh, toast } from '../ui/app.js';
import * as db from '../data/db.js';
import { coverOfBake, coverOfRecipe } from '../data/photos.js';
import { activeSessions, running, sessionsByAttention } from '../data/alarms.js';
import * as S from '../core/session.js';
import { bakedAt, tempColor, layoutPlan, projectSession } from '../core/plan.js';
import { fmtPct, hydration, fmtDuration } from '../core/calc.js';
import { fmtSpan } from '../core/timer.js';
import { clearSample, hasSample } from '../data/seed.js';
import { eat, stockRows, justChanged } from './freezer.js';
import { planOf } from './schedule.js';

/**
 * 進行中の製パン。HOME と BAKE ではいちばん上に、残り時間を主役にして出す(押すと BAKING MODE)。
 * 状態は色だけでなく文字でも示す:「まもなく」「予定より超過」は毎秒の時計の更新で切り替わる(CSS の :has)
 */
export const liveCard = (s) => {
  const st = S.current(s);
  const next = S.nextStep(s);
  const t = st.timer;
  const paused = t && t.pausedAt != null;
  const armed = !t && st.sec > 0;            // 焼成など、始める操作を待っている工程
  // 同じレシピを並行して焼いているときは、番号と開始時刻で見分ける
  const same = activeSessions().filter((x) => x.recipeId === s.recipeId);
  const no = same.length > 1 ? same.indexOf(s) + 1 : 0;
  // 次の作業の予定時刻(Ver.3.2 §09)。日付をまたぐときは「明日 09:00」
  const nextAt = next && projectSession(s, Date.now())[0]?.from;
  return html`<a class="live ${paused ? 'is-paused' : ''} ${t ? '' : armed ? 'is-armed' : 'is-work'}" href="#/baking/${s.id}" style="--field:${tempColor(st.temp)}" data-key="live-${s.id}">
    <span class="live-top"><b>${s.name}${no ? html`<span class="live-no"><span class="n">#${no}</span> <span class="n">${fmtTime(s.startedAt)}</span> 開始</span>` : ''}</b><span class="n">STEP ${s.index + 1} / ${s.steps.length}</span></span>
    <span class="live-main"><span class="live-name">${st.name}</span>${t ? clock(t, 'live-clock') : armed ? html`<span class="n live-clock">${fmtSpan(st.sec * 1000)}</span>` : html`<span class="n live-clock" data-since="${st.startedAt}"></span>`}</span>
    <span class="live-foot">${t ? (paused ? html`<span class="live-st">${icon('pause')}一時停止中</span>` : html`<span class="live-run">${S.isLongWait(st) && st.startedAt ? html`経過 <span class="n" data-since="${st.startedAt}"></span>・` : ''}<span class="n">${fmtWhen(t.startedAt + t.pausedMs + t.ms)}</span> まで<em class="live-st soon">まもなく終了</em></span><span class="live-st over">${icon('bell')}予定より超過</span>`) : armed ? html`<span class="live-st">${icon('play')}開始前・目安 ${fmtDuration(st.sec)}</span>` : html`<span>作業中・経過時間</span>`}</span>
    ${next ? html`<span class="live-next"><span class="live-k">次の作業</span>${nextAt ? html`<b class="n">${fmtWhen(nextAt)}</b>` : ''}<span>${next.name}</span></span>` : ''}
    ${strip(s.steps, { index: s.index })}
  </a>`;
};

/**
 * 今日の作業(Ver.3.2 §09)。進行中の製パンのこれからの工程と、今日の予定の工程のうち、今日のもの。
 * 製パンも予定もなければ出さない。製パン中で今日の作業がなければ「本日の作業はありません」と次の作業
 */
function todayRows(now, live, plans) {
  const rows = [];
  for (const s of live) for (const r of projectSession(s, now)) rows.push({ at: r.from, name: r.name, who: s.name, href: `#/baking/${s.id}` });
  for (const p of plans) if (p.recipe) for (const r of layoutPlan(p.recipe.steps, p.startAt, p.times)) rows.push({ at: r.from, name: r.name, who: p.name, href: `#/plan/${p.id}` });
  rows.sort((a, b) => a.at - b.at);
  return { today: rows.filter((r) => sameDay(r.at, now) && r.at >= now - 30 * 60000), after: rows.find((r) => r.at > now && !sameDay(r.at, now)) };
}
function today(now, live, plans) {
  if (!live.length && !plans.some((p) => p.recipe && sameDay(p.startAt, now))) return '';
  const { today: rows, after } = todayRows(now, live, plans);
  const many = new Set(rows.map((r) => r.who)).size > 1;
  return html`<section class="sec today" aria-label="今日の作業">${secHead('TODAY', { small: '今日の作業' })}
    ${rows.length ? html`<ol class="today-l">${rows.slice(0, 5).map((r) => html`<li><a href="${r.href}"><b class="n">${fmtTime(r.at)}</b><span>${r.name}${many ? html`<small>${r.who}</small>` : ''}</span></a></li>`)}</ol>${rows.length > 5 ? html`<p class="sub today-more">ほか ${rows.length - 5} 件</p>` : ''}`
    : html`<p class="today-none">本日の作業はありません。${after ? html`<span>次の作業 <b class="n">${fmtWhen(after.at, now)}</b> ${after.name}</span>` : ''}</p>`}</section>`;
}

/** 次回の予定。進行中の製パンがあるときは 1 行にたたむ */
function nextPlan(next, morePlans, compact) {
  // 初めて使うとき(レシピが 1 つもない)は、予定より先にレシピの登録へ案内する
  if (!next && !compact && !db.all('recipes').length) return html`<a class="next-none" href="#/recipe-edit/new">${icon('recipe')}<span><strong>最初のレシピを登録する</strong><small>材料と工程を入れると、計量・タイマー・記録に使えます</small></span>${icon('next', 'go')}</a>`;
  if (!next) return compact ? '' : html`<a class="next-none" href="#/schedule/new">${icon('calendar')}<span><strong>次に焼くパンを決める</strong><small>開始か焼き上がりの時刻から予定を作れます</small></span>${icon('next', 'go')}</a>`;
  const done = next.recipe ? bakedAt(next.recipe.steps, next.startAt) : null;
  if (compact) {
    return html`<a class="next-row" href="#/plan/${next.id}"><span class="n next-k">NEXT</span><span class="grow"><strong>${next.name}</strong><small>${fmtDay(next.startAt)} <span class="n">${fmtTime(next.startAt)}</span> 開始</small></span>${icon('next', 'go')}</a>`;
  }
  return html`<a class="next-card" href="#/plan/${next.id}">
      ${photo(coverOfRecipe(next.recipe), { alt: next.name, cls: 'next-ph', pos: next.recipe?.photoPos })}
      <span class="next-tx">
        <span class="next-k"><span class="n">NEXT BAKE</span><em>${relDay(next.startAt)}</em></span>
        <strong class="title">${next.name}</strong>
        <span class="next-when">${fmtDay(next.startAt)}<b class="n">${fmtTime(next.startAt)}</b>開始</span>
        ${done ? html`<span class="next-end">焼き上がり ${relDay(done, next.startAt) === '今日' ? '' : fmtShort(done)} <span class="n">${fmtTime(done)}</span>・${next.pieces}個</span>` : ''}
      </span>
    </a>
    <a class="btn quiet next-more" href="#/schedule">スケジュール${morePlans > 0 ? `(ほか${morePlans}件)` : ''}${icon('next')}</a>`;
}

export default {
  nav: 'home', cls: 'home', title: 'HOME',
  load() {
    const now = Date.now();
    const plans = db.all('plans').filter((p) => p.startAt > now - 6 * 3600000).sort((a, b) => a.startAt - b.startAt);
    return {
      now, live: sessionsByAttention(), solo: running().filter((r) => r.kind !== 'step'),
      next: plans[0] && planOf(plans[0]), morePlans: plans.length - 1, plans: plans.slice(0, 4).map(planOf),
      bakes: db.all('bakes').sort((a, b) => b.date - a.date).slice(0, 6),
      stock: stockRows(), favs: db.all('recipes').filter((r) => r.favorite).slice(0, 4), sample: hasSample(),
    };
  },
  view({ now, live, solo, next, morePlans, plans, bakes, stock, favs, sample }) {
    const total = stock.reduce((a, r) => a + r.qty, 0);
    const busy = live.length > 0 || solo.length > 0;
    return html`
    <header class="home-head">
      <h1 class="logo">BAKE LOG</h1><p class="home-date">${fmtDay(now)}</p>
      <a class="ib" href="#/settings" aria-label="設定">${icon('settings')}</a>
    </header>

    ${busy ? html`<section class="lives bleed" aria-label="進行中の製パン">${live.map(liveCard)}
      ${solo.map(({ t, title, sub, session }) => html`<a class="side-row" href="${session ? `#/baking/${session.id}` : '#/bake'}" data-key="solo-${t.id}">${icon('timer')}<span class="grow">${title}${sub ? html`<small>${sub}</small>` : ''}</span>${clock(t)}</a>`)}</section>` : ''}

    ${today(now, live, plans)}

    <section class="home-next ${busy ? 'compact' : ''}" aria-label="次回の製パン予定">${nextPlan(next, morePlans, busy)}</section>

    <nav class="quick" aria-label="よく使う道具">
      <a href="#/calc?tab=dough">${icon('scale')}分量計算</a><a href="#/calc?tab=hydration">${icon('drop')}加水率</a><a href="#/quick">${icon('note')}新規記録</a>
    </nav>

    <section class="sec">${secHead('RECENT BAKES', { small: '最近焼いたパン', link: 'records', label: '記録' })}
      ${bakes.length ? html`<div class="recent">${bakes.map((b) => html`<a href="#/record/${b.id}" data-key="${b.id}">${photo(coverOfBake(b.id), { alt: b.name, cls: 'r45' })}<strong>${b.name}</strong><span class="sub"><span class="n">${fmtShort(b.date)}</span> ${b.rating ? pips(b.rating) : ''}</span></a>`)}</div>`
      : html`<p class="sub">焼いたパンを記録すると、ここに並びます。</p>`}
    </section>

    <section class="sec">${secHead('FREEZER', { small: total ? `冷凍パン 残り ${total}個` : '', link: 'freezer', label: '冷凍庫' })}
      ${stock.length ? html`<ul class="rows">${stock.slice(0, 3).map((f) => html`<li class="row" data-key="${f.id}"><span class="grow"><strong>${f.name}</strong></span><span class="n stock-n"><span class="${justChanged(f.id) ? 'roll' : ''}" data-key="q-${f.id}-${f.qty}">${f.qty}</span><small>個</small></span><button class="btn eat" data-act="eat" data-id="${f.id}">1個食べた</button></li>`)}</ul>` : html`<p class="sub">冷凍しているパンはありません。</p>`}
    </section>

    ${favs.length ? html`<section class="sec">${secHead('FAVORITES', { small: 'お気に入り', link: 'recipe?fav=1', label: 'すべて' })}
      <ul class="rows">${favs.map((r) => html`<li data-key="${r.id}"><a class="row" href="#/recipe/${r.id}">${photo(coverOfRecipe(r), { alt: '', cls: 'th', pos: r.photoPos })}<span class="grow"><strong>${r.name}</strong><small>加水率 <span class="n">${fmtPct(hydration(r.ingredients))}%</span>・${r.method}</small></span>${icon('next', 'go')}</a></li>`)}</ul></section>` : ''}

    ${sample ? html`<aside class="sample-note"><p><strong>サンプルデータを表示しています</strong><br>写真とレシピ、記録はデザイン確認用の仮のものです。自分の記録を始めるときに消してください。</p><button class="btn" data-act="clearSample">サンプルを消す</button></aside>` : ''}`;
  },
  actions: {
    eat: (c, el) => eat(el.dataset.id),
    async clearSample() {
      if (!await confirmSheet({ title: 'サンプルを消しますか', text: '「サンプル」の写真・レシピ・記録・在庫をまとめて消します。自分で追加・編集したものは残ります。設定からいつでも入れ直せます。', yes: 'サンプルを消す' })) return;
      await clearSample();
      refresh();
      toast('サンプルを消しました');
    },
  },
};
