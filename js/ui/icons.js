// 線の太さをそろえた 24px のアイコン。
import { raw } from './html.js';

const P = {
  home: '<path d="M4 11.2 12 4.6l8 6.6"/><path d="M6 9.8V19h12V9.8"/>',
  recipe: '<path d="M6.5 4H19v16H6.5A1.5 1.5 0 0 1 5 18.5v-13A1.5 1.5 0 0 1 6.5 4Z"/><path d="M9 4v16M12.5 9H16M12.5 12.5H16"/>',
  loaf: '<path d="M3.2 14.6c0-4.2 3.9-7.6 8.8-7.6s8.8 3.4 8.8 7.6c0 1.9-1.3 2.9-3 2.9H6.2c-1.7 0-3-1-3-2.9Z"/><path d="m8 9.2 1.6 3.4M12 8.4l1.6 3.4M16 9.4l1.4 3"/>',
  gallery: '<path d="M4 4h7v9H4zM14 4h6v6h-6zM4 16h7v4H4zM14 13h6v7h-6z"/>',
  more: '<circle cx="6" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="18" cy="12" r="1.2"/>',
  settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  search: '<circle cx="11" cy="11" r="6"/><path d="m15.6 15.6 4.4 4.4"/>',
  heart: '<path d="M12 19.5S4.5 15 4.5 9.7A3.9 3.9 0 0 1 12 8a3.9 3.9 0 0 1 7.5 1.7c0 5.3-7.5 9.8-7.5 9.8Z"/>',
  back: '<path d="M14.5 5.5 8 12l6.5 6.5"/>', next: '<path d="M9.5 5.5 16 12l-6.5 6.5"/>', down: '<path d="m6 9.5 6 6 6-6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>', close: '<path d="m6 6 12 12M18 6 6 18"/>', check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  play: '<path d="M8 5.5v13l10.5-6.5Z"/>', pause: '<path d="M8.5 5.5v13M15.5 5.5v13"/>', skip: '<path d="M6 5.5v13l9-6.5ZM18 5.5v13"/>',
  camera: '<path d="M4 8h3.5L9 5.5h6L16.5 8H20v11H4Z"/><circle cx="12" cy="13" r="3.4"/>',
  image: '<path d="M4 5h16v14H4Z"/><path d="m4 16 4.5-4.5 4 4 2.5-2.5 5 5"/><circle cx="15.5" cy="9" r="1.2"/>',
  note: '<path d="M5 19.5h14"/><path d="m6.5 15.8.6-3.1 8.4-8.4 2.5 2.5-8.4 8.4Z"/>',
  timer: '<circle cx="12" cy="13.5" r="7"/><path d="M12 9.5v4l2.5 1.8M9.5 3.5h5"/>',
  snow: '<path d="M12 3.5v17M4.6 7.75l14.8 8.5M19.4 7.75 4.6 16.25"/><path d="m9.5 5 2.5 2 2.5-2M9.5 19l2.5-2 2.5 2"/>',
  cart: '<path d="M3.5 5H6l2 10h9.5l2-7.5H6.6"/><circle cx="9.5" cy="18.5" r="1.2"/><circle cx="16" cy="18.5" r="1.2"/>',
  chart: '<path d="M4 20h16M7 16.5v-5M12 16.5V5.5M17 16.5V9"/>',
  calendar: '<path d="M4.5 6h15v13.5h-15ZM4.5 10.5h15M8.5 3.8V8M15.5 3.8V8"/>',
  calc: '<path d="M6 3.8h12v16.4H6Z"/><path d="M9 7.5h6M9 12h.01M12 12h.01M15 12h.01M9 16h.01M12 16h.01M15 16h.01"/>',
  jar: '<path d="M7.5 4h9v3h-9ZM7 7h10l1 3v10H6V10Z"/><path d="M6 13h12"/>',
  book: '<path d="M12 6.5C10 5 7.5 4.6 4.5 4.8v13.4c3-.2 5.5.2 7.5 1.7 2-1.5 4.500-1.900 7.500-1.700V4.800C16.500 4.600 14 5 12 6.500ZM12 6.500v13.400"/>',
  drop: '<path d="M12 4s5.800 6.300 5.800 10.300a5.800 5.800 0 0 1-11.600 0C6.200 10.300 12 4 12 4Z"/>',
  scale: '<path d="M5 20h14l-1.500-9h-11ZM6 7.500h12M12 7.500V11"/><path d="M12 17v-2.500"/>',
  trash: '<path d="M5 7h14M9.500 7V4.500h5V7M7 7l.8 12.500h8.400L17 7M10.500 10.500v5.500M13.500 10.500v5.500"/>',
  bell: '<path d="M6.500 16.500V11a5.500 5.500 0 0 1 11 0v5.500l1.500 1.500H5ZM10.500 20.500h3"/>',
  undo: '<path d="M8.500 5 4.500 9l4 4"/><path d="M5 9h9a5 5 0 0 1 0 10H9.500"/>',
  share: '<path d="M12 14.500V4M8 7.500 12 3.500l4 4M5.500 12.500V20h13v-7.500"/>',
  down2: '<path d="M12 4v10.500M8 11l4 4 4-4M5 20h14"/>', up2: '<path d="M12 15.500V5M8 8.500l4-4 4 4M5 20h14"/>',
  sync: '<path d="M5 12a7 7 0 0 1 12-4.900L19.500 9.500M19 12a7 7 0 0 1-12 4.900L4.500 14.500M19.500 5v4.500H15M4.500 19v-4.500H9"/>',
  list: '<path d="M9 6.500h11M9 12h11M9 17.500h11M4.500 6.500h.01M4.500 12h.01M4.500 17.500h.01"/>',
  flag: '<path d="M6 20.500V4.500h11l-2 4 2 4H6"/>',
  info: '<circle cx="12" cy="12" r="8.500"/><path d="M12 11v5.500M12 7.600v.1"/>',
  star: '<path d="m12 4.500 2.300 4.700 5.200.8-3.750 3.650.9 5.150L12 16.350 7.350 18.800l.9-5.150L4.500 10l5.200-.8Z"/>',
};
export const icon = (name, cls = '') => raw(`<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[name] ?? ''}</svg>`);

/** 5 段階評価の印(焼き色のついた丸パン) */
export const pips = (n, max = 5) => raw(`<span class="pips" role="img" aria-label="評価 ${n} / ${max}">${Array.from({ length: max }, (_, i) => `<i class="${i + 1 <= n ? 'on' : i + 0.5 <= n ? 'half' : ''}"></i>`).join('')}</span>`);
