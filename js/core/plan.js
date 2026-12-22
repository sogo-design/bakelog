// 製パンスケジュールの時刻計算と、温度の色。

/** 開始時刻から各工程の開始・終了時刻を並べる */
export function layout(steps, startAt) {
  let t = startAt;
  return steps.map((s) => {
    const from = t;
    t += (s.sec || 0) * 1000;
    return { ...s, from, to: t };
  });
}

/** 焼き上がり(最後の焼成が終わる時刻)から開始時刻を逆算する */
export function startForBakedAt(steps, bakedAt) {
  const last = steps.findLastIndex((s) => s.kind === 'bake');
  const upto = last < 0 ? steps : steps.slice(0, last + 1);
  return bakedAt - upto.reduce((a, s) => a + (s.sec || 0) * 1000, 0);
}

export function bakedAt(steps, startAt) {
  const rows = layout(steps, startAt);
  return (rows.findLast((r) => r.kind === 'bake') ?? rows.at(-1))?.to ?? startAt;
}

/* ---- 予定の調整(Ver.3.2 §08)
 * 予定は「開始時刻」と、利用者が動かした工程の開始時刻 times({ 工程の番号: 時刻 })だけを持つ。
 * レシピの工程時間は変えない。動かしていない工程は、前の工程の終わりから順に並べる */
export function layoutPlan(steps, startAt, times = {}) {
  let t = startAt;
  return steps.map((s, i) => {
    const from = times?.[i] ?? t;
    t = from + (s.sec || 0) * 1000;
    return { ...s, i, from, to: t, moved: times?.[i] != null };
  });
}

/** 焼き上がり(最後の焼成が終わる時刻。焼成がなければ最後の工程の終わり) */
export const bakedAtPlan = (steps, startAt, times) => { const rows = layoutPlan(steps, startAt, times); return (rows.findLast((r) => r.kind === 'bake') ?? rows.at(-1))?.to ?? startAt; };

/**
 * 工程 i の開始時刻を at に動かす。follow が真なら、後ろの工程もまとめて同じだけ動かす。
 * 偽なら後ろの工程はそのままの時刻に残す(その間は前の工程が延びる、または重なる)
 */
export function moveStep(steps, startAt, times = {}, i, at, follow = true) {
  const rows = layoutPlan(steps, startAt, times);
  const delta = at - rows[i].from;
  const next = { ...times };
  if (i === 0) return { startAt: follow ? startAt + delta : at, times: follow ? shiftAll(times, delta) : pinNext(next, rows, 0) };
  next[i] = at;
  if (follow) { for (const k of Object.keys(next)) if (Number(k) > i) next[k] += delta; } else if (rows[i + 1] && next[i + 1] == null) next[i + 1] = rows[i + 1].from;
  return { startAt, times: next };
}
const shiftAll = (times, d) => Object.fromEntries(Object.entries(times ?? {}).map(([k, v]) => [k, v + d]));
const pinNext = (times, rows, i) => (rows[i + 1] && times[i + 1] == null ? { ...times, [i + 1]: rows[i + 1].from } : times);

/**
 * 予定の注意(Ver.3.2 §08)。[{ i, kind, text }]
 * - order:前の工程が終わる前に始まる(順番の矛盾)
 * - over / under:動かした結果、前の工程(発酵など)の時間が、レシピの最短・最長の幅を外れる
 * - rough:時間が未設定の工程があり、焼き上がりは概算
 */
export function planWarnings(steps, startAt, times = {}) {
  const rows = layoutPlan(steps, startAt, times);
  const out = [];
  const h = (sec) => { const m = Math.round(sec / 60); return m >= 60 ? `${Math.floor(m / 60)}時間${m % 60 ? `${m % 60}分` : ''}` : `${m}分`; };
  rows.forEach((r, i) => {
    if (!i) return;
    const p = rows[i - 1];
    if (r.from < p.to) { out.push({ i, kind: 'order', text: `「${p.name}」が終わる前に「${r.name}」が始まります` }); return; }
    const len = (r.from - p.from) / 1000;                       // 次の工程が始まるまでを、前の工程の長さとみなす
    if (r.moved && p.maxSec && len > p.maxSec) out.push({ i: i - 1, kind: 'over', text: `「${p.name}」が${h(len)}になり、最長の${h(p.maxSec)}を超えます` });
    else if (r.moved && p.minSec && len < p.minSec) out.push({ i: i - 1, kind: 'under', text: `「${p.name}」が${h(len)}になり、最短の${h(p.minSec)}に足りません` });
  });
  if (steps.some((s) => !s.sec)) out.push({ i: null, kind: 'rough', text: '時間が未設定の工程があるため、焼き上がりの時刻は概算です' });
  return out;
}

/**
 * 進行中のセッションのこれからの工程の予定時刻。今の工程の終わり(タイマーがあればその終了時刻)から順に並べる。
 * [{ i, name, from }]。今の工程の次から
 */
export function projectSession(s, now) {
  const cur = s.steps[s.index];
  const t = cur.timer;
  // 予定より延びている工程は、次の工程を今から始める前提で並べる
  let at = Math.max(now, t && t.pausedAt == null ? t.startedAt + t.pausedMs + t.ms : (cur.startedAt ?? now) + (cur.sec || 0) * 1000);
  const out = [];
  for (let i = s.index + 1; i < s.steps.length; i += 1) { out.push({ i, name: s.steps[i].name, kind: s.steps[i].kind, from: at }); at += (s.steps[i].sec || 0) * 1000; }
  return out;
}

// ---- 温度の色。冷蔵は青、室温はバター色、オーブンは焼き色。
// 画面を離れて見ても、いまが「冷やす・待つ・焼く」のどれか色で分かるようにする。
const STOPS = [
  [2, [176, 203, 232]], [14, [200, 221, 232]], [24, [243, 226, 160]], [30, [245, 214, 128]],
  [60, [242, 186, 106]], [180, [233, 146, 80]], [230, [222, 116, 58]], [260, [205, 92, 44]],
];
const NEUTRAL = [222, 219, 210];   // 温度の指定がない工程(生成りの地に合わせた温かい灰色)

export function tempRgb(c) {
  if (c == null) return NEUTRAL;
  if (c <= STOPS[0][0]) return STOPS[0][1];
  for (let i = 1; i < STOPS.length; i++) {
    const [t1, b] = STOPS[i];
    const [t0, a] = STOPS[i - 1];
    if (c <= t1) return a.map((v, k) => Math.round(v + ((b[k] - v) * (c - t0)) / (t1 - t0)));
  }
  return STOPS.at(-1)[1];
}
export const tempColor = (c) => `rgb(${tempRgb(c).join(' ')})`;
