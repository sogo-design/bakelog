// PC(server/server.mjs)との同期。
// 変更は先に端末へ保存し、つながったときにまとめて送る。同じ項目を両方で変えた場合は更新時刻の新しいほうを残す。
// サーバーのない場所(静的ホスティングなど)で動かしたときは「この端末のみ」として動作する。
import * as db from './db.js';

export const status = { state: 'idle', at: null, pending: 0, error: '' };
// state: idle | local(サーバーなし) | offline | key(合言葉が必要) | syncing | ok | error
const subs = new Set();
export const onStatus = (f) => { subs.add(f); return () => subs.delete(f); };
const set = (p) => { Object.assign(status, p); subs.forEach((f) => f(status)); };

export const STATUS_TEXT = {
  idle: '確認中', local: 'この端末のみに保存', offline: 'オフライン(つながると自動で同期)', key: '合言葉が必要です', syncing: '同期中', ok: '同期済み', error: '同期できませんでした',
};

const headers = () => ({ 'x-bakelog-key': db.setting('syncKey', '') });
const api = (p, o = {}) => fetch(new URL(`api/${p}`, document.baseURI), { ...o, headers: { ...headers(), ...o.headers }, cache: 'no-store' });

let running = null;
let serverDb = null;                                           // 相手のデータベースの番号(ping で受け取る)
let again = false;

export function syncNow() {
  if (running) { again = true; return running; }
  running = run().catch((e) => set({ state: navigator.onLine ? 'error' : 'offline', error: String(e.message ?? e) }))
    .finally(() => { running = null; if (again) { again = false; setTimeout(syncNow, 300); } });
  return running;
}

async function ping() {
  const r = await api('ping').catch(() => null);
  if (!r) return navigator.onLine ? 'offline' : 'offline';
  if (r.status === 401) return 'key';
  if (!r.ok || !(r.headers.get('content-type') ?? '').includes('json')) return 'local';
  const j = await r.json();
  serverDb = j.db ?? null;
  return j.app === 'bakelog' ? 'ok' : 'local';
}

async function run() {
  set({ pending: (await db.outbox()).length });
  const p = await ping();
  if (p !== 'ok') return set({ state: p });
  set({ state: 'syncing' });

  // 0. PC のデータベースが作り直された・別の PC に替わったときは、最初から受け取り直し、自分のデータも送り直す
  //   (番号が合わないまま差分だけをやりとりすると、取りこぼしが出る)
  if (serverDb && db.setting('syncDb') !== serverDb) {
    await db.requeueAll();
    await db.setSetting('syncRev', 0);
  }
  const box = await db.outbox();

  // 1. 変更を送り、同時に他の端末の変更を受け取る
  const rows = box.filter((o) => o.store !== 'blob');
  const changes = rows.map((o) => ({ store: o.store, row: db.rawGet(o.store, o.key) })).filter((c) => c.row);
  const sentAt = new Map(changes.map((c) => [`${c.store}:${c.row.id}`, c.row.updatedAt]));
  const r = await api('sync', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ since: db.setting('syncRev', 0), changes }) });
  if (!r.ok) throw new Error(`サーバーの応答 ${r.status}`);
  const { rev, changes: incoming, stores } = await r.json();
  const accepted = new Set(stores ?? db.LEGACY_SYNCED);   // サーバーが受け付けない種類(古いサーバー)は、送信待ちに残して次の機会に送る
  const take = incoming.filter(({ store, row }) => db.SYNCED.includes(store) && (db.rawGet(store, row.id)?.updatedAt ?? 0) < row.updatedAt);
  await db.putMany(take.map(({ store, row }) => ({ store, row })), 'sync');
  await db.clearOutbox(rows.filter((o) => {                       // 送信中に再度変わった項目は次回に残す
    if (!accepted.has(o.store)) return false;
    const now = db.rawGet(o.store, o.key)?.updatedAt;
    return now == null || now === sentAt.get(o.id);
  }).map((o) => o.id));
  await db.setSetting('syncRev', rev);
  if (serverDb) await db.setSetting('syncDb', serverDb);

  // 2. 写真の実体を送る・受け取る
  for (const o of box.filter((x) => x.store === 'blob')) {
    const b = await db.getBlob(o.key);
    if (b) for (const v of ['full', 'thumb']) {
      const up = await api(`blob/${o.key}/${v}`, { method: 'PUT', headers: { 'content-type': b[v].type || 'image/jpeg' }, body: b[v] });
      if (!up.ok) throw new Error(`写真の送信 ${up.status}`);
    }
    await db.clearOutbox([o.id]);
  }
  const have = new Set(await db.blobIds());
  for (const ph of db.all('photos').filter((x) => !x.url && !have.has(x.id))) {
    const [full, thumb] = await Promise.all(['full', 'thumb'].map((v) => api(`blob/${ph.id}/${v}`)));
    if (full.ok && thumb.ok) await db.putBlob({ id: ph.id, full: await full.blob(), thumb: await thumb.blob() }, { queue: false });
  }
  if (take.length) document.dispatchEvent(new Event('bakelog:refresh'));
  set({ state: 'ok', at: Date.now(), pending: (await db.outbox()).length, error: '' });
}

export function start() {
  let t;
  db.onChange((stores, origin) => {
    if (origin !== 'local' || ![...stores].some((s) => db.SYNCED.includes(s))) return;
    clearTimeout(t);
    t = setTimeout(syncNow, 2500);
  });
  addEventListener('online', syncNow);
  addEventListener('offline', () => set({ state: 'offline' }));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) syncNow(); });
  setInterval(() => { if (!document.hidden && ['ok', 'offline', 'error'].includes(status.state)) syncNow(); }, 60000);
  syncNow();
}
