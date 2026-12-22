// レシピの版・試作・検証ノート・CURRENT BEST の履歴(Ver.3.1)。画面から使うデータの操作をまとめる。
//
// 大事な約束(docs/review/v3.1-research/data-model.md):
//  - CURRENT BEST はレシピの bestId が正。レシピの材料・工程・個数は、BEST の版の写し(古い画面がそのまま読めるように)
//  - 製パン記録がある版の配合・工程は書き換えない。変えるときは新しい版にする
//  - 評価や新しさで BEST を自動では変えない。変えるのは利用者の操作だけ
import * as db from './db.js';
import * as V from '../core/versions.js';

const now = () => Date.now();
/** サンプルのレシピに付く研究データは、サンプルとして扱う(サンプルを消すとまとめて消える・同期しない) */
const save = (store, row) => db.put(store, row, { keepSample: !!row.sample });
const sampleOf = (r) => (r?.sample ? { sample: true } : {});

/* ------------------------------------------------ 読む */
export const version = (id) => (id ? db.get('versions', id) : undefined);
/** レシピの版(新しい順)。archived: 保管した版も含めるか */
/** レシピごとの版(新しい順)。版が変わったときだけ作り直す(Ver.3.2 性能) */
const versionIndex = db.memo(['versions'], () => {
  const m = new Map();
  for (const v of db.all('versions')) { const l = m.get(v.recipeId); if (l) l.push(v); else m.set(v.recipeId, [v]); }
  for (const l of m.values()) l.sort(V.byNewest);
  return m;
});
export const versionsOf = (rid, { archived = true } = {}) => (versionIndex().get(rid) ?? []).filter((v) => archived || v.status !== 'archived');
export const bestOf = (r) => version(r?.bestId) ?? null;

/** 製パン記録が、どの版で焼いたものか(分からなければ null) */
export function versionIdOfBake(b) {
  if (b.versionId) return b.versionId;
  if (b.recipeVersion == null || !b.recipeId) return null;
  const v = version(V.firstVersionId(b.recipeId));
  return v && v.legacy === b.recipeVersion ? v.id : null;
}
/** レシピごと・版ごとの製パン記録(新しい順)。記録か版が変わったときだけ作り直す */
const bakeIndex = db.memo(['bakes', 'versions'], () => {
  const byR = new Map(), byV = new Map();
  const add = (m, k, b) => { const l = m.get(k); if (l) l.push(b); else m.set(k, [b]); };
  for (const b of [...db.all('bakes')].sort((a, z) => (z.date ?? 0) - (a.date ?? 0))) {
    if (b.recipeId) add(byR, b.recipeId, b);
    const v = versionIdOfBake(b);
    if (v) add(byV, v, b);
  }
  return { byR, byV };
});
export const bakesOfRecipe = (rid) => [...(bakeIndex().byR.get(rid) ?? [])];
export const bakesOfVersion = (vid) => [...(bakeIndex().byV.get(vid) ?? [])];
export const statusOf = (v, r = db.get('recipes', v.recipeId)) => V.statusOf(v, { bestId: r?.bestId, baked: bakesOfVersion(v.id).length });

/** いちばん新しく作った試作(BEST・保管を除く) */
export const latestTrial = (rid) => versionsOf(rid, { archived: false }).filter((v) => v.id !== db.get('recipes', rid)?.bestId).sort((a, z) => (z.createdAt ?? 0) - (a.createdAt ?? 0))[0] ?? null;

/**
 * レシピに版の中身を重ねたもの。計量・製パン開始・予定・材料の一覧はこれを使う。
 * vid を省くと CURRENT BEST
 */
export function resolve(r, vid) {
  if (!r) return r;
  const best = bestOf(r);
  const v = vid && vid !== r.bestId ? version(vid) : null;
  const src = v ?? best;
  return { ...r, ...(src ? V.contentOf(src) : {}), versionId: src?.id ?? null, versionLabel: src?.label ?? null, isBest: !v };
}
/** 予定の版。版を指定せずに登録した古い予定は、移行で作った最初の版(BEST を変えても予定は変わらない) */
export function planVersionId(p) {
  if (p.versionId) return p.versionId;
  const first = version(V.firstVersionId(p.recipeId));
  return first?.id ?? db.get('recipes', p.recipeId)?.bestId ?? null;
}
export const resolvePlan = (p) => resolve(db.get('recipes', p.recipeId), planVersionId(p));

/** 版ごとの数字(研究タブ・比較で使う) */
export function versionFacts(v) {
  const bakes = bakesOfVersion(v.id);
  return { ...V.metrics(v), bakes, rating: V.avgRating(bakes) };
}

/* ------------------------------------------------ 書く */
/** 試作を作る。ベースの配合・工程を写す(ベースは変えない) */
export async function createTrial(rid, baseId, { label, research = null } = {}) {
  const r = db.get('recipes', rid);
  const base = version(baseId) ?? bestOf(r);
  const v = {
    id: db.uid(), recipeId: rid, label: (label ?? '').trim() || V.nextLabel(versionsOf(rid), base), parentId: base?.id ?? null,
    status: 'draft', research, ...V.contentOf(base ?? r), createdAt: now(), ...sampleOf(r),
  };
  return save('versions', v);
}

/** 版の中身(配合・工程・個数・製法)を変えられるか。製パン記録がある版は変えない */
export const editable = (v) => bakesOfVersion(v.id).length === 0;

/** 版の中身を保存する。BEST の版なら、レシピの写しも合わせる */
export async function saveContent(vid, content) {
  const v = version(vid);
  if (!editable(v)) throw new Error('製パン記録がある版は書き換えられません。新しい版として保存してください');
  const next = await save('versions', { ...v, ...V.contentOf(content) });
  const r = db.get('recipes', v.recipeId);
  if (r?.bestId === vid) await save('recipes', { ...r, ...V.contentOf(next) });
  return next;
}

/** 版の名前・状態・検証のテーマなど(製パンの条件に関わらないもの)を変える */
export const patchVersion = (vid, p) => save('versions', { ...version(vid), ...p });

/**
 * CURRENT BEST を変える。利用者の操作でだけ呼ぶ。
 * レシピの bestId と写しを同じ 1 行で変えるので、端末の間で食い違わない。変更の履歴も残す
 */
export async function setBest(rid, vid, reason = '') {
  const r = db.get('recipes', rid), v = version(vid);
  if (!r || !v || r.bestId === vid) return null;
  if (v.status === 'archived' || v.status === 'draft') await save('versions', { ...v, status: 'ready' });
  await save('bestlog', { id: db.uid(), recipeId: rid, from: r.bestId ?? null, to: vid, fromLabel: version(r.bestId)?.label ?? null, toLabel: v.label, reason: reason.trim(), at: now(), ...sampleOf(r) });
  return save('recipes', { ...r, ...V.contentOf(v), bestId: vid });
}
export const bestLog = (rid) => db.all('bestlog').filter((x) => x.recipeId === rid).sort((a, z) => z.at - a.at);

/** 版を消す(製パン記録がなく、BEST でも、ほかの版のベースでもない下書きだけ) */
export function removable(v) {
  const r = db.get('recipes', v.recipeId);
  return r?.bestId !== v.id && editable(v) && !db.all('versions').some((x) => x.parentId === v.id);
}

/* ------------------------------------------------ 検証ノート */
export const notesOf = (rid) => db.all('notes').filter((n) => n.recipeId === rid).sort((a, z) => (z.updatedAt ?? 0) - (a.updatedAt ?? 0));
export const saveNote = (n) => save('notes', { createdAt: now(), ...sampleOf(db.get('recipes', n.recipeId)), ...n });
/** 検証のカテゴリー(初期値 + 利用者が足したもの) */
export const researchCats = () => [...new Set([...V.RESEARCH_CATS, ...(db.setting('researchCats', []) ?? [])])];

/* ------------------------------------------------ 移行 */
/**
 * 既存のレシピを「レシピ + 最初の版(= CURRENT BEST)」にする。起動のたびと、同期で受け取ったあとに呼ぶ。
 * - 版の行は同期に載せる(id は固定なので、複数の端末で移行しても重ならない)
 * - レシピに bestId を足す書き込みは、この端末の中だけ(更新時刻を変えない。どの端末でも同じ結果になる)
 * - 製パン記録・予定・製パン中のデータは書き換えない
 */
export async function migrate() {
  const raw = (s) => [...db.all(s), ...db.tombstones(s)];
  const plan = V.planMigration({ recipes: db.all('recipes'), versions: raw('versions') });
  if (plan.versions.length) await db.putMany(plan.versions.map((row) => ({ store: 'versions', row })), 'local');
  if (plan.recipes.length) await db.putMany(plan.recipes.map((row) => ({ store: 'recipes', row })), 'migrate');
  const adopted = await adopt();
  const fixed = await repair();
  return { versions: plan.versions.length, recipes: plan.recipes.length, fixed, adopted };
}

/**
 * サンプルのレシピを利用者が直して自分のデータにしたら、その版・ノート・BEST の履歴も自分のデータにする
 * (サンプルの印が残っていると、同期されず、「サンプルを消す」で版だけが消えてしまうため)
 */
async function adopt() {
  const mine = new Set(db.all('recipes').filter((r) => !r.sample).map((r) => r.id));
  const items = ['versions', 'notes', 'bestlog'].flatMap((store) => db.all(store).filter((x) => x.sample && mine.has(x.recipeId))
    .map(({ sample, ...row }) => ({ store, row: { ...row, updatedAt: Date.now() } })));
  if (items.length) await db.putMany(items, 'local');
  return items.length;
}

/**
 * レシピの写しと BEST の版の中身が食い違っていたら直す(古いアプリで編集されたときなど)。
 * レシピのほうが新しければ、その内容を新しい版として残す(BEST は変えない。何も消さない)
 */
async function repair() {
  const out = [];
  for (const r of db.all('recipes')) {
    const v = bestOf(r);
    if (!v || !V.hasChanges(v, r)) continue;
    if ((r.updatedAt ?? 0) > (v.updatedAt ?? 0)) {
      const label = V.nextLabel(versionsOf(r.id), v);
      await save('versions', { id: db.uid(), recipeId: r.id, label, parentId: v.id, status: 'ready', research: { title: 'ほかの端末で編集された内容', cats: [], memo: '以前のアプリでレシピを編集した内容を、新しい版として残しました。' }, ...V.contentOf(r), createdAt: now(), ...sampleOf(r) });
      out.push(`${r.name}:${label}`);
    }
    await db.putMany([{ store: 'recipes', row: { ...r, ...V.contentOf(v) } }], 'migrate');
  }
  return out;
}
