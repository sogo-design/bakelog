// レシピの版(試作)を扱う純粋関数(Ver.3.1)。画面やデータベースに依存しない。
//
// 大事な約束:
//  - 版の表示名(Ver.1.3、高加水テストなど)と固有 ID は別。ID は表示名から作らない。
//  - CURRENT BEST はレシピの bestId が正。版の status には持たない(2 か所で食い違わないように)。
//  - 完成個数だけを変えて重さが比例して変わったものは「配合の変更」と呼ばない(ベーカーズ% で比べる)。
import { flourTotal, hydration, doughTotal } from './calc.js';

/** 版の状態(CURRENT BEST は別に持つ) */
export const STATUS = {
  draft: { en: 'DRAFT', ja: '下書き' },
  untested: { en: 'UNTESTED', ja: '未製パン' },
  tested: { en: 'TESTED', ja: '製パン済み' },
  archived: { en: 'ARCHIVED', ja: '保管' },
};

/** 検証のカテゴリー(初期値。利用者が足せる) */
export const RESEARCH_CATS = ['粉・配合', '加水率', '酵母', '副材料', 'ミキシング', '発酵', 'パンチ', '成形', 'クープ', '焼成', '設備', '保存', 'リベイク', 'その他'];

/** 検証ノートの状態。判断するのは利用者(回数が増えても自動では変えない) */
export const NOTE_STATUS = {
  hypothesis: { en: 'HYPOTHESIS', ja: '仮説' },
  testing: { en: 'TESTING', ja: '検証中' },
  observed: { en: 'OBSERVED', ja: '一度確認' },
  repeated: { en: 'REPEATED', ja: '複数回確認' },
  adopted: { en: 'ADOPTED', ja: '採用' },
  rejected: { en: 'REJECTED', ja: '不採用' },
  revisit: { en: 'REVISIT', ja: '再検証したい' },
};


/** 'Ver.1.3' → [1, 3]。数字の形でない名前(高加水テストなど)は null */
export function parseLabel(label) {
  const m = /^\s*Ver\.?\s*(\d+)(?:\.(\d+))?\s*$/i.exec(String(label ?? ''));
  return m ? [Number(m[1]), Number(m[2] ?? 0)] : null;
}

/**
 * 次の版の名前を提案する。ベースと同じ大きい番号のうち、使われていない次の番号。
 * 例:Ver.1.0〜1.5 があり、ベースが Ver.1.3 → Ver.1.6
 */
export function nextLabel(versions, base = null) {
  const used = new Set(versions.map((v) => String(v.label).trim()));
  const nums = versions.map((v) => parseLabel(v.label)).filter(Boolean);
  const major = parseLabel(base?.label)?.[0] ?? (nums.length ? Math.max(...nums.map((n) => n[0])) : 1);
  let minor = Math.max(-1, ...nums.filter((n) => n[0] === major).map((n) => n[1])) + 1;
  while (used.has(`Ver.${major}.${minor}`)) minor += 1;
  return `Ver.${major}.${minor}`;
}

/** 版を並べる順(新しい順)。番号の形ならその大小、そうでなければ作った日時 */
export function byNewest(a, b) {
  const x = parseLabel(a.label), y = parseLabel(b.label);
  if (x && y && (x[0] !== y[0] || x[1] !== y[1])) return y[0] - x[0] || y[1] - x[1];
  return (b.createdAt ?? 0) - (a.createdAt ?? 0);
}

/* ------------------------------------------------ 数値のまとめ */
const COLD = 10;   // ℃ 以下の発酵を「冷蔵発酵」とみなす

/** 版(または記録)の要点。比較や研究ダッシュボードで使う */
export function metrics(v) {
  const ings = v.ingredients ?? [];
  const steps = v.steps ?? [];
  const ferments = steps.filter((s) => s.kind === 'ferment' || s.kind === 'proof');
  const bake = steps.filter((s) => s.kind === 'bake');
  const sec = (s) => s.sec ?? s.plannedSec ?? 0;
  return {
    hydration: hydration(ings),
    flour: flourTotal(ings),
    dough: doughTotal(ings),
    pieces: v.pieces ?? null,
    cold: ferments.filter((s) => s.temp != null && s.temp <= COLD).reduce((a, s) => a + sec(s), 0) || null,
    ferment: ferments.filter((s) => !(s.temp != null && s.temp <= COLD)).reduce((a, s) => a + sec(s), 0) || null,
    bakeTemp: bake.find((s) => s.temp != null)?.temp ?? null,
    bakeSec: bake.reduce((a, s) => a + sec(s), 0) || null,
    total: steps.reduce((a, s) => a + sec(s), 0),
  };
}

/* ------------------------------------------------ 変更点の抽出 */
const PCT_EPS = 0.05;          // ベーカーズ% の差がこれ以下なら同じ配合
const G_EPS = 0.05;

/** 同じ名前の材料が複数あっても対応がとれるよう、名前と出てきた順番で鍵を作る */
function keyed(list, keyOf) {
  const seen = new Map();
  return list.map((x) => { const k = keyOf(x); const n = seen.get(k) ?? 0; seen.set(k, n + 1); return [`${k}#${n}`, x]; });
}
const pctOf = (g, flour) => (flour > 0 ? (g / flour) * 100 : null);

/**
 * 材料の違い。type は same / changed / added / removed。
 * 配合が変わったかはベーカーズ% で判断し、重さだけの違い(分量の変更)は scaled として区別する
 */
export function diffIngredients(a = [], b = []) {
  // 前種の参照(全量)は重さを持たないので比べない(前種の材料の行で比べる)。グループが違えば別の材料とする
  a = a.filter((i) => i.role !== 'pre'); b = b.filter((i) => i.role !== 'pre');
  const fa = flourTotal(a), fb = flourTotal(b);
  const keyOf = (i) => `${i.group ?? ''}|${i.name.trim()}`;
  const ka = keyed(a, keyOf), kb = new Map(keyed(b, keyOf));
  const label = (i) => (i.group ? `${i.name}(${i.group})` : i.name);
  const rows = [];
  for (const [k, x] of ka) {
    const y = kb.get(k);
    const pa = pctOf(x.g, fa);
    if (!y) { rows.push({ name: label(x), role: x.role, a: { g: x.g, pct: pa }, b: null, type: 'removed' }); continue; }
    kb.delete(k);
    const pb = pctOf(y.g, fb);
    const pctChanged = pa != null && pb != null ? Math.abs(pa - pb) > PCT_EPS : Math.abs(x.g - y.g) > G_EPS;
    const gChanged = Math.abs(x.g - y.g) > G_EPS;
    const roleChanged = x.role !== y.role;
    rows.push({ name: label(y), role: y.role, a: { g: x.g, pct: pa }, b: { g: y.g, pct: pb }, type: pctChanged || roleChanged ? 'changed' : 'same', scaled: !pctChanged && gChanged });
  }
  for (const [, y] of kb) rows.push({ name: label(y), role: y.role, a: null, b: { g: y.g, pct: pctOf(y.g, fb) }, type: 'added' });
  return rows;
}

/** 配合は同じで、量(個数・粉の量)だけが違うか */
export function scaleOnly(a = [], b = []) {
  const rows = diffIngredients(a, b);
  return rows.length > 0 && rows.every((r) => r.type === 'same') && rows.some((r) => r.scaled);
}

/** 工程の詳細(Ver.3.2)。どれかが違えば工程の変更とする */
const DETAIL = ['tempTo', 'minSec', 'maxSec', 'todo', 'uses', 'caution', 'cue', 'photoId'];
/** 空の値(未入力・空の文字・空の並び)は「なし」として比べる */
const blankToNull = (v) => (v == null || v === '' || (Array.isArray(v) && !v.length) ? null : v);

/** 最長共通部分列で工程を対応づける(種類と名前が同じものを同じ工程とみなす) */
function align(a, b, key) {
  const n = a.length, m = b.length;
  const t = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i -= 1) for (let j = m - 1; j >= 0; j -= 1) t[i][j] = key(a[i]) === key(b[j]) ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
  const pairs = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (key(a[i]) === key(b[j])) { pairs.push([i, j]); i += 1; j += 1; } else if (t[i + 1][j] >= t[i][j + 1]) { pairs.push([i, null]); i += 1; } else { pairs.push([null, j]); j += 1; }
  }
  for (; i < n; i += 1) pairs.push([i, null]);
  for (; j < m; j += 1) pairs.push([null, j]);
  return pairs;
}

/**
 * 工程の違い。type は same / changed / added / removed / moved。
 * changed のときは fields に変わった項目('sec' | 'temp' | 'note' | 'detail')を入れる。
 * detail は Ver.3.2 の工程の詳細(温度の上限・時間の幅・手順・使う材料・注意・完了の目安・参考写真)
 */
export function diffSteps(a = [], b = []) {
  const key = (s) => `${s.kind}|${s.name.trim()}`;
  const sec = (s) => s.sec ?? s.plannedSec ?? 0;
  const rows = align(a, b, key).map(([i, j]) => {
    const x = i == null ? null : a[i], y = j == null ? null : b[j];
    if (!x) return { name: y.name, kind: y.kind, a: null, b: y, type: 'added' };
    if (!y) return { name: x.name, kind: x.kind, a: x, b: null, type: 'removed' };
    const fields = [];
    if (sec(x) !== sec(y)) fields.push('sec');
    if ((x.temp ?? null) !== (y.temp ?? null)) fields.push('temp');
    if ((x.note ?? '').trim() !== (y.note ?? '').trim()) fields.push('note');
    if (DETAIL.some((k) => JSON.stringify(blankToNull(x[k])) !== JSON.stringify(blankToNull(y[k])))) fields.push('detail');
    return { name: y.name, kind: y.kind, a: x, b: y, type: fields.length ? 'changed' : 'same', fields };
  });
  // 消えた工程と足された工程が同じものなら「順番の入れ替え」とする
  for (const r of rows) {
    if (r.type !== 'removed') continue;
    const twin = rows.find((x) => x.type === 'added' && key(x.b) === key(r.a));
    if (twin) { r.type = 'moved'; twin.type = 'moved'; }
  }
  return rows;
}

const min = (s) => { const m = Math.round(s / 60); return m >= 60 ? `${Math.floor(m / 60)}時間${m % 60 ? `${m % 60}分` : ''}` : `${m}分`; };
const g = (x) => (Math.abs(x) < 10 ? String(Number(x.toFixed(1))) : String(Math.round(x)));

/**
 * 変更点の短い要約(版の履歴に出す)。多いときは先頭から limit 件
 * 例:['加水率 72% → 75%', '水 216g → 225g', '一次発酵 60分 → 90分']
 */
export function summarize(base, next, limit = 4) {
  if (!base) return [];
  const out = [];
  const ha = hydration(base.ingredients ?? []), hb = hydration(next.ingredients ?? []);
  if (ha != null && hb != null && Math.abs(ha - hb) >= 0.5) out.push(`加水率 ${Math.round(ha)}% → ${Math.round(hb)}%`);
  for (const r of diffIngredients(base.ingredients, next.ingredients)) {
    if (r.type === 'changed') out.push(`${r.name} ${g(r.a.g)}g → ${g(r.b.g)}g`);
    if (r.type === 'added') out.push(`${r.name}を追加`);
    if (r.type === 'removed') out.push(`${r.name}をなくす`);
  }
  for (const r of diffSteps(base.steps, next.steps)) {
    if (r.type === 'changed' && r.fields.includes('sec')) out.push(`${r.name} ${min(r.a.sec ?? 0)} → ${min(r.b.sec ?? 0)}`);
    if (r.type === 'changed' && r.fields.includes('temp')) out.push(`${r.name} ${r.a.temp ?? '–'}℃ → ${r.b.temp ?? '–'}℃`);
    if (r.type === 'added') out.push(`工程「${r.name}」を追加`);
    if (r.type === 'removed') out.push(`工程「${r.name}」をなくす`);
    if (r.type === 'moved' && r.a) out.push(`工程「${r.name}」の順番`);
  }
  if (!out.length && scaleOnly(base.ingredients, next.ingredients)) out.push('分量のみ変更(配合は同じ)');
  if ((base.pieces ?? null) !== (next.pieces ?? null) && base.pieces && next.pieces) out.push(`完成個数 ${base.pieces}個 → ${next.pieces}個`);
  return out.slice(0, limit);
}

/** 変更があるか(試作を保存する前の確認) */
export const hasChanges = (base, next) => diffIngredients(base.ingredients, next.ingredients).some((r) => r.type !== 'same' || r.scaled)
  || diffSteps(base.steps, next.steps).some((r) => r.type !== 'same') || (base.pieces ?? null) !== (next.pieces ?? null);

/* ------------------------------------------------ 評価 */
/** 評価の平均。未評価(0・null・undefined)は数に入れない。n も返す */
export function avgRating(list, pick = (x) => x.rating) {
  const v = list.map(pick).filter((x) => typeof x === 'number' && x > 0);
  return { avg: v.length ? v.reduce((a, x) => a + x, 0) / v.length : null, n: v.length, max: v.length ? Math.max(...v) : null, min: v.length ? Math.min(...v) : null };
}

/** 評価の段階(0.5 刻み)。同じ星をもう一度押すと 0.5 下げ、もう一度で未評価に戻す */
export function stepRating(current, star) {
  if (current === star) return star - 0.5;
  if (current === star - 0.5) return 0;
  return star;
}

/* ------------------------------------------------ 版の状態(表示用) */
/**
 * 表示する状態。CURRENT BEST はレシピの bestId だけで決め、版のデータには持たない。
 * 製パン記録があれば TESTED(保管していなければ)
 */
export function statusOf(v, { bestId, baked = 0 } = {}) {
  if (v.id === bestId) return 'best';
  if (v.status === 'archived') return 'archived';
  if (baked > 0) return 'tested';
  return v.status === 'ready' ? 'untested' : 'draft';
}
export const STATUS_VIEW = {
  best: { en: 'CURRENT BEST', ja: 'いまの基本レシピ' },
  tested: { en: 'TESTED', ja: '製パン済み' },
  untested: { en: 'UNTESTED', ja: '配合確定・未製パン' },
  draft: { en: 'DRAFT', ja: '下書き' },
  archived: { en: 'ARCHIVED', ja: '保管' },
};

/* ------------------------------------------------ 評価項目 */
/** 評価項目の初期値。id は固定(項目を外しても、過去の評価は id で残る) */
export const RATING_SETS = {
  common: [['taste', '味'], ['aroma', '香り'], ['look', '見た目'], ['texture', '食感'], ['work', '作業性'], ['repro', '再現性']],
  hard: [['crust', 'クラスト'], ['crumb', 'クラム'], ['holes', '気泡'], ['coupe', 'クープ'], ['bite', '歯切れ'], ['chewy', 'もちもち感'], ['color', '焼き色'], ['bottom', '底面の焼き上がり']],
  soft: [['moist', 'しっとり感'], ['fluffy', 'ふんわり感'], ['melt', '口溶け'], ['volume', 'ボリューム'], ['fine', 'きめの細かさ'], ['nextday', '翌日の食感']],
  savory: [['balance', '具材とのバランス'], ['amount', '具材の量'], ['match', '生地との相性'], ['shape', '成形'], ['eat', '食べやすさ']],
  storage: [['prefreeze', '冷凍前の品質'], ['thawed', '解凍後の品質'], ['reheat', 'リベイク後の品質'], ['day2', '翌日の食感'], ['change', '保存による変化']],
};
export const RATING_GROUPS = { common: '共通', hard: 'ハード系', soft: 'ソフト系・食パン', savory: '惣菜パン', storage: '保存後', custom: 'このレシピだけ' };

/** レシピの分類(tags)から、初期の評価項目を決める */
export function defaultRatingItems(tags = []) {
  const t = tags.join(' ');
  const groups = ['common', ...(/ハード|フランス|カンパーニュ|バゲット/.test(t) ? ['hard'] : []), ...(/ソフト|食パン|ブリオッシュ/.test(t) ? ['soft'] : []), ...(/惣菜|調理/.test(t) ? ['savory'] : []), 'storage'];
  return groups.flatMap((g) => RATING_SETS[g].map(([id, label]) => ({ id, label, group: g, on: true })));
}
/** レシピの評価項目(設定があればそれ、なければ初期値) */
export const ratingItemsOf = (recipe) => recipe?.ratingItems ?? defaultRatingItems(recipe?.tags);

/* ------------------------------------------------ 既存データの移行 */
/** 既存レシピの Ver.1.0 の id。どの端末で移行しても同じ id になる(重複を作らない) */
export const firstVersionId = (recipeId) => `${recipeId}_v1`;
const CONTENT = ['pieces', 'ingredients', 'steps', 'method'];
export const contentOf = (x) => Object.fromEntries(CONTENT.map((k) => [k, structuredClone(x[k] ?? (k === 'pieces' ? 1 : k === 'method' ? '' : []))]));

/**
 * 移行の計画を作る(純粋関数。書き込みはしない)。
 * - 版を持たないレシピごとに、いまの配合・工程を写した最初の版を作る(id は firstVersionId で固定)
 * - レシピには bestId を足すだけで、ほかの項目は変えない
 * - 製パン記録・予定・製パン中のデータは書き換えない(どの版で焼いたかは legacyVersionOf で読むときに決める)
 * 何度実行しても、同じ結果になる(すでに版があれば作らない)
 */
export function planMigration({ recipes, versions }) {
  const have = new Set(versions.map((v) => v.id));
  const out = { versions: [], recipes: [] };
  for (const r of recipes) {
    if (r.deleted || r.bestId) continue;
    const id = firstVersionId(r.id);
    if (!have.has(id)) {
      const legacy = r.version ?? 1;
      out.versions.push({
        id, recipeId: r.id, label: `Ver.${legacy}.0`, parentId: null, status: 'ready', research: null, legacy,
        ...contentOf(r), createdAt: r.createdAt ?? r.updatedAt ?? 0, updatedAt: r.updatedAt ?? 0,
        ...(r.sample ? { sample: true } : {}),
      });
    }
    out.recipes.push({ ...r, bestId: id });
  }
  return out;
}

/**
 * 移行前の製パン記録が、どの版で焼いたものか。
 * 旧版の番号(recipeVersion)が、移行したときのレシピの番号と同じなら、そのとき作った版。
 * それ以外(古い番号・番号なし)は、当時の配合が分からないので null(「使用した版は不明」)
 */
export function legacyVersionOf(bake, versions) {
  if (bake.versionId) return bake.versionId;
  if (bake.recipeVersion == null || !bake.recipeId) return null;
  const v = versions.find((x) => x.id === firstVersionId(bake.recipeId));
  return v && v.legacy === bake.recipeVersion ? v.id : null;
}
