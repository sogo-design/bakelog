// 研究機能(Ver.3.1)の画面確認用サンプル。seed.js から使う。すべての行に sample: true が付く。
// 修正指示書 Ver.3.1 §28 の表に合わせている(ベーコンエピは Ver.1.0〜1.5、CURRENT BEST は Ver.1.3)。
const M = 60, H = 3600;
const clone = (x) => structuredClone(x);
/** 材料の重さを名前で置き換える。{ 水: 204 } */
const withG = (ings, map) => ings.map((i) => (i.name in map ? { ...i, g: map[i.name] } : i));
/** 工程を名前で置き換える。{ 焼成: { sec, temp } } */
const withStep = (steps, map) => steps.map((s) => (s.name in map ? { ...s, ...map[s.name] } : s));
const renameIng = (ings, from, to) => ings.map((i) => (i.name === from ? { ...i, name: to } : i));

/**
 * 版を作る。recipe は CURRENT BEST の中身(seed.js の RECIPES)。
 * [id, ラベル, ベース, 何日前に作ったか, 状態, 中身を変える関数, 検証のテーマ]
 */
export function versionsFor(recipes) {
  const r = (k) => recipes.find((x) => x.id === `sample-${k}`);
  const epi = r('epi'), camp = r('campagne'), cheese = r('cheese');
  const e = { ingredients: epi.ingredients, steps: epi.steps };
  // ベーコンエピ:CURRENT BEST の Ver.1.3 は 72%・冷蔵 12 時間・250℃ 15 分
  const E = [
    ['sample-epi-v10', 'Ver.1.0', null, 165, 'archived', { ingredients: withG(e.ingredients, { 水: 204 }), steps: withStep(e.steps, { 冷蔵発酵: { sec: 8 * H }, 焼成: { sec: 18 * M, temp: 230 } }) }, { title: '初期レシピ', cats: [] }],
    ['sample-epi-v11', 'Ver.1.1', 'sample-epi-v10', 125, 'ready', { ingredients: withG(e.ingredients, { 水: 210 }), steps: withStep(e.steps, { 冷蔵発酵: { sec: 8 * H }, 焼成: { sec: 18 * M, temp: 230 } }) }, { title: '加水率 70% へ', cats: ['加水率'], purpose: 'もう少し軽い食感にしたい', hypothesis: '加水を 2% 上げると、内側が軽くなる' }],
    ['sample-epi-v12', 'Ver.1.2', 'sample-epi-v11', 100, 'ready', { ingredients: clone(e.ingredients), steps: withStep(e.steps, { 焼成: { sec: 18 * M, temp: 230 } }) }, { title: '冷蔵発酵を 12 時間に', cats: ['発酵', '加水率'], purpose: '小麦の香りを強くしたい', hypothesis: '冷蔵を 4 時間延ばすと香りが増す', memo: '加水率も 72% に上げた(2 つ同時に変えている)' }],
    ['sample-epi-v13', 'Ver.1.3', 'sample-epi-v12', 60, 'ready', clone(e), { title: '焼成温度 250℃ へ', cats: ['焼成'], purpose: '穂先をかりっとさせたい', hypothesis: '高温・短時間で、穂先が香ばしく焼ける' }],
    ['sample-epi-v14', 'Ver.1.4', 'sample-epi-v13', 25, 'ready', { ingredients: withG(e.ingredients, { 水: 222 }), steps: clone(e.steps) }, { title: '加水率 74% へ', cats: ['加水率'], purpose: '内側の気泡を大きくしたい', hypothesis: '加水を上げると気泡が増える' }],
    ['sample-epi-v15', 'Ver.1.5', 'sample-epi-v13', 3, 'draft', { ingredients: withG(e.ingredients, { 水: 225, リスドォル: 210, 強力粉: 90 }), steps: clone(e.steps) }, { title: '高加水テスト', cats: ['加水率', '粉・配合'], purpose: '内部の気泡を大きくしたい', hypothesis: '加水率を 75% にすると気泡が増える', reason: 'Ver.1.4 は生地がゆるく成形しにくかったので、強力粉を増やしてまとめやすくする', memo: 'その他の条件は維持' }],
  ];
  const c = { ingredients: camp.ingredients, steps: camp.steps };
  const C = [
    ['sample-campagne-v10', 'Ver.1.0', null, 150, 'archived', { ingredients: withG(c.ingredients, { 強力粉: 320, 全粒粉: 40 }), steps: withStep(c.steps, { 冷蔵発酵: { sec: 14 * H }, '焼成(ふたあり)': { sec: 20 * M } }) }, { title: '初期レシピ', cats: [] }],
    ['sample-campagne-v11', 'Ver.1.1', 'sample-campagne-v10', 70, 'ready', { ingredients: clone(c.ingredients), steps: withStep(c.steps, { 冷蔵発酵: { sec: 14 * H }, '焼成(ふたあり)': { sec: 20 * M } }) }, { title: '全粒粉を 15% に', cats: ['粉・配合'], purpose: '香ばしさを足したい', hypothesis: '15% までなら膨らみは落ちない' }],
    ['sample-campagne-v12', 'Ver.1.2', 'sample-campagne-v11', 35, 'ready', clone(c), { title: '冷蔵 16 時間・ふたを長めに', cats: ['発酵', '焼成'], purpose: 'クープをしっかり開かせたい', hypothesis: '冷えた生地を、蒸気を閉じこめて長めに焼くと開く' }],
    ['sample-campagne-v13', 'Ver.1.3', 'sample-campagne-v12', 2, 'draft', { ingredients: withG(c.ingredients, { 水: 312 }), steps: clone(c.steps) }, { title: '加水率 78% テスト', cats: ['加水率'], purpose: '気泡をさらに大きくしたい' }],
  ];
  const h = { ingredients: cheese.ingredients, steps: cheese.steps };
  const P = [
    ['sample-cheese-v10', 'Ver.1.0', null, 140, 'archived', { ingredients: renameIng(h.ingredients, 'ゴーダチーズ(角切り)', 'プロセスチーズ(角切り)'), steps: withStep(h.steps, { 焼成: { sec: 20 * M } }) }, { title: '初期レシピ', cats: [] }],
    ['sample-cheese-v20', 'Ver.2.0', 'sample-cheese-v10', 90, 'ready', { ingredients: clone(h.ingredients), steps: withStep(h.steps, { 焼成: { sec: 20 * M } }) }, { title: 'チーズをゴーダに', cats: ['副材料'], purpose: 'チーズの香りを強くしたい' }],
    ['sample-cheese-v21', 'Ver.2.1', 'sample-cheese-v20', 30, 'ready', clone(h), { title: '焼成を 18 分に', cats: ['焼成'], purpose: 'チーズが焦げすぎないように' }],
    ['sample-cheese-v22', 'Ver.2.2', 'sample-cheese-v21', 4, 'draft', { ingredients: withG(h.ingredients, { 'ゴーダチーズ(角切り)': 120 }), steps: clone(h.steps) }, { title: 'チーズを 2 割増やす', cats: ['副材料'], purpose: 'どこを食べてもチーズに当たるように' }],
  ];
  const one = ['potato', 'shokupan', 'bagel'].map((k) => [`sample-${k}-v1`, 'Ver.1.0', null, 190, 'ready', { ingredients: clone(r(k).ingredients), steps: clone(r(k).steps) }, null]);
  // 高加水ピザ(Ver.3.2 TEST C):加水率 72% の Ver.1.0 と、後入れの氷水を 50g にした Ver.1.1(CURRENT BEST)
  const pz = r('pizza');
  const Z = [
    ['sample-pizza-v10', 'Ver.1.0', null, 40, 'ready', { ingredients: withG(pz.ingredients, { '氷水・後入れ': 35 }), steps: withStep(pz.steps, { 冷蔵発酵: { sec: 18 * H } }) }, null],
    ['sample-pizza-v11', 'Ver.1.1', 'sample-pizza-v10', 12, 'ready', { ingredients: clone(pz.ingredients), steps: clone(pz.steps) }, { title: '後入れの水を増やし、冷蔵 24 時間に', cats: ['加水率', '発酵'], purpose: '縁をもっと軽くしたい' }],
  ];
  return [[epi, E], [camp, C], [cheese, P], [pz, Z], ...['potato', 'shokupan', 'bagel'].map((k, i) => [r(k), [one[i]]])]
    .flatMap(([rec, rows]) => rows.map(([id, label, parentId, ago, status, content, research]) => ({ id, recipeId: rec.id, label, parentId, status, research, pieces: rec.pieces, method: rec.method, ...content, ago })));
}

/** CURRENT BEST(レシピの bestId) */
export const BEST = { 'sample-pizza': 'sample-pizza-v11', 'sample-epi': 'sample-epi-v13', 'sample-campagne': 'sample-campagne-v12', 'sample-cheese': 'sample-cheese-v21', 'sample-potato': 'sample-potato-v1', 'sample-shokupan': 'sample-shokupan-v1', 'sample-bagel': 'sample-bagel-v1' };

/** seed.js の BAKES(番号)の版と、評価の付け直し。[版, 評価] */
export const BAKE_VERSIONS = {
  0: ['sample-epi-v13', 5], 6: ['sample-epi-v13', 4], 12: ['sample-epi-v12', 3], 17: ['sample-epi-v10', 3],
  3: ['sample-campagne-v12', 5], 7: ['sample-campagne-v11', 4], 11: ['sample-campagne-v10', 3], 16: ['sample-campagne-v10', 2],
  1: ['sample-cheese-v21', 4], 9: ['sample-cheese-v20', 4],
  2: ['sample-potato-v1'], 8: ['sample-potato-v1'], 15: ['sample-potato-v1'],
  4: ['sample-shokupan-v1'], 10: ['sample-shokupan-v1'], 14: ['sample-shokupan-v1'],
  5: ['sample-bagel-v1'], 13: ['sample-bagel-v1'],
};

/** 追加の製パン記録(ベーコンエピ)。[id, 何日前, 版, 個数, 評価, ひとこと, 追加の項目] */
export const EXTRA_BAKES = [
  ['sample-be0', 140, 'sample-epi-v10', 6, 3, '生地が締まり、内側が詰まった。'],
  ['sample-be1', 110, 'sample-epi-v11', 6, 3.5, '少し軽くなった。香りはまだ弱い。'],
  ['sample-be2', 88, 'sample-epi-v12', 6, 4.5, '冷蔵を延ばしたら香りがはっきりした。'],
  ['sample-be3', 70, 'sample-epi-v12', 6, 4.5, ''],
  ['sample-be4', 52, 'sample-epi-v13', 6, 4.5, '穂先がかりっと焼けた。', { good: '穂先の香ばしさ。焼き時間が短く、内側がしっとり', improve: '底の焼き色がやや薄い', next: '天板を予熱しておく' }],
  ['sample-be5', 30, 'sample-epi-v13', 6, 4.5, ''],
  ['sample-be6', 18, 'sample-epi-v14', 6, 3.5, '気泡は増えたが、成形で生地がだれた。', { good: '気泡が大きくなった', improve: '生地がゆるく、穂の形が崩れた', next: '強力粉を増やして、まとめやすくする' }],
  ['sample-be7', 210, null, 6, 3, '版を記録していなかったころの記録。', { recipeVersion: null }],
];

/** 詳しい評価・環境・実測(いくつかの記録だけ。未入力の項目は入れない) */
export const BAKE_DETAILS = {
  'sample-b0': {
    ratings: { taste: 5, aroma: 4.5, look: 4.5, texture: 4.5, work: 4, repro: 4, crust: 5, crumb: 4, holes: 4, bite: 4.5, color: 4.5, bottom: 3.5, 'epi-tip': 5, 'epi-bacon': 4 },
    good: '穂先の香ばしさと、ベーコンの塩気のバランス', improve: '底の焼き色をもう少し濃く', next: 'ベーコンを厚切りにしてみる',
    env: { room: 19, humidity: 45, water: 12, fridge: 4, ovenSet: 250, ovenReal: 240, flour: 'リスドォル(日清)' },
    actualTemps: { 焼成: 240 }, changes: ['最終発酵を 10 分延ばした(室温が低かった)'],
  },
  'sample-be4': { ratings: { taste: 4.5, aroma: 4.5, look: 4, texture: 4.5, work: 4.5, repro: 4, crust: 4.5, holes: 3.5, 'epi-tip': 5 }, env: { room: 22, humidity: 55, ovenSet: 250 } },
  'sample-be6': { ratings: { taste: 4, aroma: 4, look: 3, texture: 4, work: 2.5, repro: 3, holes: 4.5, 'epi-shape': 2.5 }, env: { room: 21, humidity: 60, ovenSet: 250 }, changes: ['生地がゆるかったので、パンチを 1 回増やした'] },
};

/** CURRENT BEST の変更履歴。[レシピ, 何日前, 前, 後, 理由] */
export const BEST_LOG = [
  ['sample-epi', 160, null, 'sample-epi-v10', '最初のレシピ'],
  ['sample-epi', 115, 'sample-epi-v10', 'sample-epi-v11', '食感が軽くなった'],
  ['sample-epi', 85, 'sample-epi-v11', 'sample-epi-v12', '香りがよくなった'],
  ['sample-epi', 45, 'sample-epi-v12', 'sample-epi-v13', '焼き色と作業性'],
  ['sample-campagne', 46, 'sample-campagne-v10', 'sample-campagne-v11', '気泡がよく開いた'],
  ['sample-campagne', 18, 'sample-campagne-v11', 'sample-campagne-v12', 'クープが開いた。これまででいちばん'],
  ['sample-cheese', 60, 'sample-cheese-v10', 'sample-cheese-v20', 'チーズの香り'],
  ['sample-cheese', 7, 'sample-cheese-v20', 'sample-cheese-v21', '底の焼き色が安定した'],
];

/**
 * 検証ノート(Ver.3.2 §13:何を変えたか・どうなったか・次回どうするか)。
 * [id, レシピ, 何日前, カテゴリー, タイトル, 何を変えたか, どうなったか, 次回どうするか, 版, 根拠の記録]
 */
export const NOTES = [
  ["sample-n1", "sample-epi", 15, ["加水率"], "72% 前後が扱いやすい", "加水率を 72% から 74% に上げた(Ver.1.4)。", "気泡は増えたが、成形のときに生地がだれて、穂の形が崩れた。", "当面は 72% を基本にする。75% は強力粉を増やして試す。", ["sample-epi-v13", "sample-epi-v14"], ["sample-b0", "sample-be6"]],
  ["sample-n2", "sample-epi", 3, ["加水率", "粉・配合"], "75% は強力粉を増やせば扱えるか", "加水率 75% にして、強力粉を 3 割に増やした(Ver.1.5)。", "", "焼いたら、成形のしやすさと気泡を Ver.1.3 と比べる。", ["sample-epi-v15"], []],
  ["sample-n3", "sample-epi", 60, ["発酵"], "冷蔵 12 時間で香りがよくなった", "冷蔵発酵を 8 時間から 12 時間に延ばした(Ver.1.2)。", "小麦の香りがはっきりした(3 回とも同じ)。", "Ver.1.2 以降は 12 時間にする。", ["sample-epi-v11", "sample-epi-v12"], ["sample-be1", "sample-be2", "sample-be3"]],
  ["sample-n5", "sample-epi", 45, ["焼成"], "高温・短時間のほうが好み", "焼成を 230℃ 18 分から 250℃ 15 分にした(Ver.1.3)。", "穂先がかりっとして、内側はしっとり。", "250℃ 15 分を基本にする。底の色は天板の予熱で試す。", ["sample-epi-v12", "sample-epi-v13"], ["sample-be4"]],
  ["sample-n8", "sample-campagne", 19, ["クープ"], "冷蔵庫から出してすぐ切ると開きやすい", "クープを入れる時間を、復温のあとから冷蔵庫から出した直後に変えた。", "冷たいうちに切った回は、クープがよく開いた。", "冷蔵庫から出したら、すぐに切る。", ["sample-campagne-v10", "sample-campagne-v12"], ["sample-b11", "sample-b3"]],
  ["sample-n10", "sample-cheese", 8, ["焼成"], "18 分で底の色が安定する", "焼成を 20 分から 18 分にした(Ver.2.1)。", "角切りのチーズが焦げなくなり、底の色も安定した。", "チーズを増やすときも 18 分のまま試す。", ["sample-cheese-v21"], ["sample-b1"]],
];
