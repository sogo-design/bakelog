// 写真の取り込み(圧縮)・表示・並べ替え。
import * as db from './db.js';

export const PHOTO_KINDS = { finish: '完成', crumb: '断面', process: '途中' };

const FULL = 1800;   // 長辺 px。スマホの 3 倍密度で全画面にしても荒れず、1 枚 300〜500KB に収まる
const THUMB = 640;

async function decode(file) {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {                                                  // createImageBitmap が扱えない形式(iOS の HEIC など)
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
  }
}

async function resize(src, max, quality) {
  const w = src.naturalWidth ?? src.width;
  const h = src.naturalHeight ?? src.height;
  const k = Math.min(1, max / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.round(w * k);
  c.height = Math.round(h * k);
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, 0, 0, c.width, c.height);
  const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', quality));
  if (!blob) throw new Error('この写真は読み込めませんでした');
  return { blob, w: c.width, h: c.height };
}

/** ファイルを圧縮して保存する。link は { bakeId, recipeId, sessionId } */
export async function addFiles(files, { kind = 'finish', ...link } = {}) {
  const added = [];
  let order = Math.max(-1, ...db.all('photos').filter((p) => link.bakeId && p.bakeId === link.bakeId).map((p) => p.order ?? 0));
  for (const file of files) {
    if (file.type && !file.type.startsWith('image/')) continue;
    const src = await decode(file);
    const full = await resize(src, FULL, 0.84);
    const thumb = await resize(src, THUMB, 0.8);
    src.close?.();
    const id = db.uid();
    await db.putBlob({ id, full: full.blob, thumb: thumb.blob });
    added.push(await db.put('photos', { id, kind, w: full.w, h: full.h, takenAt: file.lastModified || Date.now(), order: ++order, main: false, caption: '', ...link }));
  }
  return added;
}

export async function removePhoto(id) {
  await db.del('photos', id);
  await db.delBlob(id).catch(() => {});
}

const byOrder = (a, b) => (b.main ? 1 : 0) - (a.main ? 1 : 0) || (a.order ?? 0) - (b.order ?? 0) || a.takenAt - b.takenAt;
/** 記録ごとの写真の索引(写真が変わったときだけ作り直す) */
const byBake = db.memo(['photos'], () => {
  const m = new Map();
  for (const p of db.all('photos')) if (p.bakeId) { const l = m.get(p.bakeId); if (l) l.push(p); else m.set(p.bakeId, [p]); }
  for (const l of m.values()) l.sort(byOrder);
  return m;
});
export const photosOfBake = (bakeId) => [...(byBake().get(bakeId) ?? [])];
export const photosOfSession = (sid) => db.all('photos').filter((p) => p.sessionId === sid).sort((a, b) => a.takenAt - b.takenAt);

/** 記録の代表写真。メインに選んだもの → 完成写真 → 断面 の順 */
export function coverOfBake(bakeId) {
  const list = photosOfBake(bakeId);
  return list.find((p) => p.main) ?? list.find((p) => p.kind === 'finish') ?? list.find((p) => p.kind === 'crumb') ?? list[0];
}
export function coverOfRecipe(recipe) {
  if (!recipe) return undefined;
  const own = recipe.photoId && db.get('photos', recipe.photoId);
  if (own) return own;
  for (const b of bakesByRecipe().get(recipe.id) ?? []) { const c = coverOfBake(b.id); if (c) return c; }
  return undefined;
}

export const setMain = (photo) =>
  db.putMany(photosOfBake(photo.bakeId).map((p) => ({ store: 'photos', row: { ...p, main: p.id === photo.id, updatedAt: Date.now() } })));

/** 並び順を 1 つ動かす。メイン写真は常に先頭なので、並べ替えはそれ以外の間で行う */
export function move(photo, dir) {
  const list = photosOfBake(photo.bakeId);
  const i = list.findIndex((p) => p.id === photo.id);
  const j = i + dir;
  if (j < 0 || j >= list.length) return Promise.resolve();
  [list[i], list[j]] = [list[j], list[i]];
  return db.putMany(list.map((p, k) => ({ store: 'photos', row: { ...p, order: k, main: k === 0 ? list.some((x) => x.main) : false, updatedAt: Date.now() } })));
}

// ---- 表示用 URL
const urls = new Map();

async function urlOf(id, variant) {
  const key = `${id}:${variant}`;
  if (urls.has(key)) return urls.get(key);
  const row = await db.getBlob(id);
  const b = row?.[variant] ?? row?.full;
  if (!b) return '';
  const u = URL.createObjectURL(b);
  urls.set(key, u);
  return u;
}
export function releaseFull() {
  for (const [k, u] of urls) if (k.endsWith(':full')) { URL.revokeObjectURL(u); urls.delete(k); }
}

const load = (img) => urlOf(img.dataset.pid, img.dataset.v ?? 'thumb').then((u) => { if (u) img.src = u; else img.dataset.missing = ''; }).catch(() => { img.dataset.missing = ''; });
/** 画面に近づいた写真だけを読み出す(縦は 600px、横に送る列は 400px 手前から)。Ver.3.0 §21 */
const io = 'IntersectionObserver' in globalThis
  ? new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { io.unobserve(e.target); load(e.target); } }, { rootMargin: '600px 400px' })
  : null;

/** 描画後に呼ぶ。<img data-pid> に実体を割り当てる。拡大表示(full)はすぐに読む */
export function hydrate(root) {
  for (const img of root.querySelectorAll('img[data-pid]:not([src])')) {
    if (io && img.dataset.v !== 'full') io.observe(img); else load(img);
  }
}

/** 共有・書き出し用に実体を取り出す */
export async function blobOf(photo) {
  if (photo.url) return (await fetch(photo.url)).blob();
  return (await db.getBlob(photo.id))?.full ?? null;
}

/** レシピごとの製パン記録(新しい順)。記録が変わったときだけ作り直す */
const bakesByRecipe = db.memo(['bakes'], () => {
  const m = new Map();
  for (const b of db.all('bakes')) if (b.recipeId) { const l = m.get(b.recipeId); if (l) l.push(b); else m.set(b.recipeId, [b]); }
  for (const l of m.values()) l.sort((a, b) => b.date - a.date);
  return m;
});
