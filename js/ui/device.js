// 端末の機能:画面スリープ防止・音・振動・通知。使えない端末では何もしない(アプリは止めない)。
import * as db from '../data/db.js';

// ---- 画面スリープ防止
let wanted = false;
let lock = null;
export const wakeSupported = 'wakeLock' in navigator;
export const wakeActive = () => !!lock;

async function acquire() {
  if (!wanted || lock || document.hidden || !wakeSupported || !db.setting('wake', true)) return;
  try {
    lock = await navigator.wakeLock.request('screen');
    lock.addEventListener('release', () => { lock = null; document.dispatchEvent(new Event('bakelog:wake')); });
  } catch { lock = null; }                                       // 省電力モードなどで断られることがある
  document.dispatchEvent(new Event('bakelog:wake'));
}
export function keepAwake(on) {
  wanted = on;
  if (on) acquire(); else { lock?.release(); lock = null; }
}
document.addEventListener('visibilitychange', acquire);          // 画面を離れると解除されるので取り直す

// ---- 音。最初のタップで有効になる
let audio;
export function unlockAudio() {
  if (!audio && 'AudioContext' in window) audio = new AudioContext();
  audio?.resume?.().catch(() => {});
}
addEventListener('pointerdown', unlockAudio, { passive: true });

/** ベルのような 3 音を 2 回 */
export function chime() {
  if (!audio || !db.setting('sound', true)) return;
  const t0 = audio.currentTime + 0.02;
  [0, 0.22, 0.44, 1.1, 1.32, 1.54].forEach((d, i) => {
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = 'sine';
    o.frequency.value = [784, 988, 1175][i % 3];
    g.gain.setValueAtTime(0, t0 + d);
    g.gain.linearRampToValueAtTime(0.35, t0 + d + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + d + 0.7);
    o.connect(g).connect(audio.destination);
    o.start(t0 + d);
    o.stop(t0 + d + 0.75);
  });
}
export const buzz = (p = 12) => { if (db.setting('vibrate', true)) navigator.vibrate?.(p); };

// ---- 通知
export const notifySupported = 'Notification' in window && 'serviceWorker' in navigator;
export const notifyState = () => (notifySupported ? Notification.permission : 'unsupported');
export async function askNotify() {
  if (!notifySupported) return 'unsupported';
  const r = await Notification.requestPermission();
  await db.setSetting('notify', r === 'granted');
  return r;
}
export async function notify(title, body, tag, url = '') {
  if (!notifySupported || Notification.permission !== 'granted' || !db.setting('notify', true)) return;
  const reg = await navigator.serviceWorker.getRegistration();
  await reg?.showNotification(title, { body, tag, renotify: true, requireInteraction: true, icon: 'icons/icon-192.png', badge: 'icons/badge-96.png', data: { url } });
}

export const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
