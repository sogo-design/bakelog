// 進行中の製パン(セッション)。状態の移り変わりだけを純粋関数で扱う。
//
// 大事な約束:
//  - タイマーが 0 になっても工程は進めない。工程を終えるのは必ず人の操作。
//  - 「予定時間」と「生地の状態の確認結果」は別々に持つ(step.timer と step.checks)。
import { createTimer, isPaused, pause, resume, extend, elapsed, remaining } from './timer.js';

export const KINDS = {
  mix: { label: 'ミキシング' },
  autolyse: { label: 'オートリーズ', auto: true },
  ferment: { label: '発酵', auto: true, check: true },
  punch: { label: 'パンチ' },
  divide: { label: '分割' },
  rest: { label: 'ベンチタイム', auto: true },
  shape: { label: '成形' },
  proof: { label: '最終発酵', auto: true, check: true },
  score: { label: '仕上げ' },
  bake: { label: '焼成' },
  cool: { label: '冷ます', auto: true },
  other: { label: 'その他' },
};

/** 生地の状態。タイマーとは独立に、人が見て記録する */
export const CHECKS = {
  early: '発酵不足',
  close: 'もう少し',
  ready: 'ちょうどよい',
  over: '進みすぎ',
};
/** BAKING MODE のボタン用(4 つが 1 行に収まる長さ) */
export const CHECKS_SHORT = { early: 'まだ', close: 'もう少し', ready: 'ちょうど', over: '進みすぎ' };

export function createSession({ id, recipe, pieces, ingredients, now, planId = null }) {
  const steps = recipe.steps.map((s, i) => ({
    id: s.id ?? `s${i}`, name: s.name, kind: s.kind, sec: s.sec ?? 0, temp: s.temp ?? null,
    note: s.note ?? '', cue: s.cue ?? '', remind: s.remind ?? null,
    // Ver.3.2:工程の詳細(どれも任意)。tempTo:目標温度の上限、todo:作業手順、uses:使う材料の id、caution:注意(POINT)、minSec・maxSec:時間の幅
    tempTo: s.tempTo ?? null, todo: s.todo ?? [], uses: s.uses ?? [], caution: s.caution ?? '', photoId: s.photoId ?? null, minSec: s.minSec ?? null, maxSec: s.maxSec ?? null,
    // 製パン中の記録。手順のチェックと実際の温度はセッションの側に残し、レシピは変えない
    todoDone: [], actualTemp: null,
    status: 'pending', startedAt: null, endedAt: null, timer: null, checks: [],
  }));
  const base = {
    // versionId・versionLabel:作った版(Ver.3.1)。あとで CURRENT BEST が変わっても、このセッションの中身は変わらない
    id, recipeId: recipe.id, recipeVersion: recipe.version ?? 1, versionId: recipe.versionId ?? null, versionLabel: recipe.versionLabel ?? null, name: recipe.name, pieces, ingredients, planId,
    startedAt: now, finishedAt: null, status: 'active', index: 0, steps, side: [], notes: [], photoIds: [],
  };
  return enter(base, 0, now);
}

const put = (s, i, patch) => ({ ...s, steps: s.steps.map((x, k) => (k === i ? { ...x, ...patch } : x)) });

/** 工程に入る。待つだけの工程はその場でタイマーを始め、手を動かす工程は経過時間だけを数える */
function enter(s, i, now) {
  const st = s.steps[i];
  const auto = st.sec > 0 && KINDS[st.kind]?.auto;
  return put({ ...s, index: i }, i, {
    status: 'active', startedAt: st.startedAt ?? now, endedAt: null,
    timer: st.timer ?? (auto ? createTimer({ id: st.id, label: st.name, ms: st.sec * 1000, now }) : null),
  });
}

export const current = (s) => s.steps[s.index];
export const nextStep = (s) => s.steps[s.index + 1] ?? null;
export const prevStep = (s) => s.steps[s.index - 1] ?? null;
export const isLast = (s) => s.index >= s.steps.length - 1;

export function startTimer(s, now) {
  const st = current(s);
  if (st.timer || !st.sec) return s;
  return put(s, s.index, { timer: createTimer({ id: st.id, label: st.name, ms: st.sec * 1000, now }) });
}

export function togglePause(s, now) {
  const t = current(s).timer;
  if (!t) return s;
  return put(s, s.index, { timer: isPaused(t) ? resume(t, now) : pause(t, now) });
}

export function extendStep(s, deltaMs, now) {
  const t = current(s).timer;
  return t ? put(s, s.index, { timer: extend(t, deltaMs, now) }) : s;
}

function leave(s, status, now) {
  const st = current(s);
  const timer = st.timer && isPaused(st.timer) ? resume(st.timer, now) : st.timer;
  const out = put(s, s.index, { status, endedAt: now, timer });
  return isLast(s) ? { ...out, status: 'done', finishedAt: now } : enter(out, s.index + 1, now);
}
export const completeStep = (s, now) => leave(s, 'done', now);
export const skipStep = (s, now) => leave(s, 'skipped', now);

/** 前の工程に戻る。誤って「工程完了」を押したときのため、前の工程のタイマーはそのまま続きから動く */
export function reopenPrev(s) {
  if (s.index === 0) return s;
  let out = put(s, s.index, { status: 'pending', startedAt: null, endedAt: null, timer: null });
  out = put(out, s.index - 1, { status: 'active', endedAt: null });
  return { ...out, index: s.index - 1, status: 'active', finishedAt: null };
}

export const addCheck = (s, state, now) => {
  const st = current(s);
  return put(s, s.index, { checks: [...st.checks, { state, at: now, elapsedMs: now - st.startedAt }] });
};

/** 作業手順のチェック。全部にチェックしなくても次の工程へ進める */
export const toggleTodo = (s, i, k) => {
  const done = s.steps[i].todoDone ?? [];
  return put(s, i, { todoDone: done.includes(k) ? done.filter((x) => x !== k) : [...done, k] });
};

/** 実際の温度(捏ね上げ温度・オーブンの温度など)。入れなくても続けられる。null で消す */
export const setActualTemp = (s, i, temp) => put(s, i, { actualTemp: temp });

/** 待つだけの長い工程(30 分以上の発酵・冷蔵など)。この間は画面を点けたままにしない */
export const LONG_WAIT_SEC = 30 * 60;
export const isLongWait = (st) => !!(KINDS[st.kind]?.auto && st.sec >= LONG_WAIT_SEC);

/** 画面を点けたままにするか。工程ごとに切り替えられ(st.awake)、決めていなければ長い待ち時間の工程だけ点けない */
export const wantsAwake = (st) => st.awake ?? !isLongWait(st);
export const setAwake = (s, i, on) => put(s, i, { awake: on });

export const addNote = (s, text, now) => ({
  ...s, notes: [...s.notes, { text, at: now, step: current(s).name }],
});

// ---- 工程とは別に動くタイマー(予熱など)
export const addSide = (s, { id, label, sec, now }) => ({
  ...s, side: [...s.side, createTimer({ id, label, ms: sec * 1000, now })],
});
export const updateSide = (s, id, f) => ({ ...s, side: s.side.map((t) => (t.id === id ? f(t) : t)) });
export const removeSide = (s, id) => ({ ...s, side: s.side.filter((t) => t.id !== id) });

/** 「終了 20 分前に予熱」のような声かけを出すべきか */
export function dueReminder(s, now) {
  const st = current(s);
  if (!st?.remind || st.remind.done || !st.timer || isPaused(st.timer)) return null;
  return remaining(st.timer, now) <= st.remind.beforeSec * 1000 ? st.remind : null;
}
export const doneReminder = (s) => put(s, s.index, { remind: { ...current(s).remind, done: true } });

/** 実際にかかった時間(秒)。一時停止していた時間は含めない */
export function actualSec(st) {
  if (st.startedAt == null || st.endedAt == null || st.status === 'skipped') return null;
  if (st.timer) return Math.round(elapsed(st.timer, st.endedAt) / 1000);
  return Math.round((st.endedAt - st.startedAt) / 1000);
}

/** 終わったセッションから製パン記録を作る */
export function toBake(s, { id }) {
  return {
    id, sessionId: s.id, recipeId: s.recipeId, recipeVersion: s.recipeVersion ?? null, versionId: s.versionId ?? null, versionLabel: s.versionLabel ?? null, name: s.name, pieces: s.pieces,
    date: s.finishedAt ?? s.startedAt, startedAt: s.startedAt, finishedAt: s.finishedAt,
    rating: 0, comment: '', ingredients: s.ingredients,
    steps: s.steps.map((st) => ({
      name: st.name, kind: st.kind, temp: st.temp, plannedSec: st.sec, actualSec: actualSec(st),
      status: st.status, check: st.checks.at(-1)?.state ?? null,
      // 計画値と実測値(Ver.3.2 §11)。時間はタイマーから自動で、温度は入れたときだけ
      ...(st.tempTo != null ? { tempTo: st.tempTo } : {}), ...(st.actualTemp != null ? { actualTemp: st.actualTemp } : {}),
      ...(st.minSec != null ? { minSec: st.minSec } : {}), ...(st.maxSec != null ? { maxSec: st.maxSec } : {}),
      ...(st.startedAt != null ? { startedAt: st.startedAt } : {}), ...(st.endedAt != null ? { endedAt: st.endedAt } : {}),
    })),
    notes: s.notes, oven: '', roomTemp: null, doughTemp: s.steps.find((st) => st.kind === 'mix' && st.actualTemp != null)?.actualTemp ?? null,
  };
}
