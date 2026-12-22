// 進行中のタイマーの監視と、セッションの読み書き。
// 「終わった」ことを知らせるだけで、工程を進めたり発酵完了と判断したりはしない。
import * as db from './db.js';
import { endsAt, remaining } from '../core/timer.js';
import * as S from '../core/session.js';
import { chime, buzz, notify } from '../ui/device.js';

export const activeSessions = () => db.all('sessions').filter((s) => s.status === 'active').sort((a, b) => a.startedAt - b.startedAt);
export const saveSession = (s) => db.put('sessions', s);

/** 動いているタイマーをすべて集める(工程・予熱などの別タイマー・単独のタイマー) */
export function running() {
  const rows = [];
  for (const s of activeSessions()) {
    const st = S.current(s);
    if (st.timer) rows.push({ t: st.timer, step: st, session: s, kind: 'step', title: st.name, sub: s.name });
    for (const t of s.side) rows.push({ t, session: s, kind: 'side', title: t.label, sub: s.name });
  }
  for (const t of db.all('timers')) rows.push({ t, kind: 'solo', title: t.label, sub: '' });
  return rows.sort((a, b) => (endsAt(a.t) ?? Infinity) - (endsAt(b.t) ?? Infinity));
}

/**
 * 進行中のものを「次に気にするべき順」に並べる(Ver.3.0 §6.5・§12)。
 *  1. 予定を過ぎたタイマー(過ぎた時刻の早い順) 2. 終わりが近いタイマー
 *  3. 時間を計らない作業中の工程(成形など) 4. 一時停止中のタイマー
 */
export function attention() {
  const rows = running();
  const live = rows.filter((r) => endsAt(r.t) != null);
  const paused = rows.filter((r) => endsAt(r.t) == null);
  const work = activeSessions().filter((s) => !S.current(s).timer).map((s) => ({ step: S.current(s), session: s, kind: 'work', title: S.current(s).name, sub: s.name }));
  return [...live, ...work, ...paused];
}

/**
 * 進行中の製パンを、気にするべき順に並べる(Ver.3.0 §12)。
 * 予定を過ぎた・終わりが近い(終了時刻の早い順)→ 作業中・タイマー前 → 一時停止中。
 * 並びは終了時刻で決まるので、毎秒の時計の更新では入れ替わらない(押そうとしたカードが動かない)
 */
export function sessionsByAttention() {
  const rank = (s) => { const t = S.current(s).timer; const e = t ? endsAt(t) : null; return e != null ? [0, e] : !t ? [1, s.startedAt] : [2, s.startedAt]; };
  return activeSessions().map((s) => [rank(s), s]).sort((a, b) => a[0][0] - b[0][0] || a[0][1] - b[0][1]).map((x) => x[1]);
}

async function markAlerted(row, now) {
  if (row.kind === 'solo') return db.put('timers', { ...row.t, alertedAt: now });
  const s = db.get('sessions', row.session.id);
  if (!s) return undefined;
  if (row.kind === 'side') return saveSession(S.updateSide(s, row.t.id, (t) => ({ ...t, alertedAt: now })));
  const steps = s.steps.map((x, i) => (i === s.index ? { ...x, timer: { ...x.timer, alertedAt: now } } : x));
  return saveSession({ ...s, steps });
}

const subs = new Set();
/** f({ row, kind: 'end' | 'remind', reminder }) */
export const onAlarm = (f) => { subs.add(f); };

let busy = false;
async function watch() {
  if (busy) return;
  busy = true;
  try {
    const now = Date.now();
    for (const row of running()) {
      if (row.t.alertedAt || endsAt(row.t) == null || remaining(row.t, now) > 0) continue;
      await markAlerted(row, now);
      chime();
      buzz([300, 120, 300, 120, 500]);
      const check = row.step && S.KINDS[row.step.kind]?.check;
      // 工程のタイマーの id(s0, s1…)は製パンごとに重なるので、通知の tag には製パンの id を付ける(別の製パンの通知がまとまらないように)
      notify(`${row.title}:予定の時間です`, check ? '生地の状態を確認してください' : row.sub, row.session ? `${row.session.id}:${row.t.id}` : row.t.id, row.session ? `#/baking/${row.session.id}` : '#/bake');
      subs.forEach((f) => f({ row, kind: 'end' }));
    }
    for (const s of activeSessions()) {
      const r = S.dueReminder(s, now);
      if (!r) continue;
      await saveSession(S.doneReminder(s));
      chime();
      buzz([200, 100, 200]);
      notify(r.text, s.name, `remind-${s.id}`, `#/baking/${s.id}`);
      subs.forEach((f) => f({ row: { session: s }, kind: 'remind', reminder: r }));
    }
  } finally { busy = false; }
}

export function start() {
  setInterval(watch, 500);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) watch(); });
  watch();
}
