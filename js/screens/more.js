// MORE・データ分析・設定。
import { html } from '../ui/html.js';
import { icon, pips } from '../ui/icons.js';
import { bar, empty, fmtTime, fmtShort } from '../ui/parts.js';
import { fmtPct, hydration, fmtDuration } from '../core/calc.js';
import { confirmSheet, toast, refresh } from '../ui/app.js';
import * as db from '../data/db.js';
import * as D from '../ui/device.js';
import * as sync from '../data/sync.js';
import * as ST from '../core/stats.js';
import { KINDS } from '../core/session.js';
import { stockRows } from './freezer.js';
import { isLow } from './stock.js';
import { clearSample, hasSample, seed } from '../data/seed.js';
import { exportAll, importAll } from '../data/backup.js';

export const menu = {
  nav: 'more', cls: 'more', title: 'MORE',
  load() {
    const todo = db.all('shopping').filter((s) => !s.done).length, low = db.all('materials').filter(isLow).length;
    const plans = db.all('plans').length, stock = stockRows().reduce((a, r) => a + r.qty, 0);
    // 用途ごとに 4 つにまとめ、カードではなく一覧で並べる(Ver.3.0 §15.1)
    return { groups: [
      ['PREPARATION', '焼く前の準備', [['calc', 'calc', '製パン計算機', '分量・加水率・仕込み水温・イースト'], ['schedule', 'calendar', '製パンスケジュール', plans ? `${plans}件の予定` : '焼き上がりから逆算']]],
      ['MANAGEMENT', '材料と在庫', [['materials', 'jar', '材料管理', low ? `${low}品が残りわずか` : '残りの量と値段', low], ['shopping', 'cart', '買い物リスト', todo ? `あと${todo}品` : '買うものはありません'], ['freezer', 'snow', '冷凍庫管理', `残り${stock}個`]]],
      ['ARCHIVE', '記録と振り返り', [['records', 'book', '製パン記録', `${db.all('bakes').length}回`], ['analytics', 'chart', 'データ分析', '回数・評価・時間のずれ']]],
      ['SYSTEM', 'アプリの設定', [['settings', 'settings', '設定', sync.STATUS_TEXT[sync.status.state]], ['settings?sec=backup', 'down2', 'バックアップ', '書き出し・読み込み']]],
    ] };
  },
  view: ({ groups }) => html`${bar('MORE')}${groups.map(([k, l, items]) => html`<section class="menu-g"><h2 class="menu-h"><span class="n">${k}</span><small>${l}</small></h2><ul class="menu">${items.map(([to, ic, t, sub, warn]) => html`<li><a href="#/${to}">${icon(ic)}<strong>${t}</strong><small class="${warn ? 'warn-t' : ''}">${sub}</small>${icon('next', 'go')}</a></li>`)}</ul></section>`)}`,
};

/* ------------------------------------------------ データ分析 */
const table = (head, rows) => html`<details class="tbl"><summary>数値で見る</summary><table><thead><tr>${head.map((h) => html`<th>${h}</th>`)}</tr></thead><tbody>${rows.map((r) => html`<tr>${r.map((x) => html`<td>${x}</td>`)}</tr>`)}</tbody></table></details>`;
const nice = (m) => (m <= 4 ? 4 : m <= 5 ? 5 : m <= 10 ? 10 : Math.ceil(m / 10) * 10);

export const analytics = {
  nav: 'more', cls: 'analytics', title: 'データ分析',
  load: ({ state }) => ({ bakes: db.all('bakes'), pick: state.pick ?? null, plan: state.plan ?? null, rec: state.rec ?? null }),
  view({ bakes, pick, plan, rec }) {
    if (!bakes.length) return html`${bar('データ分析', { back: 'more' })}${empty('chart', '記録が増えると、回数や評価の傾向が見えてきます。', html`<a class="btn primary" href="#/quick">記録をつける</a>`)}`;
    // 棒は押して数値を見るので、幅 48px 以上を保てる月数だけ並べる
    const now = Date.now(), m = ST.monthly(bakes, innerWidth < 350 ? 4 : innerWidth < 375 ? 5 : 6, now), top = nice(Math.max(...m.map((x) => x.count))), breads = ST.byBread(bakes), bmax = Math.max(...breads.map((b) => b.count));
    const avg = ST.avgRating(bakes), pv = ST.planVsActual(bakes, ['ferment', 'proof', 'rest', 'bake']), pmax = Math.max(1, ...pv.flatMap((p) => [p.planned, p.actual]));
    const sel = pick == null ? m.at(-1) : m[pick];
    const min = (x) => (x >= 90 ? `${(x / 60).toFixed(1)}時間` : `${Math.round(x)}分`);
    // 同じレシピで比べる:2 回以上焼いたレシピから選ぶ。回数が少ないうちは「傾向」と言わない
    const byRec = new Map();
    for (const b of bakes) if (b.recipeId) byRec.set(b.recipeId, [...(byRec.get(b.recipeId) ?? []), b]);
    const cands = [...byRec].filter(([, l]) => l.length >= 2).sort((a, z) => z[1].length - a[1].length);
    const cur = cands.find(([id]) => id === rec) ?? cands[0];
    const ferm = (b) => (b.steps ?? []).filter((s) => (s.kind === 'ferment' || s.kind === 'proof') && s.status !== 'skipped').reduce((a, s) => a + (s.actualSec ?? s.plannedSec ?? 0), 0);
    const FEW = 5;
    return html`${bar('データ分析', { back: 'more' })}
      <dl class="facts"><div><dt>これまでに焼いた回数</dt><dd class="n">${bakes.length}<i>回</i></dd></div><div><dt>焼いた個数</dt><dd class="n">${bakes.reduce((a, b) => a + (b.pieces || 0), 0)}<i>個</i></dd></div><div><dt>平均の評価</dt><dd class="n">${avg ? avg.toFixed(1) : '–'}<i>/ 5</i></dd></div><div><dt>前に焼いた日</dt><dd class="n">${ST.daysSince(Math.max(...bakes.map((b) => b.date)), now)}<i>日前</i></dd></div></dl>

      <section class="card"><h2>月ごとに焼いた回数</h2><p class="read" aria-live="polite"><b class="n">${sel.count}</b>回 <span>${sel.year}年${sel.month}月、${sel.pieces}個</span></p>
        <div class="cols" style="--n:${m.length}"><div class="grid" aria-hidden="true"><span class="n">${top}</span><span class="n">${top / 2}</span><span class="n">0</span></div>${m.map((x, i) => html`<button data-act="pick" data-i="${i}" aria-pressed="${x === sel}" aria-label="${x.month}月 ${x.count}回"><span class="col"><i style="height:${(x.count / top) * 100}%"></i></span><em class="n">${x.month}月</em></button>`)}</div>
        ${table(['月', '回数', '個数'], m.map((x) => [`${x.year}年${x.month}月`, x.count, x.pieces]))}</section>

      <section class="card"><h2>よく焼いているパン</h2>
        <ul class="hb">${breads.slice(0, 6).map((b) => html`<li><span>${b.name}</span><span class="hb-t"><i style="width:${(b.count / bmax) * 100}%"></i><b class="n">${b.count}</b></span></li>`)}</ul>
        ${table(['パン', '回数', '平均の評価'], breads.map((b) => [b.name, b.count, b.rating ? b.rating.toFixed(1) : '–']))}</section>

      ${cur ? html`<section class="card cmp"><h2>同じレシピで比べる</h2>
        <div class="chips scroll" role="group" aria-label="レシピ">${cands.map(([id, l]) => html`<button class="chip" aria-pressed="${id === cur[0]}" data-act="rec" data-id="${id}">${id === cur[0] ? icon('check') : ''}${l[0].name}<span class="n">${l.length}</span></button>`)}</div>
        <div class="cmp-scroll"><table class="cmp-t"><thead><tr><th>焼いた日</th><th>版</th><th>評価</th><th>加水率</th><th>発酵</th></tr></thead><tbody>${cur[1].sort((a, z) => z.date - a.date).map((b) => html`<tr><td class="n"><a href="#/record/${b.id}">${fmtShort(b.date)}</a></td><td class="n">${b.recipeVersion ? `Ver.${b.recipeVersion}` : '–'}</td><td>${b.rating ? pips(b.rating) : '–'}</td><td class="n">${b.ingredients?.length ? `${fmtPct(hydration(b.ingredients))}%` : '–'}</td><td>${ferm(b) ? fmtDuration(ferm(b)) : '–'}</td></tr>`)}</tbody></table></div>
        <p class="sub cmp-note">${cur[1].length < FEW ? html`記録が <span class="n">${cur[1].length}</span> 回のため、評価の違いが配合や時間によるものかは、まだ分かりません。条件と「次に変えること」を残して比べてください。` : '並べて見比べるための表です。評価の違いの原因は、室温や粉の状態など記録していない条件にもよります。'}</p></section>` : ''}

      ${pv.length ? html`<section class="card"><h2>予定と実際の時間</h2><p class="sub">BAKING MODE で記録した工程の平均です。</p>
        <p class="lg"><span><i class="c1"></i>予定</span><span><i class="c2"></i>実際</span></p>
        <ul class="hb two">${pv.map((p, i) => html`<li><button data-act="plan" data-i="${i}" aria-pressed="${plan === i}"><span>${KINDS[p.kind].label}</span><span class="hb-t"><i class="c1" style="width:${(p.planned / pmax) * 100}%"></i></span><span class="hb-t"><i class="c2" style="width:${(p.actual / pmax) * 100}%"></i></span><em>${p.actual >= p.planned ? `予定より${min(p.actual - p.planned)}長い` : `予定より${min(p.planned - p.actual)}短い`}${plan === i ? html`(予定 ${min(p.planned)}、実際 ${min(p.actual)}、${p.n}回)` : ''}</em></button></li>`)}</ul>
        ${table(['工程', '予定', '実際', '回数'], pv.map((p) => [KINDS[p.kind].label, min(p.planned), min(p.actual), p.n]))}</section>` : ''}`;
  },
  actions: { rec: (c, el) => c.set({ rec: el.dataset.id }), pick: (c, el) => c.set({ pick: Number(el.dataset.i) }), plan: (c, el) => { const i = Number(el.dataset.i); c.set({ plan: c.state.plan === i ? null : i }); } },
};

/* ------------------------------------------------ 設定 */
const NOTIFY = { granted: '許可済み', denied: '拒否されています。端末の設定から変更できます', default: '未設定', unsupported: 'この開き方では使えません' };
export const applyTheme = () => {
  const t = db.setting('theme', 'auto');
  const dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name=theme-color]').content = dark ? '#121519' : '#f7f5ef';
};

export const settings = {
  nav: 'more', cls: 'settings', title: '設定',
  load: ({ state }) => ({ theme: db.setting('theme', 'auto'), est: state.est ?? null, build: state.build ?? '' }),
  async enter(c) {
    c.off = sync.onStatus(() => c.reload());
    if (c.query?.sec) requestAnimationFrame(() => document.getElementById(`set-${c.query.sec}`)?.scrollIntoView({ block: 'start' }));
    // 端末に保存している量と、オフライン用に保存しているアプリの版(サービスワーカーのキャッシュ名)
    const est = await navigator.storage?.estimate?.().catch(() => null);
    const build = (await globalThis.caches?.keys?.().catch(() => []))?.find((k) => k.startsWith('bakelog-'))?.slice(8) ?? '';
    c.set({ est, build });
  },
  leave: (c) => c.off?.(),
  view({ theme, est, build }) {
    const mb = (b) => (b / 1048576 < 10 ? (b / 1048576).toFixed(1) : Math.round(b / 1048576));
    const sw = (k, l, s, def = true, dis = false) => html`<label class="switch"><span>${l}<small>${s}</small></span><input type="checkbox" data-onchange="sw" data-k="${k}" ${db.setting(k, def) ? 'checked' : ''} ${dis ? 'disabled' : ''}></label>`;
    const st = sync.status, secure = window.isSecureContext;
    return html`${bar('設定', { back: 'more' })}
      <dl class="set-sum">
        <div><dt>PC との同期</dt><dd class="${st.state === 'error' ? 'warn-t' : ''}">${sync.STATUS_TEXT[st.state]}${st.at ? html` <span class="n">${fmtTime(st.at)}</span>` : ''}</dd></div>
        <div><dt>この端末の保存量</dt><dd>${est?.usage != null ? html`<span class="n">${mb(est.usage)}</span> MB${est.quota ? html`<small>使える量の目安 <span class="n">${mb(est.quota) > 1024 ? `${(est.quota / 1073741824).toFixed(0)} GB` : `${mb(est.quota)} MB`}</span></small>` : ''}` : '調べられません'}</dd></div>
        <div><dt>アプリの版</dt><dd><span class="n">Ver.3.2</span>${build ? html`<small class="n">build ${build}</small>` : ''}</dd></div>
      </dl>
      ${D.standalone() ? '' : html`<section class="card inst"><h2>ホーム画面に追加する</h2>${!secure ? html`<p>いまの接続(http)では、ホーム画面への追加・オフライン・通知が使えません。README の「スマートフォンで使う」にある https での開き方を使ってください。</p>` : D.isIOS ? html`<p>Safari の共有ボタン ${icon('share')} から「ホーム画面に追加」を選びます。通知は、追加したアイコンから開いたときだけ使えます。</p>` : html`<p>ブラウザのメニューから「アプリをインストール」または「ホーム画面に追加」を選びます。</p><button class="btn" data-act="install">追加する</button>`}</section>`}

      <section class="card"><h2>タイマーと画面</h2>
        ${sw('wake', '画面を消さない', D.wakeSupported ? 'BAKING MODE と計量モードの間だけ' : 'この端末・開き方では使えません', true, !D.wakeSupported)}
        ${sw('sound', '終わったら音を鳴らす', 'アプリを表示している間')}${sw('vibrate', '振動', D.isIOS ? 'iPhone のブラウザは対応していません' : '対応している端末のみ')}
        <div class="switch"><span>通知<small>${NOTIFY[D.notifyState()]}</small></span>${D.notifyState() === 'default' ? html`<button class="btn" data-act="notify">許可する</button>` : D.notifyState() === 'granted' ? html`<input type="checkbox" data-onchange="sw" data-k="notify" aria-label="通知" ${db.setting('notify', true) ? 'checked' : ''}>` : ''}</div>
        <details class="limit"><summary>画面を閉じている間の通知について</summary><p>iPhone も Android も、閉じたアプリのタイマーを OS が止めるため、時間ちょうどに通知が届くことは保証できません。残り時間は開き直したときに正しく戻ります。確実に知らせたいときは、BAKING MODE を表示したままにするか、端末の時計アプリのタイマーも併用してください。</p></details>
      </section>

      <section class="card"><h2>表示</h2><div class="seg">${[['auto', '端末に合わせる'], ['light', '明るい'], ['dark', '暗い']].map(([v, l]) => html`<button aria-pressed="${theme === v}" data-act="theme" data-v="${v}">${l}</button>`)}</div></section>

      <section class="card"><h2>PC との同期</h2><p class="sy"><b>${sync.STATUS_TEXT[st.state]}</b>${st.at ? html`<span class="n">${fmtTime(st.at)}</span>` : ''}${st.pending ? html`<span>未送信 ${st.pending}件</span>` : ''}</p>${st.state === 'error' ? html`<p class="warn">${st.error}</p>` : ''}
        <label class="field"><span>合言葉</span><input class="in" value="${db.setting('syncKey', '')}" autocomplete="off" autocapitalize="off" spellcheck="false" data-onchange="key"><small>PC で起動したときに表示される文字です。同じ Wi-Fi にいる間だけ同期します。</small></label>
        <button class="btn wide" data-act="sync" style="margin-top:12px">${icon('sync')}いま同期する</button></section>

      <section class="card" id="set-backup"><h2>バックアップ</h2><p class="sub">レシピ・記録・写真を 1 つのファイルにまとめます。</p><div class="row-2" style="margin-top:12px"><button class="btn" data-act="exp">${icon('down2')}書き出す</button><label class="btn">${icon('up2')}読み込む<input class="sr" type="file" accept="application/json,.json" data-onchange="imp"></label></div></section>

      <section class="card"><h2>サンプルデータ</h2>${hasSample() ? html`<p class="sub">サンプルの写真・レシピ・記録が入っています。</p><button class="btn wide" style="margin-top:12px" data-act="noSample">サンプルを消す</button>` : html`<button class="btn wide" data-act="seed">サンプルを入れ直す</button>`}</section>
      <section class="card"><h2>初期化</h2><button class="btn danger wide" data-act="wipe">この端末のデータをすべて消す</button></section>`;
  },
  actions: {
    async sw(c, el) { await db.setSetting(el.dataset.k, el.checked); if (el.checked && el.dataset.k === 'sound') D.chime(); },
    async notify() { const r = await D.askNotify(); refresh(); if (r === 'granted') { await D.notify('通知を受け取れます', 'タイマーが終わるとこのように届きます', 'test'); } },
    async theme(c, el) { await db.setSetting('theme', el.dataset.v); applyTheme(); c.reload(); },
    async key(c, el) { await db.setSetting('syncKey', el.value.trim()); await sync.syncNow(); },
    sync: () => sync.syncNow(),
    async install() { if (window.bakelogInstall) { await window.bakelogInstall.prompt(); } else toast('ブラウザのメニューから追加してください'); },
    async exp() { const n = await exportAll(); toast(`${n}件を書き出しました`); },
    async imp(c, el) { const [f] = el.files; el.value = ''; if (!f) return; const n = await importAll(f); refresh(); toast(`${n}件を読み込みました`); },
    async noSample() { await clearSample(); refresh(); toast('サンプルを消しました'); },
    async seed() { await seed(); refresh(); toast('サンプルを入れました'); },
    async wipe() {
      if (!await confirmSheet({ title: 'すべて消しますか', text: 'この端末のレシピ・記録・写真をすべて消します。元に戻せません。先にバックアップの書き出しをおすすめします。PC 側に同期したデータは残ります。', yes: 'すべて消す' })) return;
      await db.wipe();
      await db.setSetting('seeded', true);
      location.hash = '/home';
      location.reload();
    },
  },
};
