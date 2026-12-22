// サンプルデータ(デザイン確認用の仮データ)。
// すべての行に sample: true を付け、画面では「サンプル」と表示する。同期の対象にはしない。
// HOME または設定の「サンプルを消す」で、ここで作った行だけをまとめて消せる。
import * as db from './db.js';
import { versionsFor, BEST, BAKE_VERSIONS, EXTRA_BAKES, BAKE_DETAILS, BEST_LOG, NOTES } from './seed-research.js';

const H = 3600, M = 60, DAY = 86400000;
const ing = (name, g, role = 'flour', extra = {}) => ({ name, g, role, ...extra });
const st = (kind, name, sec, temp, note, extra = {}) => ({ kind, name, sec, temp, note, ...extra });

export const RECIPES = [
  {
    id: 'sample-epi', name: 'ベーコンエピ', pieces: 6, tags: ['ハード系'], favorite: true, method: '冷蔵オーバーナイト', photoId: 'sample-p-epi',
    intro: '外側はかりっと、麦の穂の先は香ばしく。前の晩に仕込んで、翌朝に成形します。',
    ingredients: [ing('リスドォル', 240), ing('強力粉', 60), ing('水', 216, 'liquid'), ing('塩', 6, 'salt'), ing('イースト', 0.9, 'yeast'), ing('ベーコン', 90, 'filling'), ing('粗びき黒こしょう', 0.6, 'filling')],
    steps: [
      st('mix', '計量・下準備', 10 * M, null, '材料を量り、水は捏ね上げ 23℃ になる温度に合わせる。'),
      st('autolyse', 'オートリーズ', 20 * M, 24, '粉と水だけを混ぜ、ふたをして休ませる。'),
      st('mix', 'ミキシング', 6 * M, 23, '塩とイーストを加え、つやが出るまで混ぜる。'),
      st('ferment', '一次発酵', 60 * M, 25, '生地が約1.5倍に膨らむまで発酵させる。', { cue: '容器の印で 1.5 倍。表面がゆるみ、底に気泡が見える。' }),
      st('punch', 'パンチ', 2 * M, 25, '四方から折りたたみ、閉じ目を下にして容器へ戻す。'),
      st('ferment', '冷蔵発酵', 12 * H, 5, '冷蔵庫の野菜室で一晩。', { cue: '2 倍弱。粉をふった指の跡がゆっくり戻る。' }),
      st('rest', '復温', 60 * M, 24, '室温に出し、生地の中心が 16℃ 前後になるまで待つ。'),
      st('divide', '分割・丸め', 10 * M, 24, '6 分割して、軽く筒状にまとめる。'),
      st('rest', 'ベンチタイム', 20 * M, 25, '乾かないように布をかける。'),
      st('shape', '成形', 20 * M, 24, 'ベーコンをのせて巻き、30cm の棒状にのばす。'),
      st('proof', '最終発酵', 45 * M, 28, '布取りして、ひとまわり大きくなるまで。', { cue: '軽く押すと跡が少し残る。', remind: { beforeSec: 20 * M, text: 'オーブンを 250℃ に予熱', sec: 20 * M } }),
      st('bake', '焼成', 15 * M, 250, 'はさみを 45 度で入れて左右に開き、蒸気を入れて焼く。'),
    ],
  },
  {
    id: 'sample-cheese', name: 'チーズフランス', pieces: 4, tags: ['ハード系'], favorite: true, method: '常温ストレート', photoId: 'sample-p-cheese',
    intro: '角切りとシュレッドの 2 種類。切れ目からあふれて焼けた部分がいちばんおいしい。',
    ingredients: [ing('リスドォル', 250), ing('水', 170, 'liquid'), ing('塩', 5, 'salt'), ing('イースト', 1, 'yeast'), ing('モルト', 0.5, 'other'), ing('ゴーダチーズ(角切り)', 100, 'filling'), ing('シュレッドチーズ', 40, 'filling')],
    steps: [
      st('mix', 'ミキシング', 12 * M, 24, 'なめらかになるまで。捏ね上げ 24℃。'),
      st('ferment', '一次発酵', 90 * M, 26, '45 分でパンチを 1 回入れる。', { cue: '約 2 倍。' }),
      st('divide', '分割・丸め', 8 * M, 25, '4 分割。'),
      st('rest', 'ベンチタイム', 20 * M, 25, ''),
      st('shape', '成形', 15 * M, 25, '角切りチーズを巻き込み、なまこ形に。'),
      st('proof', '最終発酵', 50 * M, 28, '', { cue: '1.5 倍。', remind: { beforeSec: 20 * M, text: 'オーブンを 240℃ に予熱', sec: 20 * M } }),
      st('bake', '焼成', 18 * M, 220, '切れ目を入れてシュレッドチーズをのせる。'),
    ],
  },
  {
    id: 'sample-potato', name: 'じゃがいもパン', pieces: 8, tags: ['ソフト系', '惣菜'], favorite: false, method: '常温ストレート', photoId: 'sample-p-potato',
    intro: '生地にマッシュポテトを練り込み、上には角切りを。翌日もしっとりしています。',
    ingredients: [ing('強力粉', 250), ing('水', 160, 'liquid'), ing('マッシュポテト', 80, 'other'), ing('砂糖', 15, 'sugar'), ing('塩', 4.5, 'salt'), ing('バター', 20, 'fat'), ing('イースト', 3, 'yeast'), ing('じゃがいも(角切り)', 80, 'filling')],
    steps: [
      st('mix', 'ミキシング', 15 * M, 27, 'バターは生地がまとまってから加える。'),
      st('ferment', '一次発酵', 50 * M, 30, '', { cue: '2 倍。指を差して跡が残る。' }),
      st('divide', '分割・丸め', 8 * M, 26, '8 分割。'),
      st('rest', 'ベンチタイム', 15 * M, 26, ''),
      st('shape', '成形', 10 * M, 26, '丸め直して粉をふる。'),
      st('proof', '最終発酵', 35 * M, 35, '', { cue: 'ひとまわり大きく。', remind: { beforeSec: 15 * M, text: 'オーブンを 200℃ に予熱', sec: 15 * M } }),
      st('bake', '焼成', 14 * M, 190, '十字に切れ目を入れ、角切りをのせる。'),
    ],
  },
  {
    id: 'sample-campagne', name: 'カンパーニュ', pieces: 1, tags: ['ハード系'], favorite: true, method: '冷蔵オーバーナイト', photoId: 'sample-p-campagne',
    intro: 'ライ麦と全粒粉を 1 割ずつ。籐のかごで一晩冷やし、翌日に鍋で焼きます。',
    ingredients: [ing('強力粉', 300), ing('全粒粉', 60), ing('ライ麦粉', 40), ing('水', 300, 'liquid'), ing('塩', 8, 'salt'), ing('イースト', 0.8, 'yeast')],
    steps: [
      st('autolyse', 'オートリーズ', 30 * M, 24, '粉と水を混ぜて休ませる。'),
      st('mix', 'ミキシング', 5 * M, 24, '塩とイーストを加えて、握るように混ぜる。'),
      st('ferment', '一次発酵', 3 * H, 25, '最初の 90 分は 30 分ごとに折りたたむ。', { cue: '1.6 倍。縁が丸くふくらむ。' }),
      st('shape', '成形', 10 * M, 24, '張りを持たせて丸め、とじ目を上にしてかごへ。'),
      st('proof', '冷蔵発酵', 16 * H, 5, 'かごごと袋に入れて冷蔵庫へ。', { cue: '指の跡がゆっくり半分戻る。' }),
      st('score', 'クープ', 3 * M, null, '冷蔵庫から出してすぐに切れ目を入れる。'),
      st('bake', '焼成(ふたあり)', 25 * M, 250, '予熱した鍋に入れ、ふたをする。'),
      st('bake', '焼成(ふたなし)', 22 * M, 230, 'ふたを取り、しっかり色がつくまで。'),
    ],
  },
  {
    id: 'sample-shokupan', name: '山食パン', pieces: 1, tags: ['食パン'], favorite: false, method: '常温ストレート', photoId: 'sample-p-shokupan',
    intro: '2 斤型の山食。トーストにすると耳が軽く割れる配合です。',
    ingredients: [ing('強力粉', 500), ing('水', 250, 'liquid'), ing('牛乳', 100, 'liquid', { waterPct: 88 }), ing('砂糖', 30, 'sugar'), ing('塩', 10, 'salt'), ing('バター', 30, 'fat'), ing('イースト', 5, 'yeast')],
    steps: [
      st('mix', 'ミキシング', 20 * M, 27, '薄い膜が張るまでしっかり捏ねる。'),
      st('ferment', '一次発酵', 60 * M, 30, '', { cue: '2.5 倍。' }),
      st('divide', '分割・丸め', 8 * M, 27, '3 分割。'),
      st('rest', 'ベンチタイム', 25 * M, 27, ''),
      st('shape', '成形', 12 * M, 27, 'ガスを抜いて巻き、型に 3 つ並べる。'),
      st('proof', '最終発酵', 60 * M, 36, '', { cue: '山の頂点が型から 1cm 出る。', remind: { beforeSec: 20 * M, text: 'オーブンを 210℃ に予熱', sec: 20 * M } }),
      st('bake', '焼成', 35 * M, 200, '15 分で色がついたらアルミ箔をかぶせる。'),
    ],
  },
  {
    id: 'sample-bagel', name: 'ベーグル', pieces: 6, tags: ['ベーグル'], favorite: false, method: '常温ストレート', photoId: 'sample-p-bagel',
    intro: '発酵は短めで、むっちりした歯ごたえに。',
    ingredients: [ing('強力粉', 400), ing('水', 224, 'liquid'), ing('砂糖', 12, 'sugar'), ing('塩', 7, 'salt'), ing('イースト', 2.4, 'yeast')],
    steps: [
      st('mix', 'ミキシング', 12 * M, 26, '固めの生地。なめらかになるまで。'),
      st('divide', '分割・丸め', 8 * M, 26, '6 分割。'),
      st('rest', 'ベンチタイム', 15 * M, 26, ''),
      st('shape', '成形', 15 * M, 26, '棒状に巻いて、輪につなぐ。'),
      st('proof', '最終発酵', 30 * M, 32, '', { cue: '水に入れると浮く。', remind: { beforeSec: 15 * M, text: 'オーブンを 220℃ に予熱', sec: 15 * M } }),
      st('other', 'ケトリング', 6 * M, 95, '糖分を加えた湯で片面 30 秒ずつ。'),
      st('bake', '焼成', 16 * M, 210, ''),
    ],
  },
  // Ver.3.2 §19 TEST C:前種製法(ビガ種)の確認用。材料グループ・前種を含めた計算・工程の材料・24 時間を超える発酵。
  // 画面確認のためのサンプルで、おすすめの製パン条件ではない
  {
    id: 'sample-pizza', name: '高加水ピザ', pieces: 4, tags: ['ピザ'], favorite: false, method: 'ビガ種', photoId: null,
    intro: '前日にビガ種を仕込み、本生地は冷蔵で 24 時間。前種と本生地に分けた配合のサンプルです。',
    ingredients: [
      ing('スーパーキング', 250, 'flour', { id: 'pz1', group: 'ビガ種' }), ing('水', 125, 'liquid', { id: 'pz2', group: 'ビガ種' }), ing('ドライイースト', 0.5, 'yeast', { id: 'pz3', group: 'ビガ種' }),
      { id: 'pz4', group: '本生地', name: 'ビガ種', role: 'pre', ref: 'ビガ種', g: null },
      ing('春よ恋', 150, 'flour', { id: 'pz5', group: '本生地' }), ing('リスドォル', 100, 'flour', { id: 'pz6', group: '本生地' }),
      ing('氷水', 200, 'liquid', { id: 'pz7', group: '本生地' }), ing('氷水・後入れ', 50, 'liquid', { id: 'pz8', group: '本生地' }),
      ing('ドライイースト', 0.7, 'yeast', { id: 'pz9', group: '本生地' }), ing('塩', 12.5, 'salt', { id: 'pz10', group: '本生地' }), ing('オリーブオイル', 5, 'fat', { id: 'pz11', group: '本生地' }),
    ],
    steps: [
      st('mix', 'ビガ種仕込み', 10 * M, 20, 'こねずに、粉気がなくなるまで混ぜるだけ。ぼそぼそでよい。', { uses: ['pz1', 'pz2', 'pz3'], todo: ['水にドライイーストを溶かす', '粉を加えて、粉気がなくなるまで混ぜる'] }),
      st('ferment', 'ビガ種の発酵', 18 * H, 18, '室温の低い場所で、ふたをして。', { minSec: 16 * H, maxSec: 24 * H, cue: '2〜3 倍に膨らみ、表面に気泡が見える。' }),
      st('mix', '本練り', 30 * M, 23, '', {
        tempTo: 25, uses: ['pz4', 'pz5', 'pz6', 'pz7', 'pz8', 'pz9', 'pz10', 'pz11'],
        todo: ['ビガ種を細かくちぎる', '氷水 200g でほぐす', '粉とイーストを加える', '生地がまとまるまでこねる', '塩 12.5g を加える', '氷水 50g を少しずつ加える', 'オリーブオイル 5g を加える'],
        caution: '前の水が十分に吸収されてから、次の水を加える。', cue: '生地を伸ばしたときに、薄い膜ができる。',
      }),
      st('ferment', '一次発酵', 60 * M, 26, '', { cue: 'ひとまわり大きくなる。' }),
      st('divide', '分割・丸め', 15 * M, 24, '4 分割して、表面を張らせて丸める。'),
      st('ferment', '冷蔵発酵', 24 * H, 4, '密閉容器に入れて冷蔵庫へ。', { minSec: 24 * H, maxSec: 72 * H, cue: '生地がゆるみ、横に広がる。' }),
      st('rest', '復温', 2 * H, 24, '冷蔵庫から出して室温に戻す。', { remind: { beforeSec: 60 * M, text: 'オーブンを最高温度で予熱', sec: 60 * M } }),
      st('shape', '成形', 10 * M, 24, '縁を残して、指で中心から広げる。'),
      st('bake', '焼成', 4 * M, 300, 'ピザストーンで。'),
    ],
  },
];

const PHOTOS = [['epi', 'finish'], ['epi2', 'finish'], ['cheese', 'finish'], ['potato', 'finish'], ['campagne', 'finish'], ['shokupan', 'finish'], ['bagel', 'finish'], ['section', 'crumb'], ['section2', 'crumb'], ['dough', 'process']];

// [何日前, レシピ, 個数, 評価, ひとこと, 写真]
const BAKES = [
  [5, 'epi', 6, 5, '先までよく焼けた。ベーコンは厚めが合う。', ['epi', 'epi2']],
  [8, 'cheese', 4, 4, 'チーズがあふれて底がかりかりに。', ['cheese']],
  [12, 'potato', 8, 4, 'しっとり。塩はもう少しあってもよい。', ['potato']],
  [19, 'campagne', 1, 5, '気泡が大きく開いた。これまででいちばん。', ['campagne', 'section', 'dough']],
  [26, 'shokupan', 1, 3, '少し過発酵。次は 5 分短く。', ['shokupan']],
  [33, 'bagel', 6, 4, '', ['bagel']],
  [40, 'epi', 6, 4, ''], [47, 'campagne', 1, 4, '底の焼きが少し弱い。', ['section2']], [55, 'potato', 8, 3, ''], [61, 'cheese', 4, 4, ''],
  [74, 'shokupan', 1, 4, ''], [82, 'campagne', 1, 3, 'クープが開かなかった。'], [95, 'epi', 6, 3, ''], [103, 'bagel', 6, 4, ''],
  [118, 'shokupan', 1, 4, ''], [126, 'potato', 8, 4, ''], [141, 'campagne', 1, 2, '水が多すぎてだれた。'], [150, 'epi', 4, 3, ''],
];

const MATERIALS = [
  ['リスドォル', 1200, 500, 1080, 2500, '粉'], ['強力粉', 2600, 1000, 890, 2500, '粉'], ['全粒粉', 320, 200, 420, 500, '粉'], ['ライ麦粉', 90, 150, 480, 500, '粉'],
  ['イースト', 42, 20, 560, 125, '酵母'], ['塩', 650, 200, 380, 750, '調味料'], ['砂糖', 700, 200, 260, 1000, '調味料'], ['バター', 60, 150, 498, 200, '乳製品'], ['ベーコン', 0, 90, 398, 160, '具材'],
];

export function build(now = Date.now()) {
  const items = [];
  const add = (store, row) => items.push({ store, row: { ...row, sample: true, updatedAt: row.updatedAt ?? now } });
  const day = (n, h, m = 0) => { const d = new Date(now); d.setDate(d.getDate() - n); d.setHours(h, m, 0, 0); return d.getTime(); };
  RECIPES.forEach((r, i) => add('recipes', { memo: '', createdAt: now - (200 - i) * DAY, ...r, bestId: BEST[r.id] }));
  const recipe = (k) => RECIPES.find((r) => r.id === `sample-${k}`);
  // 研究のサンプル(Ver.3.1):版・BEST の履歴・検証ノート
  const VERS = versionsFor(RECIPES).map(({ ago, ...v }) => ({ ...v, createdAt: day(ago, 20) }));
  VERS.forEach((v) => add('versions', v));
  const ver = (id) => VERS.find((v) => v.id === id);
  /** 製パン記録 1 件。中身は焼いた版の配合と工程から作る */
  const bake = ({ id, r, v, ago, pieces, rating, comment, i, extra = {} }) => {
    const src = v ?? r, f = pieces / src.pieces;
    const wob = (j) => [1.12, 0.96, 1.05, 1.2, 1, 0.92][(i * 2 + j) % 6];   // 実際の時間のばらつき
    const d = BAKE_DETAILS[id] ?? {};
    add('bakes', {
      id, recipeId: r.id, ...(v ? { versionId: v.id, versionLabel: v.label } : {}), name: r.name, pieces, rating, comment, date: day(ago, 11, 20), startedAt: day(ago, 8), finishedAt: day(ago, 11, 20),
      ingredients: src.ingredients.map((x) => ({ ...x, g: x.g * f })), oven: '', roomTemp: d.env?.room ?? (ago < 60 ? 19 : 25), doughTemp: 24,
      notes: (d.changes ?? []).map((text, k) => ({ text, step: '', at: day(ago, 9, 10 * k), change: true })),
      steps: src.steps.map((s, j) => ({ name: s.name, kind: s.kind, temp: s.temp, plannedSec: s.sec, actualSec: i % 3 === 2 ? null : Math.round(s.sec * wob(j)), status: 'done', check: s.cue ? 'ready' : null, ...(d.actualTemps?.[s.name] != null ? { actualTemp: d.actualTemps[s.name] } : {}) })),
      ...(d.ratings ? { ratings: d.ratings } : {}), ...(d.good ? { good: d.good } : {}), ...(d.improve ? { improve: d.improve } : {}), ...(d.next ? { next: d.next } : {}),
      ...(d.env ? { env: Object.fromEntries(Object.entries(d.env).filter(([k]) => k !== 'room')) } : {}),
      ...extra,
    });
  };
  BAKES.forEach(([ago, k, pieces, rating, comment, photos = []], i) => {
    const r = recipe(k), id = `sample-b${i}`;
    const [vid, rate2] = BAKE_VERSIONS[i] ?? [];
    bake({ id, r, v: ver(vid), ago, pieces, rating: rate2 ?? rating, comment, i });
    photos.forEach((p, j) => add('photos', { id: `sample-p-${p}`, url: `assets/sample/${p}.webp`, kind: PHOTOS.find(([n]) => n === p)[1], bakeId: id, recipeId: r.id, w: 1000, h: 1250, takenAt: day(ago, 11, 30 + j), order: j, main: j === 0, caption: '' }));
  });
  EXTRA_BAKES.forEach(([id, ago, vid, pieces, rating, comment, extra], i) => bake({ id, r: recipe('epi'), v: ver(vid), ago, pieces, rating, comment, i: i + BAKES.length, extra }));
  BEST_LOG.forEach(([rid, ago, from, to, reason], i) => add('bestlog', { id: `sample-bl${i}`, recipeId: rid, from, to, fromLabel: ver(from)?.label ?? null, toLabel: ver(to).label, reason, at: day(ago, 21), updatedAt: day(ago, 21) }));
  NOTES.forEach(([id, rid, ago, cats, title, changed, result, next, versionIds, bakeIds]) => add('notes', { id, recipeId: rid, title, cats, changed, result, next, versionIds, bakeIds, createdAt: day(ago, 22), updatedAt: day(ago, 22) }));
  add('plans', { id: 'sample-plan1', recipeId: 'sample-epi', versionId: BEST['sample-epi'], name: 'ベーコンエピ', pieces: 6, startAt: day(-2, 21), note: '日曜の朝食に' });
  add('plans', { id: 'sample-plan2', recipeId: 'sample-shokupan', versionId: BEST['sample-shokupan'], name: '山食パン', pieces: 1, startAt: day(-6, 13), note: '' });
  [['epi', 3, 5], ['cheese', 4, 8], ['potato', 5, 12]].forEach(([k, qty, ago]) => add('freezer', { id: `sample-f-${k}`, name: recipe(k).name, recipeId: recipe(k).id, qty, frozenAt: day(ago, 14) }));
  MATERIALS.forEach(([name, stock, low, price, packG, category], i) => add('materials', { id: `sample-m${i}`, name, stock, low, price, packG, category, order: i }));
  [['ベーコン', '160g', false], ['バター(無塩)', '200g', false], ['シュレッドチーズ', '', true]].forEach(([name, qty, done], i) => add('shopping', { id: `sample-s${i}`, name, qty, done, createdAt: now + i }));
  return items;
}

export const seed = () => db.putMany(build(), 'seed').then(() => db.setSetting('seeded', true)).then(() => db.setSetting('seededResearch', true)).then(() => db.setSetting('seededV32', true));

/**
 * Ver.3.2:前種製法のサンプル(高加水ピザ)を 1 回だけ足す。
 * サンプルのレシピが残っている端末だけ(サンプルを消した端末には足さない)
 */
export async function seedV32() {
  const keep = db.all('recipes').some((r) => r.sample);
  const items = keep ? build().filter(({ store, row }) => (store === 'recipes' ? row.id : row.recipeId) === 'sample-pizza' && (store === 'recipes' || store === 'versions') && !db.rawGet(store, row.id)) : [];
  await db.putMany(items, 'seed');
  await db.setSetting('seededV32', true);
  return items.length;
}

/**
 * 前のアプリでサンプルを入れた端末に、研究のサンプル(Ver.3.1)を 1 回だけ足す。
 * サンプルのまま残っているレシピの分だけ。利用者が直したサンプル(自分のデータになったもの)と、消したサンプルには触れない
 */
export async function seedResearch() {
  const isSample = (store, id) => !!db.rawGet(store, id)?.sample;
  const NEW = ['versions', 'notes', 'bestlog'];
  const items = build().filter(({ store, row }) => {
    if (NEW.includes(store)) return !db.rawGet(store, row.id) && isSample('recipes', row.recipeId);
    if (store === 'recipes') return isSample('recipes', row.id);
    if (store === 'bakes') return db.rawGet(store, row.id) ? isSample(store, row.id) : row.id.startsWith('sample-be') && isSample('recipes', row.recipeId);
    if (store === 'plans') return isSample(store, row.id);
    return false;
  });
  await db.putMany(items, 'seed');
  await db.setSetting('seededResearch', true);
  return items.length;
}
export const hasSample = () => db.SYNCED.some((s) => db.all(s).some((r) => r.sample));
export const clearSample = () => db.putMany(db.SYNCED.flatMap((s) => db.all(s).filter((r) => r.sample).map((r) => ({ store: s, id: r.id }))), 'seed');
