// 画面の切り替え・操作の受け取り・シート・通知バー。
import { html, render, colonNodes } from './html.js';
import { icon } from './icons.js';
import { hydrate } from '../data/photos.js';
import { fmtSpan } from '../core/timer.js';

const $ = (s) => document.querySelector(s);
const routes = [];
let cur = null;          // { def, ctx }
let sheet = null;        // { def, ctx, el }
const scrolls = new Map();

/** path は 'recipe/:id' の形。def は { nav, chrome, load, view, actions, enter, leave } */
export function route(path, def) {
  const keys = [];
  const re = new RegExp(`^${path.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; })}$`);
  routes.push({ re, keys, def });
}

export const go = (path, { replace = false } = {}) => { if (replace) location.replace(`#/${path}`); else location.hash = `/${path}`; };
/** 戻る。直接開かれて履歴がないときは fallback へ */
export function back(fallback = 'home') {
  if ((history.state?.depth ?? 0) > 0) history.back(); else go(fallback, { replace: true });
}

function makeCtx(def, el, params = {}, query = {}) {
  const ctx = {
    el, params, query, state: {},
    render() { render(el, def.view(ctx.state, ctx)); hydrate(el); def.after?.(ctx); tick(); fitFooter(); },
    set(p) { Object.assign(ctx.state, p); ctx.render(); },
    reload() { Object.assign(ctx.state, def.load?.(ctx) ?? {}); ctx.render(); },
  };
  return ctx;
}

let depth = 0;
function navigate() {
  if (history.state?.depth == null) history.replaceState({ ...history.state, depth: cur ? depth + 1 : 0 }, '');
  const isBack = cur && history.state.depth < depth;
  depth = history.state.depth;
  const [path, qs = ''] = location.hash.replace(/^#\/?/, '').split('?');
  const query = Object.fromEntries(new URLSearchParams(qs));
  for (const { re, keys, def } of routes) {
    const m = (path || 'home').match(re);
    if (!m) continue;
    const params = Object.fromEntries(keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
    closeSheet(true);
    if (cur) { scrolls.set(cur.ctx.path, scrollY); cur.def.leave?.(cur.ctx); }
    const el = $('#screen');
    el.replaceChildren();
    el.className = `screen ${def.cls ?? ''}`;
    const ctx = makeCtx(def, el, params, query);
    ctx.path = location.hash;
    cur = { def, ctx };
    Object.assign(ctx.state, def.load?.(ctx) ?? {});
    if (ctx.gone) return;                              // load の中で別画面へ移動した
    document.body.dataset.nav = def.nav ?? '';
    document.body.classList.toggle('focus-mode', def.chrome === false);
    document.body.dataset.kb = '';
    ctx.render();
    def.enter?.(ctx);
    document.title = `${(typeof def.title === 'function' ? def.title(ctx.state) : def.title) ?? ''} | BAKE LOG`.replace(/^ \| /, '');
    scrollTo(0, isBack ? scrolls.get(ctx.path) ?? 0 : 0);
    paintNav();
    return;
  }
  go('home', { replace: true });
}

let navView = () => '';
let miniView = () => '';
export const setNav = (f) => { navView = f; };
/** 下層の画面(下部メニューなし)に出す、製パン中の小さな残り時間 */
export const setMini = (f) => { miniView = f; };
export const paintNav = () => {
  render($('#nav'), navView(document.body.dataset.nav));
  const m = $('#mini');
  if (m) { const v = miniView(); render(m, v); m.hidden = !v; document.body.classList.toggle('mini-on', !!v); }
  tick();
  fitFooter();
};

/**
 * 画面下に固定した部分(固定ボタンと、進行中の工程の 1 行)の実際の高さを測り、CSS の変数にする。
 * 画面の下の余白・通知バーの位置はこの値から決めるので、ボタンが 2 行になっても最後の中身が隠れない。
 */
const footRO = typeof ResizeObserver === 'function' ? new ResizeObserver(() => fitFooter()) : null;
export function fitFooter() {
  const dock = document.querySelector('#screen .dock');
  const mini = $('#mini');
  const h = (e) => (e && e.getClientRects().length ? Math.ceil(e.getBoundingClientRect().height) : 0);
  const bk = document.querySelector('#screen .bk-dock');   // BAKING MODE の下の操作(文字を大きくすると高くなる)
  const dh = h(dock), mh = mini && !mini.hidden ? h(mini) : 0, bh = h(bk);
  const root = document.documentElement.style;
  if (root.getPropertyValue('--bk-dock-h') !== `${bh}px`) root.setProperty('--bk-dock-h', `${bh}px`);
  if (root.getPropertyValue('--dock-h') !== `${dh}px`) root.setProperty('--dock-h', `${dh}px`);
  if (root.getPropertyValue('--mini-h') !== `${mh}px`) root.setProperty('--mini-h', `${mh}px`);
  document.body.classList.toggle('dock-on', dh > 0);
  if (footRO) { if (dock) footRO.observe(dock); if (mini) footRO.observe(mini); if (bk) footRO.observe(bk); }
}

/** データが変わったときに今の画面を描き直す。入力途中の画面は自分で管理するので触らない */
export function refresh() {
  if (cur && !cur.def.manual) cur.ctx.reload();
  if (sheet?.def.live) sheet.ctx.reload();
  paintNav();
}

// ---- 操作の受け取り。data-act="名前" を持つ要素から、今の画面の actions を呼ぶ
function dispatch(ev, attr) {
  const el = ev.target.closest?.(`[${attr}]`);
  if (!el || el.disabled) return;
  const name = el.getAttribute(attr);
  const inSheet = sheet && sheet.el.contains(el);
  const owner = inSheet ? sheet : cur;
  const fn = owner?.def.actions?.[name] ?? globals[name];
  if (!fn) return;
  if (el.tagName !== 'A' && ev.type === 'click' && el.type !== 'checkbox' && el.type !== 'radio' && el.tagName !== 'LABEL') ev.preventDefault();
  Promise.resolve(fn(owner.ctx, el, ev)).catch((e) => { console.error(e); toast(e.message || 'うまくいきませんでした', { tone: 'bad' }); });
}
const globals = {
  back: (c, el) => back(el.dataset.to),
  go: (c, el) => go(el.dataset.to),
  close: () => closeSheet(),
};
export const addGlobal = (o) => Object.assign(globals, o);

// ---- 下から出るシート
export function openSheet(def, params = {}) {
  closeSheet(true);
  const el = document.createElement('dialog');
  el.className = `sheet ${def.cls ?? ''}`;
  el.setAttribute('aria-label', def.title ?? '');
  document.body.append(el);
  const inner = document.createElement('div');
  inner.className = 'sheet-in';
  el.append(inner);
  const wrapped = { ...def, view: (s, c) => html`${def.title ? html`<header class="sheet-head"><h2>${def.title}</h2><button class="ib" data-act="close" aria-label="閉じる">${icon('close')}</button></header>` : ''}${def.view(s, c)}` };
  const ctx = makeCtx(wrapped, inner, params);
  ctx.close = closeSheet;
  sheet = { def: wrapped, ctx, el };
  Object.assign(ctx.state, def.load?.(ctx) ?? {});
  ctx.render();
  el.addEventListener('click', (e) => { if (e.target === el) closeSheet(); });
  el.addEventListener('cancel', (e) => { e.preventDefault(); closeSheet(); });
  el.showModal();
  document.body.classList.add('sheet-open');
  def.enter?.(ctx);
  return ctx;
}
export function closeSheet(now = false) {
  if (!sheet) return;
  const { el, def, ctx } = sheet;
  sheet = null;
  if (toastBox && el.contains(toastBox)) document.body.append(toastBox);
  def.leave?.(ctx);
  document.body.classList.remove('sheet-open');
  if (now || matchMedia('(prefers-reduced-motion: reduce)').matches) { el.close(); el.remove(); return; }
  el.classList.add('closing');
  setTimeout(() => { el.close(); el.remove(); }, 200);
}

/** 確認。元に戻せない操作だけに使う */
export const confirmSheet = ({ title, text, yes, danger = true }) => new Promise((ok) => {
  let answer = false;
  openSheet({
    title,
    view: () => html`<p class="lead">${text}</p><div class="row-2"><button class="btn" data-act="close">やめる</button><button class="btn ${danger ? 'danger' : 'primary'}" data-act="yes">${yes}</button></div>`,
    actions: { yes() { answer = true; closeSheet(); } },
    leave: () => ok(answer),
  });
});

// ---- 画面下の通知バー(取り消しつき)
let toastTimer;
let toastBox;
export function toast(text, { action, onAction, ms = action ? 7000 : 3200, tone = '' } = {}) {
  toastBox ??= $('#toast');
  const box = toastBox;
  clearTimeout(toastTimer);
  render(box, html`<div class="toast ${tone}" data-key="${Math.random()}"><span>${text}</span>${action ? html`<button>${action}</button>` : ''}</div>`);
  // シートの上にも出す。閉じかけのシート(閉じる動きの 200ms)には入れない(シートと一緒に消えて「取り消す」が押せなくなるため)
  const host = document.querySelector('dialog[open]:not(.closing)') ?? document.body;
  if (box.parentNode !== host) host.append(box);
  const hide = () => { render(box, ''); if (box.parentNode !== document.body) document.body.append(box); };
  const b = box.querySelector('button');
  if (b) b.onclick = () => { clearTimeout(toastTimer); hide(); onAction(); };
  toastTimer = setTimeout(hide, ms);
}

// ---- 時計の表示。data-end(終了時刻)と data-since(開始時刻)を持つ要素を毎秒書き換える
let shownDay = new Date().toDateString();
export function tick() {
  if (document.hidden) return;                                   // 見えていない間は書き換えない(表示に戻ったらすぐ現在時刻から描く)
  const now = Date.now();
  // 日付が変わったら画面を描き直す。「明日 9:00 まで」「2日目」「TODAY」など、日付で決まる文字は毎秒の書き換えでは変わらないため
  // (アプリを開いたまま画面を消して寝て、翌朝に点けた場合。入力中の画面は描き直さない)
  const day = new Date(now).toDateString();
  if (day !== shownDay) { shownDay = day; refresh(); }
  for (const el of document.querySelectorAll('[data-end]')) {
    const r = Number(el.dataset.end) - now;
    const t = (r < 0 ? '+' : '') + fmtSpan(r);
    if (el.textContent !== t) el.replaceChildren(...colonNodes(t));
    el.classList.toggle('over', r < 0);
    el.classList.toggle('soon', r >= 0 && r < 5 * 60000);        // 終了 5 分前から「まもなく」
  }
  for (const el of document.querySelectorAll('[data-since]')) {
    const t = fmtSpan(-(now - Number(el.dataset.since)) - 1);
    if (el.textContent !== t) el.replaceChildren(...colonNodes(t));
  }
  for (const el of document.querySelectorAll('[data-prog]')) {
    const [from, to] = el.dataset.prog.split(',').map(Number);
    el.style.setProperty('--p', Math.min(1, Math.max(0, (now - from) / (to - from))));
  }
}

export function start() {
  for (const t of ['click', 'input', 'change', 'submit']) document.addEventListener(t, (e) => dispatch(e, t === 'click' ? 'data-act' : `data-on${t}`));
  addEventListener('hashchange', navigate);
  addEventListener('resize', () => fitFooter());
  document.addEventListener('bakelog:refresh', refresh);
  setInterval(tick, 250);
  document.addEventListener('visibilitychange', tick);

  // キーボードが出ている間は、固定ボタンをキーボードのすぐ上へ移し、下部メニューを隠す
  const vv = window.visualViewport;
  if (vv) {
    const fit = () => {
      const kb = Math.max(0, innerHeight - vv.height - vv.offsetTop);
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? '') && !/^(checkbox|radio|file|range)$/.test(document.activeElement.type);
      document.documentElement.style.setProperty('--kb', typing && kb > 80 ? `${kb}px` : '0px');
      document.body.classList.toggle('typing', typing && matchMedia('(pointer: coarse)').matches);
      fitFooter();
      // キーボードの上に出した固定ボタンが、入力中の欄を隠さないようにする
      const a = document.activeElement;
      const dock = document.querySelector('#screen .dock');
      if (typing && a && dock && dock.getClientRects().length && !a.closest('dialog')) {
        const top = dock.getBoundingClientRect().top;
        const r = a.getBoundingClientRect();
        if (r.bottom > top - 12) scrollBy(0, r.bottom - top + 24);
      }
    };
    vv.addEventListener('resize', fit);
    vv.addEventListener('scroll', fit);
    document.addEventListener('focusin', fit);
    document.addEventListener('focusout', () => setTimeout(fit, 50));
  }
  navigate();
}
export const currentPath = () => location.hash.replace(/^#\/?/, '');
