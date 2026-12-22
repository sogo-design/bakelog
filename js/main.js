import { html } from './ui/html.js';
import { icon } from './ui/icons.js';
import { clock } from './ui/parts.js';
import { route, start, setNav, setMini, refresh, toast, go, currentPath } from './ui/app.js';
import { isPaused } from './core/timer.js';
import * as db from './data/db.js';
import * as alarms from './data/alarms.js';
import * as sync from './data/sync.js';
import { seed, seedResearch, seedV32 } from './data/seed.js';
import * as research from './data/research.js';
import * as lab from './screens/lab.js';
import home from './screens/home.js';
import * as recipes from './screens/recipes.js';
import recipeEdit from './screens/recipe-edit.js';
import * as baking from './screens/baking.js';
import * as records from './screens/records.js';
import gallery from './screens/gallery.js';
import calc from './screens/calc.js';
import * as schedule from './screens/schedule.js';
import freezer from './screens/freezer.js';
import * as stock from './screens/stock.js';
import * as more from './screens/more.js';

route('home', home);
route('recipe', recipes.list);
route('recipe/:id', recipes.detail);
route('recipe-edit/:id', recipeEdit);
route('weigh/:id', recipes.weigh);
route('trial/:id', lab.trial);
route('compare/:id', lab.compare);
route('notes/:id', lab.notes);
route('bake', baking.hub);
route('baking/:id', baking.baking);
route('quick', records.quick);
route('quick/:id', records.quick);
route('records', records.list);
route('record/:id', records.detail);
route('gallery', gallery);
route('more', more.menu);
route('calc', calc);
route('schedule', schedule.list);
route('schedule/new', schedule.edit);
route('schedule/edit/:id', schedule.edit);
route('plan/:id', schedule.detail);
route('freezer', freezer);
route('materials', stock.materials);
route('shopping', stock.shopping);
route('analytics', more.analytics);
route('settings', more.settings);

// 中央の BAKE ボタン:進行中が 1 つなら BAKING MODE へ、2 つ以上なら BAKE の一覧へ。
// 時計は、いちばん早く終わる(または超過している)タイマーを出す
setNav((cur) => {
  const lives = alarms.activeSessions();
  const live = lives.length === 1 && !db.all('timers').length ? lives[0] : null;
  const first = alarms.running()[0];
  const item = (k, ic, l) => html`<a href="#/${k}" ${cur === k ? 'aria-current=page' : ''}>${icon(ic)}<span>${l}</span></a>`;
  return html`${item('home', 'home', 'HOME')}${item('recipe', 'recipe', 'RECIPE')}
    <a class="bake ${live || first ? 'live' : ''}" href="#/${live ? `baking/${live.id}` : 'bake'}" ${cur === 'bake' ? 'aria-current=page' : ''} aria-label="${live ? `進行中の製パン ${live.name}` : lives.length ? `BAKE 進行中 ${lives.length}件` : 'BAKE'}"><b>${icon('loaf')}</b>${first ? clock(first.t) : html`<span>BAKE</span>`}</a>
    ${item('gallery', 'gallery', 'GALLERY')}${item('more', 'more', 'MORE')}`;
});

// 下層の画面の固定フッターに組み込む、進行中の工程の 1 行(Ver.3.0 §6)。
// 画面の上に浮かせず、固定ボタンのすぐ上に専用の場所をとる。いちばん気にするべきものを 1 つだけ出し、
// ほかにもあれば件数を添える。1 つなら BAKING MODE へ、複数なら BAKE の一覧へ移る。
setMini(() => {
  if (!document.body.classList.contains('focus-mode') || currentPath().startsWith('baking/')) return '';
  const list = alarms.attention();
  if (!list.length) return '';
  const top = list[0];
  const many = list.length > 1;
  const href = !many && top.session ? `#/baking/${top.session.id}` : '#/bake';
  const paused = top.t && isPaused(top.t);
  const label = `${top.title}${top.sub ? `(${top.sub})` : ''}${many ? `。ほかに ${list.length - 1} 件進行中` : ''}。${many ? '進行中の一覧' : top.session ? 'BAKING MODE' : 'BAKE'}を開く`;
  return html`<a class="tk ${paused ? 'is-paused' : ''}" href="${href}" aria-label="${label}">${icon(top.kind === 'side' || top.kind === 'solo' ? 'timer' : 'loaf')}
    <span class="tk-t"><b>${top.title}</b>${top.sub ? html`<small>${top.sub}</small>` : ''}</span>
    ${many ? html`<em class="tk-more">ほか<span class="n">${list.length - 1}</span>件</em>` : ''}
    ${top.t ? html`${paused ? html`<span class="tk-p">停止中</span>` : ''}${clock(top.t, 'tk-c')}` : html`<span class="n tk-c tk-since" data-since="${top.step.startedAt}"></span>`}
    ${icon('next')}</a>`;
});

function serviceWorker() {
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
  const hadOne = !!navigator.serviceWorker.controller;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadOne && !reloading) { reloading = true; location.reload(); } });
  navigator.serviceWorker.register('sw.js').then((reg) => {
    const ask = () => { if (reg.waiting && hadOne) toast('新しいバージョンがあります', { action: '更新する', ms: 15000, onAction: () => reg.waiting.postMessage('skip') }); };
    ask();
    reg.addEventListener('updatefound', () => reg.installing?.addEventListener('statechange', ask));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch((e) => console.warn('Service Worker を登録できませんでした', e));
  navigator.serviceWorker.addEventListener('message', ({ data }) => { if (data?.go) location.hash = data.go.replace(/^#/, ''); });
}
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); window.bakelogInstall = e; });

async function boot() {
  try {
    await db.init();
  } catch (e) {
    document.querySelector('#screen').innerHTML = '<div class="empty"><p id="boot-err"></p></div>';
    document.querySelector('#boot-err').textContent = `データベースを開けませんでした。プライベートブラウズを終了するか、別のタブを閉じてください。(${e.message})`;
    return;
  }
  if (!db.setting('seeded')) await seed();
  else {
    if (!db.setting('seededResearch')) await seedResearch().catch((e) => console.error(e));
    if (!db.setting('seededV32')) await seedV32().catch((e) => console.error(e));
  }
  // Ver.3.1:既存のレシピに最初の版(= CURRENT BEST)を作る。何度呼んでも同じ結果になる。何も消さない
  await migrate();
  more.applyTheme();
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', more.applyTheme);

  // 同期でレシピや版を受け取ったら、版のないレシピに最初の版を作る(ほかの端末の古いアプリで作ったレシピなど)
  let mig = null;
  db.onChange((stores, origin) => { if (origin === 'sync' && (stores.has('recipes') || stores.has('versions')) && !mig) mig = setTimeout(() => { mig = null; migrate(); }, 300); });
  let queued = false;
  db.onChange(() => { if (queued) return; queued = true; queueMicrotask(() => { queued = false; refresh(); }); });
  addEventListener('bakelog:dberror', () => toast('保存できませんでした。端末の空き容量を確認してください', { tone: 'bad', ms: 8000 }));
  document.addEventListener('bakelog:wake', () => {});

  start();
  alarms.onAlarm(({ row, kind, reminder }) => {
    const here = row.session && currentPath() === `baking/${row.session.id}`;
    if (kind === 'remind') {
      toast(reminder.text, {
        action: `${Math.round(reminder.sec / 60)}分を計る`, ms: 20000,
        onAction: async () => { const S = await import('./core/session.js'); const s = db.get('sessions', row.session.id); if (s) alarms.saveSession(S.addSide(s, { id: db.uid(), label: reminder.text.replace(/を?予熱$/, ' 予熱').trim(), sec: reminder.sec, now: Date.now() })); },
      });
    } else if (!here || row.kind === 'side') {
      toast(`${row.title}:予定の時間です`, row.session ? { action: '開く', ms: 15000, onAction: () => go(`baking/${row.session.id}`) } : { ms: 8000 });
    }
  });
  alarms.start();
  sync.start();
  serviceWorker();
}
/** 版の移行。失敗してもアプリは使えるようにし、知らせるだけにする(データは書き換えていないので、次の起動でやり直せる) */
async function migrate() {
  try {
    const r = await research.migrate();
    if (r.fixed.length) toast(`ほかの端末で編集されたレシピを、新しい版として残しました(${r.fixed.join('、')})`, { ms: 8000 });
  } catch (e) {
    console.error(e);
    toast('レシピの版の準備ができませんでした。次に開いたときにやり直します', { tone: 'bad', ms: 8000 });
  }
}
boot();
