// 製パンの計算。画面やデータベースに依存しない純粋関数だけを置く。

/** 材料の役割。加水率や粉量の集計はこの役割で決まる */
export const ROLES = {
  flour: '粉',
  liquid: '水分',
  salt: '塩',
  yeast: '酵母',
  sugar: '糖',
  fat: '油脂',
  filling: '具材',
  other: 'その他',
};

const sum = (list, f) => list.reduce((a, x) => a + (Number(f(x)) || 0), 0);

export const flourTotal = (ings) => sum(ings.filter((i) => i.role === 'flour'), (i) => i.g);

/** 水分の合計。牛乳などは waterPct(水分の割合 %)で換算する */
export const waterTotal = (ings) =>
  sum(ings.filter((i) => i.role === 'liquid'), (i) => (i.g * (i.waterPct ?? 100)) / 100);

/** 加水率 %(粉がなければ null) */
export function hydration(ings) {
  const f = flourTotal(ings);
  return f > 0 ? (waterTotal(ings) / f) * 100 : null;
}

/** 具材(焼く前に包む・のせるもの)を除いた生地の重量。前種の参照(全量)は、前種の材料として数え済みなので足さない */
export const doughTotal = (ings) => sum(ings.filter((i) => i.role !== 'filling' && i.role !== REF), (i) => i.g);

/* ---- 材料グループと前種(Ver.3.2)
 * 材料に group(グループ名。自由)を付けられる。付けなければ今までどおりの 1 つの表。
 * 前種を本生地に入れる行は { role: 'pre', ref: '<前種のグループ名>', g: null }。重さを持たないので二重に数えない */
export const REF = 'pre';
export const isRef = (i) => i.role === REF;

/** グループ名を、最初に出てきた順に並べる(グループのないレシピは空) */
export const groupsOf = (ings) => [...new Set(ings.map((i) => i.group).filter(Boolean))];

/** 前種の参照(全量)の重さ = そのグループの材料の合計(具材を除く) */
export const refWeight = (ings, row) => sum(ings.filter((i) => i.group === row.ref && i.role !== 'filling' && !isRef(i)), (i) => i.g);

/** 表示や計量で使う重さ(参照は前種の全量) */
export const weightOf = (ings, i) => (isRef(i) ? refWeight(ings, i) : i.g);

/** 工程で使う材料(材料の id の並び)を、今の分量の行で返す */
export const usesOf = (ings, ids) => (ids?.length ? ings.filter((i) => i.id && ids.includes(i.id)) : []);

/**
 * レシピ全体の数値。前種に入っている粉・水・イーストも含める。
 * pre:本生地から参照されている前種ごとの数値。preFlourPct:前発酵粉の比率(前種がなければ null)
 */
export function summary(ings) {
  const flour = flourTotal(ings), water = waterTotal(ings);
  const pct = (g) => (flour > 0 ? (g / flour) * 100 : null);
  const refs = [...new Set(ings.filter(isRef).map((i) => i.ref))];
  const pre = refs.map((name) => {
    const list = ings.filter((i) => i.group === name && !isRef(i));
    const f = flourTotal(list), w = waterTotal(list);
    return { name, flour: f, water: w, hydration: f > 0 ? (w / f) * 100 : null, g: refWeight(ings, { ref: name }) };
  });
  return {
    flour, water, hydration: hydration(ings), dough: doughTotal(ings),
    salt: pct(sum(ings.filter((i) => i.role === 'salt'), (i) => i.g)),
    yeast: pct(sum(ings.filter((i) => i.role === 'yeast'), (i) => i.g)),
    pre, preFlourPct: pre.length ? pct(pre.reduce((a, p) => a + p.flour, 0)) : null,
  };
}

export const bakersPct = (g, flour) => (flour > 0 ? (g / flour) * 100 : null);

/** 材料の重さを一律に factor 倍する。元の配列は変更しない */
export const scaleIngredients = (ings, factor) => ings.map((i) => ({ ...i, g: i.g == null ? i.g : i.g * factor }));

export const factorByPieces = (recipe, pieces) => (recipe.pieces > 0 ? pieces / recipe.pieces : 1);
export const factorByFlour = (recipe, flourG) => {
  const f = flourTotal(recipe.ingredients);
  return f > 0 ? flourG / f : 1;
};

/**
 * 個数 × 1個あたりの生地量から、ベーカーズパーセントで粉量を逆算する。
 * rows: [{ name, role, pct }](粉の pct の合計は 100 を想定)
 */
export function fromDoughWeight({ pieces, perPiece, lossPct = 0, rows }) {
  const totalPct = sum(rows.filter((r) => r.role !== 'filling'), (r) => r.pct);
  const need = pieces * perPiece * (1 + lossPct / 100);
  const flour = totalPct > 0 ? need / (totalPct / 100) : 0;
  return { flour, total: need, rows: rows.map((r) => ({ ...r, g: (flour * r.pct) / 100 })) };
}

/** 目標の捏ね上げ温度から仕込み水の温度を求める(3 要素の式) */
export const waterTemp = ({ target, room, flour, friction }) => target * 3 - room - flour - friction;

/** インスタントドライを 1 としたときの重量比 */
export const YEAST = {
  instant: { label: 'インスタントドライ', ratio: 1 },
  active: { label: 'アクティブドライ', ratio: 1.25 },
  fresh: { label: '生イースト', ratio: 3 },
};
export const convertYeast = (g, from, to) => (g / YEAST[from].ratio) * YEAST[to].ratio;

const trim = (n, d) => String(Number(n.toFixed(d)));

/** 材料の重量表示。キッチンスケールで量れる桁にそろえる */
export function fmtG(g) {
  if (g == null || !Number.isFinite(g)) return '–';
  const a = Math.abs(g);
  if (a < 1) return trim(g, 2);
  if (a < 100) return trim(g, 1);
  return trim(g, 0);
}
/** 合計の表示。端数が意味を持つので小数 1 桁まで残す */
export const fmtTotal = (g) => (g == null || !Number.isFinite(g) ? '–' : trim(g, 1));
export const fmtPct = (p) => (p == null || !Number.isFinite(p) ? '–' : trim(p, p < 10 ? 2 : 1));

/** 秒 → 「2時間30分」 */
export function fmtDuration(sec) {
  const m = Math.round(sec / 60);
  if (m < 60) return `${m}分`;
  const h = Math.floor(m / 60);
  return m % 60 ? `${h}時間${m % 60}分` : `${h}時間`;
}

export const totalSeconds = (steps) => sum(steps, (s) => s.sec);
