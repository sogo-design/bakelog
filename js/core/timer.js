// タイマー。残り時間は保存した時刻から毎回計算するので、
// アプリを閉じても端末を再起動しても正しい値に戻る(カウントダウンの途中経過は保存しない)。

export const createTimer = ({ id, label, ms, now, note = '' }) => ({
  id, label, note, ms, startedAt: now, pausedAt: null, pausedMs: 0, alertedAt: null,
});

export const isPaused = (t) => t.pausedAt != null;

export const elapsed = (t, now) => (t.startedAt == null ? 0 : (t.pausedAt ?? now) - t.startedAt - t.pausedMs);

/** 残りミリ秒。予定を過ぎると負になる(過ぎても「完了」とは扱わない) */
export const remaining = (t, now) => t.ms - elapsed(t, now);

/** 動いているタイマーが 0 になる時刻。一時停止中は null */
export const endsAt = (t) => (t.startedAt == null || isPaused(t) ? null : t.startedAt + t.pausedMs + t.ms);

export const pause = (t, now) => (isPaused(t) ? t : { ...t, pausedAt: now });

export const resume = (t, now) =>
  isPaused(t) ? { ...t, pausedAt: null, pausedMs: t.pausedMs + (now - t.pausedAt) } : t;

/**
 * 時間を足し引きする。予定を過ぎてから延長したときは「今から delta」になるようにする
 * (12 分過ぎた状態で +5 分を押しても残りが負のまま、という分かりにくさを避ける)。
 */
export function extend(t, deltaMs, now) {
  const r = remaining(t, now);
  const base = r < 0 && deltaMs > 0 ? elapsed(t, now) : t.ms;
  const ms = Math.max(base + deltaMs, deltaMs < 0 ? Math.min(elapsed(t, now), t.ms) : 0);
  const next = { ...t, ms };
  return remaining(next, now) > 0 ? { ...next, alertedAt: null } : next;
}

const two = (n) => String(n).padStart(2, '0');

/** 28:42 / 1:05:30。負の値は絶対値で返すので、符号は表示側で付ける */
export function fmtClock(ms) {
  const s = ms >= 0 ? Math.ceil(ms / 1000) : Math.floor(-ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${two(m)}:${two(s % 60)}`;
}

/**
 * 長さに合わせた表示(Ver.3.2 §10)。1 時間未満は 08:25、24 時間未満は 1h 20m、それ以上は 1d 12h 30m。
 * 正の値(残り)は切り上げ、負の値(経過・超過)は切り捨て。符号は表示側で付ける。
 * 1 時間以上は分の単位なので、表示が変わるのは 1 分に 1 回になる(画面の書き換えが減る)
 */
export function fmtSpan(ms) {
  const up = ms < 0;
  const s = up ? Math.floor(-ms / 1000) : Math.ceil(ms / 1000);
  if (s < 3600) return `${two(Math.floor(s / 60))}:${two(s % 60)}`;
  const m = up ? Math.floor(s / 60) : Math.ceil(s / 60);
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60);
  return d ? `${d}d ${h}h ${two(m % 60)}m` : `${h}h ${two(m % 60)}m`;
}
