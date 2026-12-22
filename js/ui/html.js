// HTML テンプレートと差分更新。
// html`` に埋め込んだ値は必ずエスケープされる(入れ子の html`` と icon() だけがそのまま入る)。

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);

class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
export const raw = (s) => new Raw(s);

function val(v) {
  if (v == null || v === false || v === true) return '';
  if (v instanceof Raw) return v.s;
  if (Array.isArray(v)) return v.map(val).join('');
  return esc(v);
}
/** 属性値の中(aria-pressed="${x}" など)の true / false は文字列として書き、それ以外の場所では何も書かない */
const inAttr = (s) => /=\s*"$/.test(s);
export const html = (st, ...vs) => new Raw(st.reduce((a, s, i) => {
  const v = vs[i - 1];
  return a + (typeof v === 'boolean' && inAttr(st[i - 1]) ? String(v) : val(v)) + s;
}));

const keyOf = (n) => n.nodeType === 1 && (n.dataset.key || n.id);

/** from の中身を to と同じになるように最小限だけ書き換える(フォーカスやスクロール位置を保つ) */
function patch(from, to) {
  if (from.nodeType === 3) { if (from.data !== to.data) from.data = to.data; return; }
  if (from.nodeType !== 1) return;
  const samePhoto = from.dataset.pid && from.dataset.pid === to.dataset.pid && from.dataset.v === to.dataset.v;
  for (const { name, value } of [...to.attributes]) if (from.getAttribute(name) !== value) from.setAttribute(name, value);
  for (const { name } of [...from.attributes]) if (!to.hasAttribute(name) && !(samePhoto && name === 'src') && !(name === 'open' && from.tagName === 'DETAILS')) from.removeAttribute(name);
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(from.tagName)) {
    if (from.type === 'checkbox' || from.type === 'radio') from.checked = to.checked;
    else if (from !== document.activeElement && from.tagName !== 'SELECT' && from.type !== 'file' && from.value !== to.value) from.value = to.value;
    if (from.tagName === 'TEXTAREA') return;
  }
  children(from, to);
  if (from.tagName === 'SELECT' && from !== document.activeElement) from.value = to.value;
}

function children(from, to) {
  const keyed = new Map();
  for (const c of from.childNodes) { const k = keyOf(c); if (k) keyed.set(k, c); }
  let cur = from.firstChild;
  for (const t of [...to.childNodes]) {
    const k = keyOf(t);
    let hit = k ? keyed.get(k) : null;
    if (!k) {
      while (cur && keyOf(cur) && !hasKey(to, keyOf(cur))) { const x = cur; cur = cur.nextSibling; x.remove(); }
      if (cur && !keyOf(cur) && cur.nodeType === t.nodeType && cur.nodeName === t.nodeName) hit = cur;
    }
    if (hit && hit.nodeName === t.nodeName) {
      if (hit !== cur) from.insertBefore(hit, cur); else cur = cur.nextSibling;
      patch(hit, t);
      if (k) keyed.delete(k);
    } else from.insertBefore(t, cur);
  }
  while (cur) { const x = cur; cur = cur.nextSibling; x.remove(); }
}
const hasKey = (p, k) => [...p.childNodes].some((c) => keyOf(c) === k);

/** 「時:分」のコロンを独自要素 bl-colon に、「1h 20m」の単位を bl-u に分けたノード列(span だと画面ごとの「.x span」指定が当たるため)。
    Ysabeau のコロンは小文字の高さに合わせてあり、ライニング数字と並べると低く見えるので CSS で持ち上げる。単位は数字より小さくする */
const MARKS = /(?<=\d):(?=\d)|(?<=\d)[dhm](?=\s|$)/g;
export function colonNodes(s) {
  const out = [];
  let last = 0;
  for (const m of s.matchAll(MARKS)) {
    if (m.index > last) out.push(s.slice(last, m.index));
    const sp = document.createElement(m[0] === ':' ? 'bl-colon' : 'bl-u');
    sp.textContent = m[0];
    out.push(sp);
    last = m.index + 1;
  }
  if (last < s.length) out.push(s.slice(last));
  return out;
}
/** 数字用の要素(.n)の中の時刻のコロンを包む */
function liftColons(root) {
  for (const el of root.querySelectorAll('.n')) {
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const hits = [];
    for (let n; (n = w.nextNode());) if (/\d:\d|\d[dhm](\s|$)/.test(n.data) && n.parentNode.localName !== 'bl-u') hits.push(n);
    for (const n of hits) n.replaceWith(...colonNodes(n.data));
  }
}

export function render(root, tpl) {
  const t = document.createElement('template');
  t.innerHTML = val(tpl);                                       // html`` 以外の文字列はここでもエスケープされる
  liftColons(t.content);
  const box = root.cloneNode(false);
  box.append(t.content);
  children(root, box);
}
