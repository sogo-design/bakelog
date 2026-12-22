// バックアップの書き出しと読み込み。写真も含めて 1 つの JSON にまとめる。
import * as db from './db.js';

const toB64 = (blob) => new Promise((ok, ng) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => ng(r.error); r.readAsDataURL(blob); });
const fromB64 = async (s) => (await fetch(s)).blob();

export async function exportAll() {
  const data = Object.fromEntries(db.SYNCED.map((s) => [s, db.all(s).filter((r) => !r.sample)]));
  const parts = [`{"app":"bakelog","version":1,"exportedAt":${Date.now()},"data":${JSON.stringify(data)},"blobs":[`];
  let first = true;
  for (const p of data.photos) {                                  // 写真は 1 枚ずつ変換して、メモリの使いすぎを避ける
    const b = await db.getBlob(p.id);
    if (!b) continue;
    parts.push(`${first ? '' : ','}${JSON.stringify({ id: p.id, full: await toB64(b.full), thumb: await toB64(b.thumb) })}`);
    first = false;
  }
  parts.push(']}');
  const d = new Date(), two = (n) => String(n).padStart(2, '0');
  const name = `bakelog-${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}.json`;
  const file = new File(parts, name, { type: 'application/json' });
  if (navigator.maxTouchPoints > 0 && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); } catch (e) { if (e.name !== 'AbortError') throw e; }
  } else {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }
  return Object.values(data).reduce((a, r) => a + r.length, 0);
}

/** 読み込み。同じ項目があれば新しいほうを残すので、いまのデータが古い内容で上書きされることはない */
export async function importAll(file) {
  let j;
  try { j = JSON.parse(await file.text()); } catch { throw new Error('BAKE LOG のバックアップファイルではないようです'); }
  if (j.app !== 'bakelog' || !j.data) throw new Error('BAKE LOG のバックアップファイルではないようです');
  for (const b of j.blobs ?? []) {
    if (typeof b.id !== 'string' || !/^data:image\//.test(b.full) || !/^data:image\//.test(b.thumb)) continue;
    await db.putBlob({ id: b.id, full: await fromB64(b.full), thumb: await fromB64(b.thumb) });
  }
  const items = db.SYNCED.flatMap((s) => (Array.isArray(j.data[s]) ? j.data[s] : [])
    .filter((r) => r && typeof r.id === 'string' && (db.rawGet(s, r.id)?.updatedAt ?? 0) <= (r.updatedAt ?? 0))
    .map((row) => ({ store: s, row })));
  await db.putMany(items);
  // Ver.3.0 までのバックアップには版がないので、読み込んだレシピに最初の版を作る(何度呼んでも同じ結果。何も消さない)
  await (await import('./research.js')).migrate();
  return items.length;
}
