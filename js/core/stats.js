// 製パン記録の集計。

const DAY = 86400000;

/** 直近 n か月の月ごとの回数。記録のない月も 0 で埋める */
export function monthly(bakes, n, now) {
  const base = new Date(now);
  return Array.from({ length: n }, (_, k) => {
    const d = new Date(base.getFullYear(), base.getMonth() - (n - 1 - k), 1);
    const hit = bakes.filter((b) => {
      const x = new Date(b.date);
      return x.getFullYear() === d.getFullYear() && x.getMonth() === d.getMonth();
    });
    return { key: `${d.getFullYear()}-${d.getMonth() + 1}`, year: d.getFullYear(), month: d.getMonth() + 1, count: hit.length, pieces: hit.reduce((a, b) => a + (b.pieces || 0), 0) };
  });
}

const rated = (bakes) => bakes.filter((b) => b.rating > 0);
export const avgRating = (bakes) => {
  const r = rated(bakes);
  return r.length ? r.reduce((a, b) => a + b.rating, 0) / r.length : null;
};

/** パンごとの回数と平均評価(回数の多い順) */
export function byBread(bakes) {
  const m = new Map();
  for (const b of bakes) m.set(b.name, [...(m.get(b.name) ?? []), b]);
  return [...m].map(([name, list]) => ({ name, count: list.length, rating: avgRating(list) }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ja'));
}

/** 工程の種類ごとに「予定と実際の差」の平均(分)。進行モードで記録したものだけが対象 */
export function planVsActual(bakes, kinds) {
  return kinds.map((kind) => {
    const rows = bakes.flatMap((b) => b.steps ?? []).filter((s) => s.kind === kind && s.actualSec != null && s.plannedSec > 0);
    if (!rows.length) return { kind, n: 0, planned: null, actual: null };
    const avg = (f) => rows.reduce((a, r) => a + f(r), 0) / rows.length / 60;
    return { kind, n: rows.length, planned: avg((r) => r.plannedSec), actual: avg((r) => r.actualSec) };
  }).filter((r) => r.n);
}

export const daysSince = (date, now) => Math.floor((new Date(now).setHours(0, 0, 0, 0) - new Date(date).setHours(0, 0, 0, 0)) / DAY);
