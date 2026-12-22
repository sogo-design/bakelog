// 端末内データベース(IndexedDB)。
// 起動時に全レコードをメモリへ読み込み、画面は同期的に参照する。書き込みはメモリと IndexedDB の両方に行う。
// 写真の実体(Blob)だけは大きいので、必要になったときに読む。

const NAME = 'bakelog';
const VERSION = 2;   // 2:Ver.3.1 で versions・notes・bestlog を足した(既存の種類と中身には触れない)

/** PC と同期する種類 */
export const SYNCED = ['recipes', 'plans', 'sessions', 'bakes', 'photos', 'materials', 'freezer', 'shopping', 'versions', 'notes', 'bestlog'];
/** Ver.3.0 までのサーバーが受け付けていた種類(サーバーが受け付ける種類を返さないとき) */
export const LEGACY_SYNCED = SYNCED.slice(0, 8);
const LOCAL = ['timers', 'settings'];
const STORES = [...SYNCED, ...LOCAL];

const cache = Object.fromEntries(STORES.map((s) => [s, new Map()]));
const listeners = new Set();
let idb;
let channel;

export function uid() {
  const b = crypto.getRandomValues(new Uint8Array(12));
  return Date.now().toString(36) + [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}

const req = (r) => new Promise((ok, ng) => { r.onsuccess = () => ok(r.result); r.onerror = () => ng(r.error); });

function open() {
  return new Promise((ok, ng) => {
    const r = indexedDB.open(NAME, VERSION);
    // 版を上げるときは、まだない種類だけを作る(すでにある種類とデータには触れない)
    r.onupgradeneeded = () => {
      const have = r.result.objectStoreNames;
      for (const s of [...STORES, 'blobs', 'outbox']) if (!have.contains(s)) r.result.createObjectStore(s, { keyPath: 'id' });   // blobs: { id, full, thumb }・outbox: 未送信の変更
    };
    r.onsuccess = () => {
      // 別のタブで新しい版のアプリが開いたら、こちらは閉じて読み込み直す(古い版のまま書き込まない)
      r.result.onversionchange = () => { r.result.close(); location.reload(); };
      ok(r.result);
    };
    r.onerror = () => ng(r.error);
    r.onblocked = () => ng(new Error('別のタブで開いている BAKE LOG を閉じてください'));
  });
}

export async function init() {
  idb = await open();
  const tx = idb.transaction(STORES);
  await Promise.all(STORES.map(async (s) => {
    for (const row of await req(tx.objectStore(s).getAll())) cache[s].set(row.id, row);
  }));
  bump(STORES);
  if ('BroadcastChannel' in globalThis) {
    channel = new BroadcastChannel('bakelog');
    channel.onmessage = ({ data }) => {                         // 別タブの変更を取り込む
      for (const { store, row, id } of data) { if (row) cache[store].set(row.id, row); else cache[store].delete(id); }
      emit(new Set(data.map((d) => d.store)), 'tab');
    };
  }
  navigator.storage?.persist?.().catch(() => {});
}

/** 種類ごとの変更の回数(Ver.3.2 性能)。索引を作り直すかどうかの判断に使う */
const revs = {};
const bump = (stores) => stores.forEach((s) => { revs[s] = (revs[s] ?? 0) + 1; });
export const rev = (store) => revs[store] ?? 0;
/**
 * stores のどれかが変わったときだけ build() を作り直す索引。
 * 記録 1,000 件・写真 3,000 枚で、行ごとに全件を探し直していた所(記録一覧・レシピ一覧)に使う
 */
export function memo(stores, build) {
  let key = null, val;
  return () => { const k = stores.map(rev).join(','); if (k !== key) { val = build(); key = k; } return val; };
}
const emit = (stores, origin) => { bump(stores); listeners.forEach((f) => f(stores, origin)); };
/** 変更の通知を受け取る。f(変わった種類の Set, 'local' | 'sync' | 'tab') */
export const onChange = (f) => { listeners.add(f); return () => listeners.delete(f); };

export const get = (store, id) => { const r = cache[store].get(id); return r && !r.deleted ? r : undefined; };
export const all = (store) => [...cache[store].values()].filter((r) => !r.deleted);
/** 削除印も含めた生の行(同期用) */
export const rawGet = (store, id) => cache[store].get(id);
/** 削除印だけ(移行で、消した行を作り直さないため) */
export const tombstones = (store) => [...cache[store].values()].filter((r) => r.deleted);

async function write(items, origin) {
  const synced = items.some((i) => SYNCED.includes(i.store));
  const tx = idb.transaction([...new Set(items.map((i) => i.store)), ...(synced ? ['outbox'] : [])], 'readwrite');
  for (const { store, row, id } of items) {
    if (row) { cache[store].set(row.id, row); tx.objectStore(store).put(row); } else { cache[store].delete(id); tx.objectStore(store).delete(id); }
    if (origin === 'local' && SYNCED.includes(store) && row && !row.sample) tx.objectStore('outbox').put({ id: `${store}:${row.id}`, store, key: row.id });
  }
  const done = new Promise((ok, ng) => { tx.oncomplete = ok; tx.onerror = () => ng(tx.error); tx.onabort = () => ng(tx.error ?? new Error('保存できませんでした')); });
  emit(new Set(items.map((i) => i.store)), origin);
  channel?.postMessage(items);
  try { await done; } catch (e) { globalThis.dispatchEvent(new CustomEvent('bakelog:dberror', { detail: e })); throw e; }
}

/** 追加・更新。サンプルデータを編集したときは、その時点で自分のデータとして扱う */
export function put(store, row, { keepSample = false } = {}) {
  const next = { ...row, id: row.id ?? uid(), updatedAt: Date.now() };
  if (!keepSample) delete next.sample;
  return write([{ store, row: next }], 'local').then(() => next);
}
export const patch = (store, id, p, opt) => put(store, { ...get(store, id), ...p }, opt);

/** 削除。他の端末にも伝わるように削除印を残す(サンプルは印を残さず消す) */
export function del(store, id) {
  const row = cache[store].get(id);
  if (!row) return Promise.resolve();
  if (row.sample || !SYNCED.includes(store)) return write([{ store, id }], 'local');
  return write([{ store, row: { id, deleted: true, updatedAt: Date.now() } }], 'local');
}

export const putMany = (items, origin = 'local') => (items.length ? write(items, origin) : Promise.resolve());

// ---- 設定
export const setting = (id, fallback = null) => cache.settings.get(id)?.value ?? fallback;
export const setSetting = (id, value) => write([{ store: 'settings', row: { id, value } }], 'local');

// ---- 写真の実体
export const getBlob = (id) => req(idb.transaction('blobs').objectStore('blobs').get(id));
export async function putBlob(row, { queue = true } = {}) {
  const tx = idb.transaction(['blobs', 'outbox'], 'readwrite');
  tx.objectStore('blobs').put(row);
  if (queue) tx.objectStore('outbox').put({ id: `blob:${row.id}`, store: 'blob', key: row.id });
  return new Promise((ok, ng) => { tx.oncomplete = ok; tx.onerror = () => ng(tx.error); tx.onabort = () => ng(tx.error ?? new Error('写真を保存できませんでした')); });
}
export const delBlob = (id) => req(idb.transaction('blobs', 'readwrite').objectStore('blobs').delete(id));
export const blobIds = () => req(idb.transaction('blobs').objectStore('blobs').getAllKeys());

// ---- 未送信の変更
/** 同期相手のデータベースが変わったとき用:自分のデータ(サンプル以外。削除印を含む)と写真を、すべて送信待ちに入れ直す */
export async function requeueAll() {
  const ids = await blobIds();
  const tx = idb.transaction('outbox', 'readwrite');
  const box = tx.objectStore('outbox');
  for (const store of SYNCED) for (const row of cache[store].values()) if (!row.sample) box.put({ id: `${store}:${row.id}`, store, key: row.id });
  for (const id of ids) box.put({ id: `blob:${id}`, store: 'blob', key: id });
  return new Promise((ok, ng) => { tx.oncomplete = ok; tx.onerror = () => ng(tx.error); });
}
export const outbox = () => req(idb.transaction('outbox').objectStore('outbox').getAll());
export async function clearOutbox(ids) {
  const tx = idb.transaction('outbox', 'readwrite');
  ids.forEach((i) => tx.objectStore('outbox').delete(i));
  return new Promise((ok) => { tx.oncomplete = ok; });
}

/** すべて消す(設定画面の「初期化」用) */
export async function wipe() {
  const names = [...STORES, 'blobs', 'outbox'];
  const tx = idb.transaction(names, 'readwrite');
  names.forEach((n) => tx.objectStore(n).clear());
  await new Promise((ok, ng) => { tx.oncomplete = ok; tx.onerror = () => ng(tx.error); });
  STORES.forEach((s) => cache[s].clear());
  bump(STORES);
}
