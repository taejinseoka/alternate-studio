'use strict';
/* =====================================================================
   Alternate Studio — monta prints de redes sociais pra AUs
   Formatos: WhatsApp, iMessage, Twitter. Traduções ficam em i18n.js.
   Tudo fica salvo no navegador (IndexedDB). Sem servidor.
   ===================================================================== */

const $ = (s, el = document) => el.querySelector(s);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = s => esc(s).replace(/\s*\/\/\s*/g, '<br>');
const fmtX = s => fmt(s).replace(/(^|[\s>])([@#][\p{L}\p{N}_]+)/gu, '$1<span class="x-link">$2</span>');
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim().replace(/^@/, '');
const isMobile = () => matchMedia('(max-width:860px)').matches;
const hash = s => { let h = 7; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) | 0; return Math.abs(h); };
const slug = s => norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'au';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const cfmt = n => new Intl.NumberFormat(LOCALE(), { notation: 'compact', maximumFractionDigits: 1 }).format(n);

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2400);
}

/* ---------------- Banco de dados (IndexedDB) ---------------- */
const DB = {
  db: null,
  open() {
    return new Promise((res, rej) => {
      const r = indexedDB.open('austudio', 2);
      r.onupgradeneeded = () => {
        const d = r.result;
        if (!d.objectStoreNames.contains('aus')) d.createObjectStore('aus', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('imgs')) d.createObjectStore('imgs', { keyPath: 'id' }).createIndex('au', 'au');
        if (!d.objectStoreNames.contains('lib')) d.createObjectStore('lib', { keyPath: 'id' });
      };
      r.onsuccess = () => { this.db = r.result; res(); };
      r.onerror = () => rej(r.error);
    });
  },
  store(name, mode = 'readonly') { return this.db.transaction(name, mode).objectStore(name); },
  req(r) { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); },
  all(name) { return this.req(this.store(name).getAll()); },
  get(name, k) { return this.req(this.store(name).get(k)); },
  put(name, v) { return this.req(this.store(name, 'readwrite').put(v)); },
  del(name, k) { return this.req(this.store(name, 'readwrite').delete(k)); },
  imgsOf(au) { return this.req(this.store('imgs').index('au').getAll(au)); },
};

/* ---------------- Estado ---------------- */
let AU = null;        // AU aberta
let IMGS = {};        // n -> {id, au, n, src, w, h}
let speaker = null;   // id de quem está falando no compositor

const curPrint = () => AU.prints[AU.cur] || AU.prints[0];

/* ---------------- Ícones ---------------- */
const SV = (d, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" ${extra}>${d}</svg>`;
const I = {
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M15 4.5 7.5 12l7.5 7.5"/></svg>',
  video: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><rect x="2" y="6" width="14" height="12" rx="3"/><path d="m16 10.5 6-3.5v10l-6-3.5z"/></svg>',
  phone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 4v16M4 12h16"/></svg>',
  camera: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M3 8.5A2.5 2.5 0 0 1 5.5 6h2l1.5-2h6l1.5 2h2A2.5 2.5 0 0 1 21 8.5v9a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z"/><circle cx="12" cy="13" r="3.8"/></svg>',
  mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><rect x="9" y="2.5" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3.5"/></svg>',
  sticker: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M20 13.5V7a3 3 0 0 0-3-3H7a3 3 0 0 0-3 3v10a3 3 0 0 0 3 3h6.5z"/><path d="M13.5 20v-3.5a3 3 0 0 1 3-3H20"/></svg>',
  play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15l12.5-7.5z"/></svg>',
  ban: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="m5.6 5.6 12.8 12.8"/></svg>',
  chev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="m9 5 7 7-7 7"/></svg>',
  signal: '<svg class="sb-sig" viewBox="0 0 18 12" fill="currentColor"><rect x="0" y="7.6" width="3.2" height="4.4" rx=".9"/><rect x="4.9" y="5.1" width="3.2" height="6.9" rx=".9"/><rect x="9.8" y="2.6" width="3.2" height="9.4" rx=".9"/><rect x="14.7" y="0" width="3.2" height="12" rx=".9"/></svg>',
  wifi: '<svg class="sb-wifi" viewBox="0 0 17 12" fill="currentColor"><path d="M8.5 2.3c2.5 0 4.8 1 6.5 2.6l1.3-1.3A11 11 0 0 0 8.5.4 11 11 0 0 0 .7 3.6L2 4.9a9.2 9.2 0 0 1 6.5-2.6z"/><path d="M8.5 5.9c1.5 0 2.9.6 4 1.6l1.3-1.3a7.5 7.5 0 0 0-5.3-2.2 7.5 7.5 0 0 0-5.3 2.2l1.3 1.3a5.7 5.7 0 0 1 4-1.6z"/><path d="M8.5 9.4c.6 0 1.1.2 1.5.6l-1.5 1.6L7 10c.4-.4.9-.6 1.5-.6z"/></svg>',
  /* Twitter */
  xback: SV('<path d="M19 12H5M11 6l-6 6 6 6"/>', 'stroke-width="2"'),
  xreply: SV('<path d="M4 11.5a7.5 7.5 0 0 1 7.5-7.5h1A7.5 7.5 0 0 1 20 11.5c0 4.2-3.5 7-7.6 7H11l-5 3v-4.1A7.4 7.4 0 0 1 4 11.5z"/>'),
  xrt: SV('<path d="m4 8 3-3 3 3M7 5v10a3 3 0 0 0 3 3h4M20 16l-3 3-3-3M17 19V9a3 3 0 0 0-3-3h-4"/>'),
  xheart: SV('<path d="M12 20s-7.5-4.4-7.5-10.1A4.4 4.4 0 0 1 12 7a4.4 4.4 0 0 1 7.5 2.9C19.5 15.6 12 20 12 20z"/>'),
  xheartF: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 20s-7.5-4.4-7.5-10.1A4.4 4.4 0 0 1 12 7a4.4 4.4 0 0 1 7.5 2.9C19.5 15.6 12 20 12 20z"/></svg>',
  xviews: SV('<path d="M5 20V10M10 20V4M15 20v-8M20 20v-5"/>'),
  xbook: SV('<path d="M6.5 3.5h11v17l-5.5-4-5.5 4z"/>'),
  xshare: SV('<path d="M12 3v12M7 8l5-5 5 5M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5"/>'),
  more: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/></svg>',
  badge: '<svg class="x-badge" viewBox="0 0 24 24"><path fill="#1d9bf0" d="M12 1.8l2.4 1.9 3-.4 1.1 2.8 2.8 1.1-.4 3 1.9 2.4-1.9 2.4.4 3-2.8 1.1-1.1 2.8-3-.4L12 22.2l-2.4-1.9-3 .4-1.1-2.8-2.8-1.1.4-3L1.2 12l1.9-2.4-.4-3 2.8-1.1L6.6 2.7l3 .4z"/><path fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="m8 12.2 2.7 2.7L16.2 9.3"/></svg>',
  lock: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 10V7.5a5 5 0 0 1 10 0V10h.5A1.5 1.5 0 0 1 19 11.5v8a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19.5v-8A1.5 1.5 0 0 1 6.5 10zm2 0h6V7.5a3 3 0 0 0-6 0z"/></svg>',
  pin: SV('<path d="M9 4h6l-1 6 3 3H7l3-3zM12 13v7"/>'),
  place: SV('<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>'),
  link: SV('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'),
  cal: SV('<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>'),
  search: SV('<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.4-4.4"/>', 'stroke-width="2"'),
  home: SV('<path d="M3.5 10.5 12 4l8.5 6.5V20a1 1 0 0 1-1 1H15v-6H9v6H4.5a1 1 0 0 1-1-1z"/>'),
  bell: SV('<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0"/>'),
  mail: SV('<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m3.5 6.5 8.5 6.5 8.5-6.5"/>'),
  people: SV('<circle cx="9" cy="8.5" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 5.2a3.5 3.5 0 0 1 0 6.6M18 14.2a6.5 6.5 0 0 1 3.5 5.8"/>'),
  gear: SV('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
  info: SV('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.5v.5"/>', 'stroke-width="2"'),
  image: SV('<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.8"/><path d="m20.5 16-5-5L6 19.5"/>'),
  send: SV('<path d="M4 12 20 4l-4 16-4-6.5zM12 13.5 20 4"/>'),
  person: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="8" r="4.2"/><path d="M3.5 21a8.5 8.5 0 0 1 17 0z"/></svg>',
  rtBold: SV('<path d="m4 8 3-3 3 3M7 5v10a3 3 0 0 0 3 3h4M20 16l-3 3-3-3M17 19V9a3 3 0 0 0-3-3h-4"/>', 'stroke-width="2.6"'),
};
const TICK = {
  read: '<svg viewBox="0 0 18 11" fill="none" stroke="var(--wa-tick)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M1 6l3.2 3.2L11 1.8M7.6 8.6l.6.6L15.8 1.8"/></svg>',
  delivered: '<svg viewBox="0 0 18 11" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M1 6l3.2 3.2L11 1.8M7.6 8.6l.6.6L15.8 1.8"/></svg>',
  sent: '<svg viewBox="0 0 18 11" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6l3.2 3.2L14 1.8"/></svg>',
};

/* ---------------- Avatares e imagens ---------------- */
const PALETTE = ['#e542a3', '#1f7aec', '#e2780b', '#15a05a', '#8b5cf6', '#dc2626', '#0e9fbf', '#c2410c'];
function charColor(c) {
  const i = AU.chars.indexOf(c);
  return PALETTE[(i < 0 ? hash(c.name) : i) % PALETTE.length];
}
/* fotos automáticas (inicial do nome) nos tons da paleta do site */
const AV_COLORS = ['#5c1f31', '#8c80b5', '#241d37', '#95805f', '#7d3149', '#6b5f99', '#a796c4', '#3a2f52'];
function initials(name, idx = -1) {
  const hue = hash(name) % 360;
  const l = esc(([...String(name || '?').trim()][0] || '?').toUpperCase());
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="${AV_COLORS[(idx >= 0 ? idx : hue) % AV_COLORS.length]}"/><text x="50" y="50" dy=".35em" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" font-size="44" fill="#f1e8f1">${l}</text></svg>`);
}
const avatarSrc = c => (c && c.avatar && IMGS[c.avatar]) ? IMGS[c.avatar].src : initials(c ? c.name : '?', c && AU ? AU.chars.indexOf(c) : -1);
/* como o personagem `c` aparece no celular de `viewer` (nome salvo / foto diferente) */
const hasDiff = c => c.diff !== undefined ? c.diff : Object.values(c.contacts || {}).some(x => x.on !== false);
const contactOf = (c, viewer) => {
  if (!viewer || !c || !hasDiff(c)) return {};
  const ct = c.contacts && c.contacts[viewer.id];
  return ct && ct.on !== false ? ct : {};
};
const seenName = (c, viewer) => contactOf(c, viewer).name || c.name;
const seenAvatar = (c, viewer) => { const a = contactOf(c, viewer).avatar; return a && IMGS[a] ? IMGS[a].src : avatarSrc(c); };
function imgTag(n) {
  const im = IMGS[n];
  if (!im) return `<div class="missing">${esc(T('photoMissing', { n: n ?? '?' }))}</div>`;
  return `<img src="${im.src}" width="${im.w}" height="${im.h}" alt="">`;
}

function readImage(file, max = 1280) {
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => {
      const im = new Image();
      im.onload = () => {
        const s = Math.min(1, max / Math.max(im.width, im.height));
        const cv = document.createElement('canvas');
        cv.width = Math.round(im.width * s); cv.height = Math.round(im.height * s);
        cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
        let src = cv.toDataURL('image/webp', 0.88);
        if (!src.startsWith('data:image/webp')) src = cv.toDataURL('image/png');
        res({ src, w: cv.width, h: cv.height });
      };
      im.onerror = () => rej(new Error('imagem inválida'));
      im.src = fr.result;
    };
    fr.onerror = () => rej(fr.error);
    fr.readAsDataURL(file);
  });
}
async function addImages(files) {
  const list = [...files].filter(f => f.type.startsWith('image/'));
  const added = [];
  for (const f of list) {
    try {
      const { src, w, h } = await readImage(f);
      const n = AU.nextImg++;
      const rec = { id: `${AU.id}:${n}`, au: AU.id, n, src, w, h };
      await DB.put('imgs', rec);
      IMGS[n] = rec; added.push(n);
    } catch (e) { console.error(e); }
  }
  if (added.length) { scheduleSave(); renderGallery(); toast(added.length === 1 ? T('photoAdded', { n: added[0] }) : T('photosAdded', { n: added.length })); }
  return added;
}

/* ---------------- Formatos e ajustes ---------------- */
const isGroup = g => g('chatType') === 'group';
const scr = g => g('screen');
const COMMON_TOP = [
  { k: 'pov', l: 'fPov', t: 'char', d: '' },
  { k: 'chatType', l: 'fType', t: 'select', o: [['dm', 'optDm'], ['group', 'optGroup']], d: 'dm' },
  { k: 'contact', l: 'fTalkingTo', t: 'char', d: '', when: g => !isGroup(g) },
  { k: 'groupName', l: 'fGroupName', t: 'text', d: '', ph: 'groupDefault', when: isGroup },
  { k: 'groupPhoto', l: 'fGroupPhoto', t: 'img', d: '', when: isGroup },
];
// vazio = hora de agora (ao vivo)
const nowHM = () => { const n = new Date(); return String(n.getHours()).padStart(2, '0') + ':' + String(n.getMinutes()).padStart(2, '0'); };
const F_TIME = { k: 'time', l: 'fTime', t: 'text', d: () => nowHM() };
const F_BAT = { k: 'battery', l: 'fBattery', t: 'number', d: '80' };
const F_SCREENS = d => ({ k: 'screens', l: 'fScreens', t: 'select', wide: true, d, o: [['auto', 'scAuto'], ['manual', 'scManual'], ['long', 'scLong']] });
const COMMON_BOTTOM = [{ k: 'unread', l: 'fUnread', t: 'text', d: '', ph: 'exUnread' }, F_TIME, F_BAT, F_SCREENS('auto')];
// igual ao app do X: data curta (10/12/26)
const todayStr = () => new Intl.DateTimeFormat(LOCALE(), { day: '2-digit', month: '2-digit', year: '2-digit' }).format(new Date());

const FORMATS = {
  whatsapp: {
    label: 'WhatsApp', short: 'WA', color: '#5c1f31', chat: true,
    fields: [...COMMON_TOP,
      { k: 'status', l: 'fStatus', t: 'select', d: 'online', when: g => !isGroup(g),
        o: [['online', 'stOnline'], ['typing', 'stTyping'], ['recording', 'stRecording'], ['seen', 'stSeen']] },
      { k: 'seenDay', l: 'fSeenDay', t: 'select', d: 'hoje', when: g => !isGroup(g) && g('status') === 'seen',
        o: [['hoje', 'today'], ['ontem', 'yesterday'], ['data', 'otherDate']] },
      { k: 'seenDate', l: 'fDate', t: 'text', d: '', ph: 'ex: 12/03', when: g => !isGroup(g) && g('status') === 'seen' && g('seenDay') === 'data' },
      { k: 'seenTime', l: 'fAt', t: 'text', d: '21:40', when: g => !isGroup(g) && g('status') === 'seen' },
      { k: 'ticks', l: 'fTicks', t: 'select', o: [['read', 'tkRead'], ['delivered', 'tkDelivered'], ['sent', 'tkSent']], d: 'read' },
      ...COMMON_BOTTOM,
      { k: 'dark', l: 'fDark', t: 'toggle', d: true }],
    render: waPhone,
  },
  imessage: {
    label: 'iMessage', short: 'iMsg', color: '#8c80b5', chat: true,
    fields: [...COMMON_TOP,
      { k: 'receipt', l: 'fReceipt', t: 'select', o: [['delivered', 'rcDelivered'], ['read', 'rcRead'], ['none', 'rcNone']], d: 'delivered' },
      ...COMMON_BOTTOM,
      { k: 'dark', l: 'fDark', t: 'toggle', d: false }],
    render: imPhone,
  },
  twitter: {
    label: 'Twitter', short: 'TW', color: '#241d37',
    fields: [
      { k: 'screen', l: 'fScreen', t: 'select', wide: true, d: 'tweet',
        o: [['tweet', 'scrTweet'], ['timeline', 'scrTimeline'], ['profile', 'scrProfile'], ['notif', 'scrNotif'], ['dm', 'scrDM']] },
      { k: 'pov', l: 'fAccount', t: 'char', d: '' },
      { k: 'contact', l: 'fTalkingTo', t: 'char', d: '', when: g => scr(g) === 'dm' },
      { k: 'profileOf', l: 'fProfileOf', t: 'char', d: '', when: g => scr(g) === 'profile' },
      { k: 'date', l: 'fDate', t: 'text', d: () => todayStr(), when: g => scr(g) === 'tweet' },
      { k: 'tlTab', l: 'fTlTab', t: 'select', d: 'foryou', o: [['foryou', 'xForYou'], ['following', 'xFollowing']], when: g => scr(g) === 'timeline' },
      { k: 'nums', l: 'fNums', t: 'select', d: 'zero', o: [['zero', 'numZero'], ['few', 'numFew'], ['many', 'numMany']], when: g => !['dm', 'notif'].includes(scr(g)) },
      F_TIME, F_BAT,
      F_SCREENS('long'),
      { k: 'statusbar', l: 'fStatusbar', t: 'toggle', d: true },
      { k: 'dark', l: 'fDark', t: 'toggle', d: false }],
    render: xPhone,
  },
  narr: {
    label: 'Narração', short: 'Narr', color: '#5c1f31',
    single: () => true,
    fields: [
      { k: 'bg', l: 'fNarrBg', t: 'color', wide: true, d: '#241d37' },
      { k: 'font', l: 'fNarrFont', t: 'select', d: 'type', o: [['type', 'nfType'], ['serif', 'nfSerif'], ['sans', 'nfSans']] },
      { k: 'size', l: 'fNarrSize', t: 'select', d: 'm', o: [['s', 'nsS'], ['m', 'nsM'], ['l', 'nsL']] },
      { k: 'pos', l: 'fNarrPos', t: 'select', d: 'mid', o: [['top', 'posTop'], ['mid', 'posMid'], ['bot', 'posBot']] },
      { k: 'align', l: 'fNarrAlign', t: 'select', d: 'center', o: [['left', 'alLeft'], ['center', 'alCenter']] }],
    render: narrPhone,
  },
  instagram: {
    label: 'Instagram', short: 'IG', color: '#95805f',
    single: g => ['story', 'profile'].includes(scr(g)),
    fields: [
      { k: 'screen', l: 'fScreen', t: 'select', wide: true, d: 'dm',
        o: [['dm', 'scrDM'], ['profile', 'scrProfile'], ['story', 'scrStory'], ['post', 'scrPost']] },
      { k: 'pov', l: 'fAccount', t: 'char', d: '' },
      // DM
      { k: 'contact', l: 'fTalkingTo', t: 'char', d: '', when: g => scr(g) === 'dm' },
      { k: 'active', l: 'fActive', t: 'text', d: '', ph: 'igActivePh', when: g => scr(g) === 'dm' },
      { k: 'seen', l: 'fSeen', t: 'toggle', d: true, when: g => scr(g) === 'dm' },
      // perfil
      { k: 'profileOf', l: 'fProfileOf', t: 'char', d: '', when: g => scr(g) === 'profile' },
      { k: 'follow', l: 'fFollowState', t: 'select', d: 'follow', o: [['follow', 'flFollow'], ['following', 'flFollowing'], ['requested', 'flRequested']], when: g => scr(g) === 'profile' },
      { k: 'grid', l: 'fGrid', t: 'imgs', wide: true, d: [], when: g => scr(g) === 'profile' },
      // story
      { k: 'storyOf', l: 'fStoryOf', t: 'char', d: '', when: g => scr(g) === 'story' },
      { k: 'storyImg', l: 'fStoryImg', t: 'img', d: '', when: g => scr(g) === 'story' },
      { k: 'ago', l: 'fAgo', t: 'text', d: '2 h', when: g => scr(g) === 'story' },
      { k: 'segs', l: 'fSegs', t: 'number', d: '1', when: g => scr(g) === 'story' },
      { k: 'cf', l: 'fCF', t: 'toggle', d: false, when: g => scr(g) === 'story' },
      { k: 'storyText', l: 'fStoryText', t: 'area', wide: true, d: '', when: g => scr(g) === 'story' },
      { k: 'textStyle', l: 'fTextStyle', t: 'select', d: 'plain', o: [['plain', 'tsPlain'], ['box', 'tsBox'], ['dark', 'tsDark']], when: g => scr(g) === 'story' && g('storyText') },
      { k: 'textPos', l: 'fTextPos', t: 'select', d: 'mid', o: [['top', 'posTop'], ['mid', 'posMid'], ['bot', 'posBot']], when: g => scr(g) === 'story' && g('storyText') },
      { k: 'music', l: 'fMusic', t: 'select', d: 'none', o: [['none', 'muNone'], ['top', 'muTop'], ['sticker', 'muSticker']], when: g => scr(g) === 'story' },
      { k: 'song', l: 'fSong', t: 'text', d: '', when: g => scr(g) === 'story' && g('music') !== 'none' },
      { k: 'artist', l: 'fArtist', t: 'text', d: '', when: g => scr(g) === 'story' && g('music') !== 'none' },
      { k: 'songCover', l: 'fSongCover', t: 'img', d: '', when: g => scr(g) === 'story' && g('music') === 'sticker' },
      // post
      { k: 'postOf', l: 'fPostOf', t: 'char', d: '', when: g => scr(g) === 'post' },
      { k: 'postImgs', l: 'fPostImgs', t: 'imgs', wide: true, d: [], when: g => scr(g) === 'post' },
      { k: 'postIdx', l: 'fPostIdx', t: 'number', d: '1', when: g => scr(g) === 'post' && (g('postImgs') || []).length > 1 },
      { k: 'caption', l: 'fCaption', t: 'area', wide: true, d: '', when: g => scr(g) === 'post' },
      { k: 'likedBy', l: 'fLikedBy', t: 'char', d: '', when: g => scr(g) === 'post' },
      { k: 'likes', l: 'fLikes', t: 'text', d: '', ph: 'autoPh', when: g => scr(g) === 'post' },
      { k: 'postDate', l: 'fPostDate', t: 'text', d: () => T('ig2d'), when: g => scr(g) === 'post' },
      { k: 'iliked', l: 'fILiked', t: 'toggle', d: false, when: g => scr(g) === 'post' },
      F_TIME, F_BAT,
      { ...F_SCREENS('auto'), when: g => ['dm', 'post'].includes(scr(g)) },
      { k: 'dark', l: 'fDark', t: 'toggle', d: false }],
    render: igPhone,
  },
};
function getter(p) {
  const F = FORMATS[p.fmt] || FORMATS.whatsapp;
  const g = k => {
    if (p.s[k] !== undefined) return p.s[k];
    const f = F.fields.find(f => f.k === k);
    if (!f) return undefined;
    return typeof f.d === 'function' ? f.d(g) : f.d;
  };
  return g;
}
const isChatPrint = p => FORMATS[p.fmt].chat || (['twitter', 'instagram'].includes(p.fmt) && getter(p)('screen') === 'dm');
const isIgSetup = p => p.fmt === 'instagram' && ['story', 'profile'].includes(getter(p)('screen'));

/* ---------------- Roteiro: ler e escrever ---------------- */
function keyOf(c) {
  if (c.ghost) return c.name;
  const name = String(c.name || '').trim() || T('noName');
  const first = name.split(/\s+/)[0];
  const clash = AU.chars.some(o => o !== c && norm(String(o.name).split(/\s+/)[0]) === norm(first));
  return clash ? name.toLowerCase() : first.toLowerCase();
}
function makeFinder(pov) {
  const ghosts = {};
  return key => {
    const k = norm(key);
    if (!k) return null;
    if (k === 'eu' || k === 'me' || k === 'yo') return pov;
    const c = AU.chars.find(c => [c.name, c.handle, c.tw && c.tw.handle, String(c.name || '').split(/\s+/)[0]].some(x => x && norm(x) === k));
    if (c) return c;
    if (/\s/.test(k) || /^\d+$/.test(k) || k.length > 20) return null;
    return ghosts[k] || (ghosts[k] = { id: '?' + k, name: key.trim(), handle: '', ghost: true });
  };
}
const TOKN = {}; // forma normalizada -> chave
for (const [k, forms] of Object.entries(TOK)) forms.forEach(f => TOKN[norm(f)] = k);
const STAT_KEYS = ['likes', 'reposts', 'replies', 'views'];
const FLAG_KEYS = { iliked: 'iliked', irt: 'irt', pinned: 'pinned' };
const KIND_KEYS = ['deleted', 'call', 'vcall', 'nlike', 'nrt', 'nfollow', 'nreply', 'nmention'];

function applyMod(it, mod, find) {
  let m;
  if ((m = mod.match(/^re\s+([^:]+):\s*(.*)$/i))) { it.re = { name: m[1].trim(), text: m[2].trim(), who: find(m[1]) }; return; }
  if ((m = mod.match(/^(cita|quote)\s+([^:]+):\s*(.*)$/i))) { it.quote = { name: m[2].trim(), text: m[3].trim(), who: find(m[2]) }; return; }
  if ((m = mod.match(/^(foto|photo|figurinha|sticker|fig)\s*(\d+)$/i))) { it.kind = /^(fig|sticker)/i.test(m[1]) ? 'sticker' : 'photo'; it.img = +m[2]; return; }
  if ((m = mod.match(/^[aá]udio\s*([\d:]*)$/i))) { it.kind = 'audio'; it.dur = m[1] || '0:15'; return; }
  if ((m = mod.match(/^(rea[cç][aã]o|reaction|reacci[oó]n)\s*(.*)$/i))) { it.react = m[2].trim() || '❤️'; return; }
  if ((m = mod.match(/^(story|historia)\s*(\d+)$/i))) { it.story = +m[2]; return; }
  if ((m = mod.match(/^(data|date|fecha)\s+(.+)$/i))) { it.date = m[2].trim(); return; }
  const nm = norm(mod);
  const exact = TOKN[nm];
  if (exact && FLAG_KEYS[exact]) { it[exact] = true; return; }
  if (exact && KIND_KEYS.includes(exact)) { it.kind = exact; return; }
  // números: {curtidas 450}
  for (const k of STAT_KEYS) {
    for (const f of TOK[k]) {
      const nf = norm(f);
      if (nm.startsWith(nf + ' ')) { (it.st = it.st || {})[k] = mod.slice(f.length).trim(); return; }
    }
  }
  if (/chamada|call|llamada/.test(nm)) it.kind = /video/.test(nm) ? 'vcall' : 'call';
}
function parseScript(text, find, t0) {
  const items = []; let last = null, time = t0 || '';
  for (const raw of String(text).split('\n')) {
    const line = raw.trim(); if (!line) continue;
    let m;
    if (/^={3,}$/.test(line)) { items.push({ type: 'cut' }); continue; }
    if ((m = line.match(/^@\s*(.+)$/))) { time = m[1].trim(); continue; }
    if ((m = line.match(/^-{2,}\s*(.*)$/))) { items.push({ type: 'sep', text: m[1] }); continue; }
    let who = null, body = line;
    if ((m = line.match(/^([^:{}]{1,40}):\s*(.*)$/))) { const c = find(m[1]); if (c) { who = c; body = m[2]; } }
    if (!who) who = last || find('eu');
    last = who;
    const it = { type: 'msg', who, kind: 'text', text: '', time };
    while ((m = body.match(/^\{([^}]*)\}\s*/))) { applyMod(it, m[1].trim(), find); body = body.slice(m[0].length); }
    it.text = body;
    if (it.kind === 'text' && !it.text && !it.quote && !it.story) continue;
    items.push(it);
  }
  return items;
}
const clean = s => String(s).replace(/[{}]/g, '');
function serialize(items, t0) {
  const out = []; let time = t0 || '';
  for (const it of items) {
    if (it.type === 'cut') { out.push('==='); continue; }
    if (it.type === 'sep') { out.push('-- ' + it.text); continue; }
    if (it.time !== time) { out.push('@' + it.time); time = it.time; }
    let mods = '';
    if (KIND_KEYS.includes(it.kind)) mods += `{${tok(it.kind)}} `;
    if (it.re) mods += `{re ${it.re.name}: ${clean(it.re.text)}} `;
    if (it.quote) mods += `{${tok('quote')} ${it.quote.name}: ${clean(it.quote.text)}} `;
    if (it.kind === 'photo') mods += `{${tok('photo')} ${it.img}} `;
    if (it.kind === 'sticker') mods += `{${tok('sticker')} ${it.img}} `;
    if (it.kind === 'audio') mods += `{audio ${it.dur || '0:15'}} `;
    if (it.story) mods += `{${tok('storyre')} ${it.story}} `;
    if (it.react) mods += `{${tok('react')} ${clean(it.react)}} `;
    if (it.date) mods += `{${tok('date')} ${clean(it.date)}} `;
    for (const k of STAT_KEYS) if (it.st && it.st[k] != null && String(it.st[k]).trim() !== '') mods += `{${tok(k)} ${clean(it.st[k])}} `;
    for (const k of Object.keys(FLAG_KEYS)) if (it[k]) mods += `{${tok(k)}} `;
    out.push((keyOf(it.who) + ': ' + mods + (it.text || '')).trimEnd());
  }
  return out.join('\n');
}

function buildCtx(p) {
  const g = getter(p);
  const byId = id => AU.chars.find(c => c.id === id);
  const pov = byId(g('pov')) || AU.chars[0] || { id: '_eu', name: 'Eu', handle: '' };
  const find = makeFinder(pov);
  const items = parseScript(p.script || '', find, g('time'));
  items.forEach((it, i) => it.i = i);
  let contact = byId(g('contact'));
  if (!contact) {
    const m = items.find(i => i.type === 'msg' && i.who.id !== pov.id);
    contact = m ? m.who : (AU.chars.find(c => c.id !== pov.id) || pov);
  }
  if (p.fmt === 'twitter' && g('screen') === 'profile') items.push(...pulledTweets(p, byId(g('profileOf')) || pov, items.length));
  const members = [];
  items.forEach(i => { if (i.type === 'msg' && i.who.id !== pov.id && !members.includes(i.who)) members.push(i.who); });
  return { p, g, pov, contact, items, members, group: isGroup(g), find, byId };
}

// tweets que o dono do perfil postou nos outros prints de Twitter da AU (mais novo primeiro)
// cada um guarda de onde veio (src), pra editar no print original
function pulledTweets(p, owner, start) {
  const out = [];
  for (let pi = AU.prints.length - 1; pi >= 0; pi--) {
    const q = AU.prints[pi];
    if (q === p || q.fmt !== 'twitter') continue;
    const sc = getter(q)('screen');
    if (!['tweet', 'timeline'].includes(sc)) continue;
    const qc = buildCtx(q);
    let msgs = qc.items.filter(x => x.type === 'msg');
    if (sc === 'tweet') msgs = msgs.slice(0, 1); // na tela do tweet só o principal; o resto são respostas
    msgs.filter(x => x.who.id === owner.id && !String(x.kind).startsWith('n')).forEach(x => {
      out.push({ ...x, src: { pi, i: x.i }, _nums: qc.g('nums'), i: start + out.length });
    });
  }
  return out;
}

/* ---------------- Peças comuns dos prints ---------------- */
function statusBar(g) {
  const b = Math.max(0, Math.min(100, parseInt(g('battery'), 10) || 0));
  return `<div class="sb"><span>${esc(g('time'))}</span><span class="sb-right">${I.signal}${I.wifi}<span class="sb-bat-wrap"><span class="sb-bat ${b <= 20 ? 'low' : ''}"><span class="sb-bat-fill" style="width:${b}%"></span><span class="sb-bat-num">${b}</span></span><span class="sb-nub"></span></span></span></div>`;
}
function wave(seed) {
  let s = seed * 9301 + 49297, out = '';
  for (let i = 0; i < 30; i++) { s = (s * 9301 + 49297) % 233280; const h = 4 + Math.round((s / 233280) * 18 * (i < 3 || i > 26 ? .4 : 1)); out += `<i style="height:${h}px"></i>`; }
  return `<span class="wave">${out}</span>`;
}
function flags(items, isSys) {
  items.forEach((it, k) => {
    if (it.type !== 'msg') return;
    const same = x => x && x.type === 'msg' && x.who.id === it.who.id && !isSys(x) && !isSys(it);
    it.first = !same(items[k - 1]);
    it.last = !same(items[k + 1]);
  });
}
const memberList = c => [...c.members.map(m => seenName(m, c.pov)), T('you')].join(', ');
const quoteName = (c, re) => re.who && re.who.id === c.pov.id ? T('you') : (re.who ? seenName(re.who, c.pov) : re.name);
const contactTitle = c => c.g('contactName') || seenName(c.contact, c.pov);

/* ---------------- WhatsApp ---------------- */
function waStatus(g) {
  const s = g('status');
  if (s === 'online') return T('stOnline');
  if (s === 'typing') return T('stTyping');
  if (s === 'recording') return T('stRecording');
  if (s === 'seen') {
    const d = g('seenDay') === 'data' ? T('seenOn', { x: g('seenDate') || '—' }) : T(g('seenDay') === 'ontem' ? 'yesterday' : 'today');
    return T('seenText', { d, t: g('seenTime') });
  }
  return s || ''; // prints antigos com texto livre continuam funcionando
}
function waPhone(c, items, o) {
  const g = c.g; flags(items, () => false);
  const title = c.group ? (g('groupName') || T('groupDefault')) : contactTitle(c);
  const av = c.group ? (IMGS[g('groupPhoto')] ? IMGS[g('groupPhoto')].src : initials(title)) : seenAvatar(c.contact, c.pov);
  const sub = c.group ? memberList(c) : waStatus(g);
  const unread = g('unread');
  return `<div class="phone wa ${g('dark') ? 'dark' : ''} ${o.full ? 'full' : ''} ${o.measure ? 'measure' : ''}">
${statusBar(g)}
<div class="wa-head"><span class="wa-back">${I.back}${unread ? `<span class="wa-unread">${esc(unread)}</span>` : ''}</span><img class="av" src="${av}" alt=""><div class="wa-who"><div class="wa-name">${esc(title)}</div>${sub ? `<div class="wa-status">${esc(sub)}</div>` : ''}</div><span class="wa-ico">${I.video}</span><span class="wa-ico">${I.phone}</span></div>
<div class="chat wa-chat">${items.map((it, k) => waItem(c, it, k)).join('')}</div>
<div class="wa-input"><span class="wa-ico">${I.plus}</span><div class="wa-field"><span class="wa-ico">${I.sticker}</span></div><span class="wa-ico">${I.camera}</span><span class="wa-ico">${I.mic}</span></div>
<div class="home"></div></div>`;
}
function waItem(c, it, k) {
  if (it.type === 'sep') return `<div class="wa-day" data-k="${k}"><span>${esc(it.text)}</span></div>`;
  const me = it.who.id === c.pov.id, side = me ? 'me' : 'them';
  const grp = c.group && !me;
  const tick = me ? (TICK[c.g('ticks')] || '') : '';
  const meta = (cls = '', t = tick) => `<span class="wa-meta ${cls}">${esc(it.time)}${t}</span>`;
  const name = grp && it.first ? `<div class="wa-sender" style="color:${charColor(it.who)}">${esc(seenName(it.who, c.pov))}</div>` : '';
  let quote = '';
  if (it.re) {
    const qc = it.re.who && it.re.who.id === c.pov.id ? '#06cf9c' : (c.group && it.re.who ? charColor(it.re.who) : '#a78bfa');
    quote = `<div class="wa-quote" style="--qc:${qc}"><b>${esc(quoteName(c, it.re))}</b><span>${fmt(it.re.text)}</span></div>`;
  }
  const spacer = `<span class="wa-spacer ${me ? 'wide' : ''}"></span>`;
  let inner;
  switch (it.kind) {
    case 'sticker':
      inner = `<div class="wa-sticker">${imgTag(it.img)}</div><div class="wa-pill">${esc(it.time)}${tick}</div>`; break;
    case 'photo':
      inner = `<div class="wa-bubble photo">${name}${quote}<div class="wa-photo">${imgTag(it.img)}</div>${it.text ? `<div class="wa-cap">${fmt(it.text)}${spacer}</div>${meta()}` : meta('on-img')}</div>`; break;
    case 'audio':
      inner = `<div class="wa-bubble">${name}${quote}<div class="wa-audio"><span class="wa-play">${I.play}</span>${wave(it.i + 3)}</div><div class="wa-adur">${esc(it.dur)}</div>${meta()}</div>`; break;
    case 'deleted':
      inner = `<div class="wa-bubble">${name}<span class="wa-del">${I.ban}${T(me ? 'waDeletedMe' : 'waDeleted')}</span>${spacer}${meta('', '')}</div>`; break;
    case 'call': case 'vcall': {
      const v = it.kind === 'vcall';
      inner = `<div class="wa-bubble">${name}<div class="wa-call"><span class="wa-callic ${me ? '' : 'missed'}">${v ? I.video : I.phone}</span><div><b>${T(me ? (v ? 'waVideoCall' : 'waVoiceCall') : (v ? 'waMissedVideo' : 'waMissedVoice'))}</b><small>${T(me ? 'waNoAnswer' : 'waTapBack')}</small></div></div>${meta('', '')}</div>`; break;
    }
    default:
      inner = `<div class="wa-bubble">${name}${quote}<span class="wa-text">${fmt(it.text)}</span>${spacer}${meta()}</div>`;
  }
  return `<div class="wa-row ${side} ${it.first ? 'first' : ''} ${it.last ? 'last' : ''} ${grp ? 'grp' : ''}" data-k="${k}">${grp ? `<div class="wa-av">${it.last ? `<img class="av" src="${seenAvatar(it.who, c.pov)}" alt="">` : ''}</div>` : ''}<div class="wa-col" data-i="${it.i}">${inner}</div></div>`;
}

/* ---------------- iMessage ---------------- */
const imSys = it => it.type === 'msg' && ['deleted', 'call', 'vcall'].includes(it.kind);
function imPhone(c, items, o) {
  const g = c.g; flags(items, imSys);
  const title = c.group ? (g('groupName') || memberList(c)) : contactTitle(c);
  let av;
  if (c.group) {
    av = IMGS[g('groupPhoto')] ? `<img class="av" src="${IMGS[g('groupPhoto')].src}" alt="">`
      : `<div class="im-avs">${(c.members.length ? c.members : [c.contact]).slice(0, 3).map(m => `<img class="av" src="${seenAvatar(m, c.pov)}" alt="">`).join('')}</div>`;
  } else av = `<img class="av" src="${seenAvatar(c.contact, c.pov)}" alt="">`;
  let lastMine = -1;
  items.forEach((it, k) => { if (it.type === 'msg' && it.who.id === c.pov.id && !imSys(it)) lastMine = k; });
  if (lastMine >= 0 && items.slice(lastMine + 1).some(x => x.type === 'msg' && !imSys(x))) lastMine = -1;
  const unread = g('unread');
  return `<div class="phone im ${g('dark') ? 'dark' : ''} ${o.full ? 'full' : ''} ${o.measure ? 'measure' : ''}">
${statusBar(g)}
<div class="im-head"><div class="im-back">${I.back}${unread ? `<span class="im-badge">${esc(unread)}</span>` : ''}</div><div class="im-center">${av}<div class="im-name"><span>${esc(title)}</span>${I.chev}</div></div><div class="im-right">${I.video}</div></div>
<div class="chat im-chat">${items.map((it, k) => imItem(c, it, k, k === lastMine)).join('')}</div>
<div class="im-input"><span class="im-plus">${I.plus}</span><div class="im-field"><span>iMessage</span>${I.mic}</div></div>
<div class="home"></div></div>`;
}
function imItem(c, it, k, receipt) {
  if (it.type === 'sep') {
    const t = esc(it.text).replace(/^(\S+)/, '<b>$1</b>');
    return `<div class="im-sep" data-k="${k}">${t}</div>`;
  }
  const me = it.who.id === c.pov.id;
  if (it.kind === 'deleted') return `<div class="im-sys" data-k="${k}" data-i="${it.i}">${me ? T('imUnsentMe') : esc(T('imUnsent', { n: seenName(it.who, c.pov) }))}</div>`;
  if (it.kind === 'call' || it.kind === 'vcall') {
    const v = it.kind === 'vcall';
    return `<div class="im-sys" data-k="${k}" data-i="${it.i}">${v ? I.video : I.phone}${T(me ? (v ? 'imNoAnswerV' : 'imNoAnswer') : (v ? 'imMissedV' : 'imMissed'))} · ${esc(it.time)}</div>`;
  }
  const grp = c.group && !me;
  const sender = grp && it.first ? `<div class="im-sender">${esc(seenName(it.who, c.pov))}</div>` : '';
  let quote = '';
  if (it.re) {
    const qme = it.re.who && it.re.who.id === c.pov.id;
    quote = `<div class="im-quote ${qme ? 'me' : 'them'}">${fmt(it.re.text)}</div>`;
  }
  const tail = it.last ? 'tail' : '';
  let inner;
  switch (it.kind) {
    case 'photo': inner = `<div class="im-photo">${imgTag(it.img)}</div>${it.text ? `<div class="im-b ${tail}">${fmt(it.text)}</div>` : ''}`; break;
    case 'sticker': inner = `<div class="im-sticker">${imgTag(it.img)}</div>`; break;
    case 'audio': inner = `<div class="im-b im-audio ${tail}">${I.play}${wave(it.i + 3)}<span class="im-dur">${esc(it.dur)}</span></div>`; break;
    default: inner = `<div class="im-b ${tail}">${fmt(it.text)}</div>`;
  }
  let rec = '';
  if (receipt) {
    const r = c.g('receipt');
    if (r === 'delivered') rec = `<div class="im-receipt">${T('imDelivered')}</div>`;
    if (r === 'read') rec = `<div class="im-receipt"><b>${T('imRead')}</b> ${esc(it.time)}</div>`;
  }
  return `<div class="im-row ${me ? 'me' : 'them'} ${it.first ? 'first' : ''} ${grp ? 'grp' : ''}" data-k="${k}">${sender}${quote}<div class="im-line">${grp ? `<div class="im-av">${it.last ? `<img class="av" src="${seenAvatar(it.who, c.pov)}" alt="">` : ''}</div>` : ''}<div class="im-col" data-i="${it.i}">${inner}</div></div>${rec}</div>`;
}

/* ---------------- Twitter ---------------- */
function xUser(c) {
  const t = c.tw || {};
  return {
    name: t.name || c.name,
    handle: String(t.handle || c.handle || norm(c.name).replace(/[^a-z0-9_]/g, '') || 'user').replace(/^@/, ''),
    av: IMGS[t.avatar] ? IMGS[t.avatar].src : avatarSrc(c),
    verified: !!t.verified, priv: !!t.private,
  };
}
const xName = u => `<span class="x-nm">${esc(u.name)}</span>${u.verified ? I.badge : ''}${u.priv ? `<span class="x-lock">${I.lock}</span>` : ''}`;
function autoStats(it, scale, lo = 1) {
  let s = hash((it.text || '') + '|' + it.who.id + '|' + (it.img || ''));
  const r = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
  const hi = Math.log(30000 * scale + 8), l0 = Math.log(Math.min(lo, 30000 * scale));
  const likes = Math.round(Math.exp(l0 + r() * (hi - l0)));
  return { likes, reposts: Math.round(likes * (0.04 + r() * 0.25)), replies: Math.round(likes * (0.02 + r() * 0.12)), views: Math.round(likes * (18 + r() * 50)) + 3 };
}
// zero = sem números; poucos = dezenas; muitos = até dezenas de mil
const NUM_SCALE = { zero: 0, few: .0015, many: 1 };
function stats(it, scale = 1, mode = 'many') {
  mode = it._nums || mode;
  const a = mode === 'zero' ? {} : autoStats(it, scale * (NUM_SCALE[mode] ?? 1), mode === 'many' ? Math.max(1, 400 * scale) : 1);
  const v = k => {
    const own = it.st && it.st[k];
    if (own != null && String(own).trim() !== '') return String(own).trim() === '0' ? '' : esc(own);
    return a[k] ? cfmt(a[k]) : '';
  };
  return { likes: v('likes'), reposts: v('reposts'), replies: v('replies'), views: v('views') };
}
function xActs(it, s, big) {
  return `<div class="x-acts ${big ? 'big' : ''}"><span>${I.xreply}${s.replies}</span><span class="${it.irt ? 'rt' : ''}">${I.xrt}${s.reposts}</span><span class="${it.iliked ? 'liked' : ''}">${it.iliked ? I.xheartF : I.xheart}${s.likes}</span>${big ? `<span>${I.xbook}</span>` : `<span>${I.xviews}${s.views}</span>`}<span class="x-end">${big ? '' : I.xbook}${I.xshare}</span></div>`;
}
function xQuote(c, it) {
  if (!it.quote) return '';
  const q = it.quote, who = q.who;
  const u = who ? xUser(who) : { name: q.name, handle: q.name, av: initials(q.name), verified: false, priv: false };
  return `<div class="x-q"><div class="x-qh"><img class="av" src="${u.av}" alt="">${xName(u)}<span class="x-hd">@${esc(u.handle)}</span></div><div class="x-qt">${fmtX(q.text)}</div></div>`;
}
const xMedia = it => it.kind === 'photo' ? `<div class="x-media">${imgTag(it.img)}</div>` : '';
const threadNext = (c, it) => { const n = c.items[it.i + 1]; return n && n.type === 'msg' && !String(n.kind).startsWith('n') && (n.re ? repliesTo(n, it) : n.who.id === it.who.id); };
// a resposta n responde ao tweet it? (comparando o texto guardado no {re})
const repliesTo = (n, it) => !!(n.re && it.text && n.re.text === clean(it.text).slice(0, 140));
// @ de quem esta resposta responde (só quando não é o tweet principal)
function replyTarget(c, it) {
  if (!it.re) return '';
  const main = c.items.find(x => x.type === 'msg');
  if (c.g('screen') === 'tweet' && main && repliesTo(it, main)) return '';
  const w = it.re.who && !it.re.who.ghost ? it.re.who : null;
  return w ? xUser(w).handle : norm(it.re.name);
}

// tempo desde o tweet, contado pelo relógio do print (ex: 22:28 - 19:10 = 3h)
function xAgo(c, it) {
  const mins = t => { const m = String(t || '').match(/(\d{1,2}):(\d{2})/); return m ? +m[1] * 60 + +m[2] : null; };
  const now = mins(c.g('time')), at = mins(it.time);
  if (now == null || at == null) return it.time || '';
  const d = (now - at + 1440) % 1440;
  return d < 60 ? `${Math.max(1, d)}m` : `${Math.floor(d / 60)}h`;
}
function xTweetRow(c, it, k, opt = {}) {
  const u = xUser(it.who), s = stats(it, opt.scale || 1, c.g('nums'));
  const line = opt.thread !== undefined ? opt.thread : threadNext(c, it);
  const ctx = opt.pinned && it.pinned ? `<div class="x-ctx">${I.pin}<span>${T('xPinned')}</span></div>` : '';
  const reTo = opt.replyTo || replyTarget(c, it);
  const rep = reTo ? `<div class="x-rep">${T('xReplying')} <span class="x-link">@${esc(reTo)}</span></div>` : '';
  return `<div class="x-row ${line ? 'thr' : ''}" data-k="${k}" ${opt.ke != null ? `data-ke="${opt.ke}"` : ''}>${ctx}<div class="x-tw" data-i="${it.i}"><div class="x-rail"><img class="av" src="${u.av}" alt="">${line ? '<i></i>' : ''}</div><div class="x-body"><div class="x-h">${xName(u)}<span class="x-hd">@${esc(u.handle)} · ${esc(it.date || xAgo(c, it))}</span><span class="x-more">${I.more}</span></div>${rep}${it.text ? `<div class="x-text">${fmtX(it.text)}</div>` : ''}${xMedia(it)}${xQuote(c, it)}${xActs(it, s)}</div></div></div>`;
}
function xMain(c, it, k) {
  const u = xUser(it.who), s = stats(it, 1, c.g('nums'));
  return `<div class="x-row x-mainrow" data-k="${k}"><div class="x-main" data-i="${it.i}"><div class="x-mh"><img class="av" src="${u.av}" alt=""><div class="x-mid"><div class="x-h">${xName(u)}</div><div class="x-hd">@${esc(u.handle)}</div></div><span class="x-more">${I.more}</span></div>${it.text ? `<div class="x-text big">${fmtX(it.text)}</div>` : ''}${xMedia(it)}${xQuote(c, it)}<div class="x-meta">${esc(it.time)} · ${esc(it.date || c.g('date'))}${s.views ? ` · <b>${s.views}</b> ${T('xViews')}` : ''}</div>${xActs(it, s, true)}</div></div>`;
}
const xSep = (it, k) => `<div class="x-sep" data-k="${k}">${esc(it.text)}</div>`;
function xNav(active) {
  return `<div class="x-nav">${[I.home, I.search, I.people, I.bell, I.mail].map((ic, i) => `<span class="${i === active ? 'on' : ''}">${ic}</span>`).join('')}</div>`;
}
function xNotifRows(c, items) {
  const out = []; const povU = xUser(c.pov);
  for (let k = 0; k < items.length; k++) {
    const it = items[k];
    if (it.type === 'sep') { out.push(xSep(it, k)); continue; }
    if (it.type !== 'msg') continue;
    if (['nlike', 'nrt', 'nfollow'].includes(it.kind)) {
      // junta notificações iguais seguidas (ex: 3 pessoas curtiram o mesmo post)
      let e = k;
      while (items[e + 1] && items[e + 1].type === 'msg' && items[e + 1].kind === it.kind && (it.kind === 'nfollow' || items[e + 1].text === it.text)) e++;
      const ppl = []; items.slice(k, e + 1).forEach(x => { if (!ppl.includes(x.who)) ppl.push(x.who); });
      const names = ppl.map(p => `<b>${esc(xUser(p).name)}</b>`);
      const who = names.length === 1 ? names[0] : names.length === 2 ? `${names[0]} ${T('and')} ${names[1]}` : `${names[0]} ${esc(T('andOthers', { n: names.length - 1 }))}`;
      const many = ppl.length > 1;
      const verb = { nlike: many ? 'xLikedN' : 'xLiked1', nrt: many ? 'xRtN' : 'xRt1', nfollow: many ? 'xFollowN' : 'xFollow1' }[it.kind];
      const ic = { nlike: `<span class="x-nic like">${I.xheartF}</span>`, nrt: `<span class="x-nic rt">${I.rtBold}</span>`, nfollow: `<span class="x-nic fol">${I.person}</span>` }[it.kind];
      out.push(`<div class="x-row" data-k="${k}" data-ke="${e}"><div class="x-n" data-i="${it.i}">${ic}<div class="x-nb"><div class="x-navs">${ppl.slice(0, 6).map(p => `<img class="av" src="${xUser(p).av}" alt="">`).join('')}</div><div class="x-nt">${who} ${T(verb)}</div>${it.kind !== 'nfollow' && it.text ? `<div class="x-npost">${fmtX(it.text)}</div>` : ''}</div></div></div>`);
      k = e; continue;
    }
    out.push(xTweetRow(c, it, k, { thread: false, replyTo: it.kind === 'nreply' ? povU.handle : null, scale: .05 }));
  }
  return out.join('');
}
function xProfileHead(c) {
  const owner = c.byId(c.g('profileOf')) || c.pov;
  const u = xUser(owner), t = owner.tw || {};
  const cover = IMGS[t.cover] ? `<img class="x-cover" src="${IMGS[t.cover].src}" alt="">` : '<div class="x-cover"></div>';
  let sd = hash(owner.id + owner.name); const r = () => { sd = (sd * 9301 + 49297) % 233280; return sd / 233280; };
  const following = t.following || cfmt(Math.round(80 + r() * 900));
  const followers = t.followers || cfmt(Math.round(Math.exp(r() * Math.log(80000))));
  const mine = owner.id === c.pov.id;
  return `<div class="x-pfhead"><div class="x-coverwrap">${cover}<span class="x-cbtn l">${I.xback}</span><span class="x-cbtn r">${I.search}</span><span class="x-cbtn r2">${I.more}</span></div>
<div class="x-pf"><div class="x-pfrow"><img class="av x-pfav" src="${u.av}" alt=""><span class="x-btn ${mine ? '' : 'solid'}">${T(mine ? 'xEditProfile' : 'xFollow')}</span></div>
<div class="x-pfname">${xName(u)}</div><div class="x-hd">@${esc(u.handle)}</div>
${t.bio ? `<div class="x-bio">${fmtX(t.bio)}</div>` : ''}
<div class="x-pfmeta">${t.location ? `<span>${I.place}${esc(t.location)}</span>` : ''}${t.link ? `<span>${I.link}<span class="x-link">${esc(t.link)}</span></span>` : ''}${t.joined ? `<span>${I.cal}${esc(T('xJoined', { d: t.joined }))}</span>` : ''}</div>
<div class="x-pfcount"><span><b>${esc(following)}</b> ${T('xFollowing')}</span><span><b>${esc(followers)}</b> ${T('xFollowers')}</span></div></div>
<div class="x-tabs five">${['xtPosts', 'xtReplies', 'xtHigh', 'xtMedia', 'xtLikes'].map((k, i) => `<span class="${i === 0 ? 'on' : ''}">${T(k)}</span>`).join('')}</div></div>`;
}
function xDM(c, items, o) {
  const g = c.g; flags(items, () => false);
  const u = xUser(c.contact);
  const rows = items.map((it, k) => {
    if (it.type === 'sep') return `<div class="x-dmsep" data-k="${k}">${esc(it.text)}</div>`;
    const me = it.who.id === c.pov.id;
    const body = it.kind === 'photo' ? `<div class="x-dmimg ${it.last ? 'lastb' : ''}">${imgTag(it.img)}</div>${it.text ? `<div class="x-dmb ${it.last ? 'lastb' : ''}">${fmtX(it.text)}</div>` : ''}`
      : `<div class="x-dmb ${it.last ? 'lastb' : ''}">${it.re ? `<div class="x-dmq">${fmt(it.re.text)}</div>` : ''}${fmtX(it.text || (it.kind === 'audio' ? '🎤 ' + (it.dur || '') : ''))}</div>`;
    return `<div class="x-dmrow ${me ? 'me' : 'them'} ${it.first ? 'first' : ''}" data-k="${k}"><div class="x-dmcol" data-i="${it.i}">${body}</div>${it.last ? `<div class="x-dmtime">${esc(it.time)}</div>` : ''}</div>`;
  }).join('');
  return `<div class="phone x ${g('dark') ? 'dark' : ''} ${o.full ? 'full' : ''} ${o.measure ? 'measure' : ''} xdm">
${g('statusbar') ? statusBar(g) : ''}
<div class="x-dmh"><span class="x-ico">${I.xback}</span><div class="x-dmwho"><img class="av" src="${u.av}" alt=""><div class="x-h">${xName(u)}</div></div><span class="x-ico">${I.info}</span></div>
<div class="chat x-dmchat">${rows}</div>
<div class="x-dmin"><span class="x-ico blue">${I.image}</span><div class="x-dmfield">${T('xDmInput')}</div><span class="x-ico blue">${I.send}</span></div>
<div class="home"></div></div>`;
}
function xPhone(c, items, o) {
  const g = c.g, screen = g('screen');
  if (screen === 'dm') return xDM(c, items, o);
  const povU = xUser(c.pov);
  let head = '', rows = '', foot = '';
  if (screen === 'tweet') {
    const main = c.items.find(x => x.type === 'msg');
    head = `<div class="x-top"><span class="x-ico">${I.xback}</span><b>${T('xPost')}</b><span class="x-ico"></span></div>`;
    rows = items.map((it, k) => it.type === 'sep' ? xSep(it, k) : it.type !== 'msg' ? '' : it === main ? xMain(c, it, k) : xTweetRow(c, it, k, { scale: .04 })).join('');
    foot = `<div class="x-replybar"><img class="av" src="${povU.av}" alt=""><span>${T('xReplyBar')}</span></div>`;
  } else if (screen === 'timeline') {
    const tab = g('tlTab');
    head = `<div class="x-tlh"><img class="av" src="${povU.av}" alt=""><span></span><span class="x-ico">${I.gear}</span></div><div class="x-tabs two"><span class="${tab === 'foryou' ? 'on' : ''}">${T('xForYou')}</span><span class="${tab === 'following' ? 'on' : ''}">${T('xFollowing')}</span></div>`;
    rows = items.map((it, k) => it.type === 'sep' ? xSep(it, k) : it.type === 'msg' ? xTweetRow(c, it, k) : '').join('');
    foot = xNav(0);
  } else if (screen === 'profile') {
    head = xProfileHead(c);
    rows = items.map((it, k) => it.type === 'sep' ? xSep(it, k) : it.type === 'msg' ? xTweetRow(c, it, k, { pinned: true, thread: false }) : '').join('');
    foot = xNav(-1);
  } else if (screen === 'notif') {
    head = `<div class="x-tlh"><img class="av" src="${povU.av}" alt=""><b>${T('xNotifs')}</b><span class="x-ico">${I.gear}</span></div><div class="x-tabs three"><span class="on">${T('xAll')}</span><span>${T('xVerified')}</span><span>${T('xMentions')}</span></div>`;
    rows = xNotifRows(c, items);
    foot = xNav(3);
  }
  return `<div class="phone x ${g('dark') ? 'dark' : ''} ${o.full ? 'full' : ''} ${o.measure ? 'measure' : ''} x-${screen}">
${g('statusbar') ? statusBar(g) : ''}
${head}
<div class="chat x-feed">${rows}</div>
${foot}<div class="home"></div></div>`;
}

/* ---------------- Narração ---------------- */
// texto claro em fundo escuro e vice-versa
function inkFor(hex) {
  const m = String(hex || '').replace('#', '').match(/^([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  if (!m) return '#fff';
  const [r, g, b] = m.slice(1).map(x => parseInt(x, 16) / 255).map(v => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
  return .2126 * r + .7152 * g + .0722 * b > .4 ? '#1c1c1e' : '#f5f2f5';
}
function narrPhone(c, items, o) {
  const g = c.g, bg = g('bg') || '#241d37';
  // linha em branco = novo parágrafo; quebra simples = nova linha
  const paras = String(c.p.script || '').replace(/\r/g, '').split(/\n\s*\n/).map(s => s.trim()).filter(Boolean);
  const html = paras.length ? paras.map(pp => `<p>${pp.split('\n').map(l => fmt(l)).join('<br>')}</p>`).join('') : `<p class="narr-empty">${T('narrEmpty')}</p>`;
  return `<div class="phone narr full nf-${g('font')} ns-${g('size')} npos-${g('pos')} na-${g('align')} ${o.measure ? 'measure' : ''}" style="--bg:${esc(bg)};--fg:${inkFor(bg)}"><div class="narr-body">${html}</div></div>`;
}

/* ---------------- Instagram ---------------- */
const IG = {
  back: SV('<path d="M15 4.5 7.5 12l7.5 7.5"/>', 'stroke-width="2.2"'),
  phone: I.phone,
  video: I.video,
  heart: SV('<path d="M12 20.5s-8.5-5-8.5-11.2A4.8 4.8 0 0 1 12 6.6a4.8 4.8 0 0 1 8.5 2.7C20.5 15.5 12 20.5 12 20.5z"/>', 'stroke-width="2"'),
  heartF: '<svg viewBox="0 0 24 24" fill="#ff3040"><path d="M12 20.5s-8.5-5-8.5-11.2A4.8 4.8 0 0 1 12 6.6a4.8 4.8 0 0 1 8.5 2.7C20.5 15.5 12 20.5 12 20.5z"/></svg>',
  comment: SV('<path d="M20.5 11.8a8.5 8.5 0 0 1-12.3 7.6L3.5 20.5l1.2-4.4A8.5 8.5 0 1 1 20.5 11.8z"/>', 'stroke-width="2"'),
  send: SV('<path d="M21.5 3 10 13.2M21.5 3 15 21l-5-7.8L2.5 9z"/>', 'stroke-width="2"'),
  save: SV('<path d="M19 21l-7-5-7 5V4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1z"/>', 'stroke-width="2"'),
  camera: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M9.2 4.5h5.6l1.5 2H19a2.5 2.5 0 0 1 2.5 2.5v8.5A2.5 2.5 0 0 1 19 20H5a2.5 2.5 0 0 1-2.5-2.5V9A2.5 2.5 0 0 1 5 6.5h2.7z"/><circle cx="12" cy="13" r="3.6" fill="#fff"/></svg>',
  mic: SV('<rect x="9" y="2.5" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3.5"/>', 'stroke-width="2"'),
  image: SV('<rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="8.5" cy="8.5" r="1.8"/><path d="m21 15-5-5L5 21"/>', 'stroke-width="2"'),
  sticker: SV('<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5a4.5 4.5 0 0 0 7 0M9 9.5h.01M15 9.5h.01"/>', 'stroke-width="2"'),
  more: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>',
  plusSq: SV('<rect x="3" y="3" width="18" height="18" rx="5"/><path d="M12 7.5v9M7.5 12h9"/>', 'stroke-width="2"'),
  menu: SV('<path d="M3.5 6h17M3.5 12h17M3.5 18h17"/>', 'stroke-width="2"'),
  bell: SV('<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0"/>', 'stroke-width="2"'),
  home: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 10.3 12 3l9 7.3V20a1.5 1.5 0 0 1-1.5 1.5H15V15H9v6.5H4.5A1.5 1.5 0 0 1 3 20z"/></svg>',
  homeO: SV('<path d="M3.5 10.5 12 3.5l8.5 7V20a1 1 0 0 1-1 1H15v-6H9v6H4.5a1 1 0 0 1-1-1z"/>', 'stroke-width="2"'),
  search: SV('<circle cx="11" cy="11" r="7"/><path d="m20.5 20.5-4.5-4.5"/>', 'stroke-width="2"'),
  reels: SV('<rect x="3" y="3" width="18" height="18" rx="5"/><path d="M3 8.5h18M8.5 3l3 5.5M14 3l3 5.5"/><path d="m10 12 4.5 2.5L10 17z" fill="currentColor"/>', 'stroke-width="2"'),
  grid: SV('<rect x="3" y="3" width="18" height="18" rx="1"/><path d="M9 3v18M15 3v18M3 9h18M3 15h18"/>', 'stroke-width="2"'),
  tag: SV('<rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="12" cy="10" r="3"/><path d="M6.5 20a6 6 0 0 1 11 0"/>', 'stroke-width="2"'),
  lock: SV('<rect x="5" y="10.5" width="14" height="10.5" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>', 'stroke-width="2"'),
  chevD: SV('<path d="m6 9 6 6 6-6"/>', 'stroke-width="2.2"'),
  close: SV('<path d="M5 5l14 14M19 5 5 19"/>', 'stroke-width="2.2"'),
  note: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M9 17.5V5.5l11-2v12"/><circle cx="6.5" cy="17.5" r="2.8"/><circle cx="17.5" cy="15.5" r="2.8"/><path d="M9 5.5l11-2v3l-11 2z"/></svg>',
  star: '<svg viewBox="0 0 24 24" fill="#fff"><path d="m12 4 2.4 5 5.4.6-4 3.7 1.1 5.4L12 16l-4.9 2.7 1.1-5.4-4-3.7 5.4-.6z"/></svg>',
  badge: '<svg class="ig-badge" viewBox="0 0 24 24"><path fill="#0095f6" d="M12 1.8l2.4 1.9 3-.4 1.1 2.8 2.8 1.1-.4 3 1.9 2.4-1.9 2.4.4 3-2.8 1.1-1.1 2.8-3-.4L12 22.2l-2.4-1.9-3 .4-1.1-2.8-2.8-1.1.4-3L1.2 12l1.9-2.4-.4-3 2.8-1.1L6.6 2.7l3 .4z"/><path fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="m8 12.2 2.7 2.7L16.2 9.3"/></svg>',
};
function igUser(c) {
  const t = (c && c.ig) || {};
  return {
    name: t.name || (c ? c.name : ''),
    handle: String(t.handle || (c && c.handle) || norm(c ? c.name : 'user').replace(/[^a-z0-9_.]/g, '') || 'user').replace(/^@/, ''),
    av: c && IMGS[t.avatar] ? IMGS[t.avatar].src : avatarSrc(c),
    verified: !!t.verified, priv: !!t.private, ig: t,
  };
}
const igH = u => `<span class="ig-hd">${esc(u.handle)}</span>${u.verified ? IG.badge : ''}`;
const fmtML = s => esc(s).replace(/\n/g, '<br>');
const fmtIg = s => fmtML(s).replace(/\s*\/\/\s*/g, '<br>').replace(/(^|[\s>])([@#][\p{L}\p{N}_.]+)/gu, '$1<span class="ig-link">$2</span>');
const igOther = c => c.byId(c.g('contact')) || c.contact;
const igImgs = v => (Array.isArray(v) ? v : []).filter(n => IMGS[n]);
function igNav(c, active) {
  const me = igUser(c.pov);
  return `<div class="ig-nav">${[active === 0 ? IG.home : IG.homeO, IG.search, IG.plusSq, IG.reels].map(ic => `<span>${ic}</span>`).join('')}<span><img class="av ${active === 4 ? 'on' : ''}" src="${me.av}" alt=""></span></div>`;
}

/* DM */
function igDM(c, items, o) {
  const g = c.g; flags(items, () => false);
  const who = igOther(c), u = igUser(who);
  let lastMine = -1;
  items.forEach((it, k) => { if (it.type === 'msg') lastMine = it.who.id === c.pov.id ? k : -1; });
  let prevTime = null;
  const rows = items.map((it, k) => {
    if (it.type === 'sep') { prevTime = null; return `<div class="ig-sep" data-k="${k}">${esc(it.text)}</div>`; }
    const me = it.who.id === c.pov.id;
    const stamp = it.time && it.time !== prevTime ? `<div class="ig-sep">${esc(it.time)}</div>` : '';
    prevTime = it.time;
    let top = '';
    if (it.story) top = `<div class="ig-storyre"><span>${T(me ? 'igYouRepliedStory' : 'igRepliedStory')}</span><div class="ig-storythumb">${IMGS[it.story] ? `<img src="${IMGS[it.story].src}" alt="">` : ''}</div></div>`;
    else if (it.re) {
      const toMe = it.re.who && it.re.who.id === c.pov.id;
      top = `<div class="ig-re"><span>${T(me ? (toMe ? 'igYouRepliedSelf' : 'igYouReplied') : (toMe ? 'igRepliedYou' : 'igReplied'))}</span><div class="ig-reb">${fmt(it.re.text)}</div></div>`;
    }
    let body;
    switch (it.kind) {
      case 'photo': body = `<div class="ig-photo">${imgTag(it.img)}</div>${it.text ? `<div class="ig-b">${fmtIg(it.text)}</div>` : ''}`; break;
      case 'sticker': body = `<div class="ig-sticker">${imgTag(it.img)}</div>`; break;
      case 'audio': body = `<div class="ig-b ig-audio">${I.play}${wave(it.i + 3)}<span>${esc(it.dur)}</span></div>`; break;
      default: body = it.text ? `<div class="ig-b">${fmtIg(it.text)}</div>` : '';
    }
    const react = it.react ? `<span class="ig-react">${esc(it.react)}</span>` : '';
    const seen = k === lastMine && g('seen') ? `<div class="ig-seen">${T('igSeen')}</div>` : '';
    return `<div class="ig-row ${me ? 'me' : 'them'} ${it.first ? 'first' : ''} ${it.last ? 'last' : ''} ${it.react ? 'hasreact' : ''}" data-k="${k}">${stamp}<div class="ig-line">${me ? '' : `<div class="ig-av">${it.last ? `<img class="av" src="${u.av}" alt="">` : ''}</div>`}<div class="ig-col" data-i="${it.i}">${top}${body}${react}</div></div>${seen}</div>`;
  }).join('');
  const sub = g('active') || u.handle;
  return `<div class="phone ig ${g('dark') ? 'dark' : ''} ${o.full ? 'full' : ''} ${o.measure ? 'measure' : ''} igdm">
${statusBar(g)}
<div class="ig-dmh"><span class="ig-ico">${IG.back}</span><img class="av" src="${u.av}" alt=""><div class="ig-who"><div class="ig-nm">${esc(u.name)}${u.verified ? IG.badge : ''}</div><div class="ig-sub">${esc(sub)}</div></div><span class="ig-ico">${IG.phone}</span><span class="ig-ico">${IG.video}</span></div>
<div class="chat ig-chat">${rows}</div>
<div class="ig-in"><span class="ig-cam">${IG.camera}</span><span class="ig-field">${T('igMsg')}</span><span class="ig-ico">${IG.mic}</span><span class="ig-ico">${IG.image}</span><span class="ig-ico">${IG.sticker}</span></div>
<div class="home"></div></div>`;
}

/* Perfil */
function igProfile(c, o) {
  const g = c.g, owner = c.byId(g('profileOf')) || c.pov, u = igUser(owner), t = u.ig;
  const mine = owner.id === c.pov.id, fol = g('follow');
  const grid = igImgs(g('grid'));
  let sd = hash(owner.id + owner.name); const r = () => { sd = (sd * 9301 + 49297) % 233280; return sd / 233280; };
  const posts = t.posts || String(grid.length);
  const followers = t.followers || cfmt(Math.round(Math.exp(r() * Math.log(9000)) + 40));
  const following = t.following || String(Math.round(120 + r() * 700));
  const locked = u.priv && !mine && fol !== 'following';
  const top = mine
    ? `<div class="ig-pt">${u.priv ? `<span class="ig-ico sm">${IG.lock}</span>` : ''}<b>${esc(u.handle)}</b><span class="ig-ico sm">${IG.chevD}</span><span class="sp"></span><span class="ig-ico">${IG.plusSq}</span><span class="ig-ico">${IG.menu}</span></div>`
    : `<div class="ig-pt"><span class="ig-ico">${IG.back}</span>${u.priv ? `<span class="ig-ico sm">${IG.lock}</span>` : ''}<b>${esc(u.handle)}</b>${u.verified ? IG.badge : ''}<span class="sp"></span><span class="ig-ico">${IG.bell}</span><span class="ig-ico">${IG.more}</span></div>`;
  const btns = mine
    ? `<span class="ig-btn">${T('igEdit')}</span><span class="ig-btn">${T('igShare')}</span>`
    : fol === 'follow' ? `<span class="ig-btn blue">${T('igFollow')}</span><span class="ig-btn">${T('igMessage')}</span>`
      : fol === 'requested' ? `<span class="ig-btn">${T('igRequested')}</span><span class="ig-btn">${T('igMessage')}</span>`
        : `<span class="ig-btn">${T('igFollowingBtn')} ${IG.chevD}</span><span class="ig-btn">${T('igMessage')}</span>`;
  const body = locked
    ? `<div class="ig-locked"><span class="ig-lockic">${IG.lock}</span><b>${T('igPrivate')}</b><span>${T('igPrivateSub')}</span></div>`
    : `<div class="ig-tabs"><span class="on">${IG.grid}</span><span>${IG.reels}</span><span>${IG.tag}</span></div>`
    + (grid.length ? `<div class="ig-grid">${grid.map(n => `<div><img src="${IMGS[n].src}" alt=""></div>`).join('')}</div>` : `<div class="ig-empty">${T('igNoPosts')}</div>`);
  return `<div class="phone ig ${g('dark') ? 'dark' : ''} full igprofile">
${statusBar(g)}${top}
<div class="chat ig-pfbody"><div class="ig-pf">
<div class="ig-pfrow"><img class="av ig-pfav" src="${u.av}" alt=""><div class="ig-pfname">${esc(u.name)}</div>
<div class="ig-counts"><span><b>${esc(posts)}</b>${T('igPosts')}</span><span><b>${esc(followers)}</b>${T('igFollowers')}</span><span><b>${esc(following)}</b>${T('igFollowing')}</span></div></div>
${t.bio ? `<div class="ig-bio">${fmtIg(t.bio)}</div>` : ''}${t.link ? `<div class="ig-plink">${esc(t.link)}</div>` : ''}
<div class="ig-btns">${btns}</div></div>${body}</div>
${igNav(c, mine ? 4 : -1)}<div class="home"></div></div>`;
}

/* Story */
function igStory(c, o) {
  const g = c.g;
  const owner = c.byId(g('storyOf')) || AU.chars.find(x => x.id !== c.pov.id) || c.pov, u = igUser(owner);
  const mine = owner.id === c.pov.id;
  const n = Math.max(1, Math.min(20, parseInt(g('segs'), 10) || 1));
  const bars = Array.from({ length: n }, (_, i) => `<i class="${i < n - 1 ? 'done' : 'cur'}"></i>`).join('');
  const img = IMGS[g('storyImg')];
  const mus = g('music'), song = g('song'), artist = g('artist');
  const top = mus === 'top' && (song || artist) ? `<div class="ig-stmus">${IG.note}<span>${esc(song)}${song && artist ? ' · ' : ''}${esc(artist)}</span></div>` : '';
  const cover = IMGS[g('songCover')];
  const sticker = mus === 'sticker' && (song || artist) ? `<div class="ig-mstick"><div class="ig-mcov">${cover ? `<img src="${cover.src}" alt="">` : IG.note}</div><div class="ig-mtx"><b>${esc(song)}</b><span>${esc(artist)}</span></div></div>` : '';
  const txt = g('storyText');
  const text = txt ? `<div class="ig-sttext st-${g('textStyle')} st-${g('textPos')}">${String(txt).split(/\n|\s*\/\/\s*/).map(l => `<span>${esc(l)}</span>`).join('<br>')}</div>` : '';
  const others = AU.chars.filter(x => x.id !== c.pov.id).slice(0, 3);
  const foot = mine
    ? `<div class="ig-stfoot mine"><div class="ig-viewers">${others.map(x => `<img class="av" src="${igUser(x).av}" alt="">`).join('')}</div><span>${T('igActivity')}</span></div>`
    : `<div class="ig-stfoot"><span class="ig-stin">${T('igSendMsg')}</span><span class="ig-ico">${IG.heart}</span><span class="ig-ico">${IG.send}</span></div>`;
  return `<div class="phone ig story full">
${statusBar(g)}
<div class="ig-stage ${g('cf') ? 'cf' : ''}">${img ? `<img class="ig-stimg" src="${img.src}" alt="">` : `<div class="ig-stnone">${T('fStoryImg')}</div>`}
<div class="ig-stshade"></div>
<div class="ig-bars">${bars}</div>
<div class="ig-sthead"><img class="av" src="${u.av}" alt=""><div class="ig-stwho"><div><b>${esc(u.handle)}</b>${u.verified ? IG.badge : ''}<span class="ig-ago">${esc(g('ago'))}</span>${g('cf') ? `<span class="ig-cf">${IG.star}</span>` : ''}</div>${top}</div><span class="ig-ico">${IG.more}</span><span class="ig-ico">${IG.close}</span></div>
${text}${sticker}</div>
${foot}<div class="home"></div></div>`;
}

/* Post aberto */
function igPost(c, items, o) {
  const g = c.g;
  const owner = c.byId(g('postOf')) || c.pov, u = igUser(owner);
  const imgs = igImgs(g('postImgs'));
  const idx = Math.max(1, Math.min(imgs.length || 1, parseInt(g('postIdx'), 10) || 1));
  const n = imgs[idx - 1];
  const first = c.items.find(x => x.type !== 'cut');
  const showPost = !items.length || !first || items[0] === first;
  let sd = hash(owner.id + (g('caption') || '')); const r = () => { sd = (sd * 9301 + 49297) % 233280; return sd / 233280; };
  const likesN = g('likes') || cfmt(Math.round(Math.exp(r() * Math.log(20000)) + 12));
  const lb = c.byId(g('likedBy'));
  const likeLine = lb ? T('igLikedBy', { a: `<b>${esc(igUser(lb).handle)}</b>`, n: `<b>${esc(likesN)}</b>` }) : `<b>${esc(T('igLikes', { n: likesN }))}</b>`;
  const post = showPost ? `<div class="ig-post">
<div class="ig-ph"><img class="av" src="${u.av}" alt="">${igH(u)}<span class="sp"></span><span class="ig-ico">${IG.more}</span></div>
<div class="ig-pimg">${n ? `<img src="${IMGS[n].src}" alt="">` : `<div class="ig-stnone">${T('fPostImgs')}</div>`}${imgs.length > 1 ? `<span class="ig-count">${idx}/${imgs.length}</span>` : ''}</div>
<div class="ig-acts"><span class="ig-ico">${g('iliked') ? IG.heartF : IG.heart}</span><span class="ig-ico">${IG.comment}</span><span class="ig-ico">${IG.send}</span>${imgs.length > 1 ? `<span class="ig-dots">${imgs.slice(0, 8).map((_, i) => `<i class="${i === idx - 1 ? 'on' : ''}"></i>`).join('')}</span>` : '<span class="sp"></span>'}<span class="ig-ico">${IG.save}</span></div>
<div class="ig-likes">${lb ? `<img class="av" src="${igUser(lb).av}" alt="">` : ''}<span>${likeLine}</span></div>
${g('caption') ? `<div class="ig-cap">${igH(u)} ${fmtIg(g('caption'))}</div>` : ''}
<div class="ig-date">${esc(g('postDate'))}</div></div>` : '';
  const t0 = g('time');
  const rows = items.map((it, k) => {
    if (it.type === 'sep') return `<div class="ig-sep" data-k="${k}">${esc(it.text)}</div>`;
    if (it.type !== 'msg') return '';
    const cu = igUser(it.who), s = stats(it, .015);
    let ago = it.time && it.time !== t0 ? it.time : ['1 h', '2 h', '3 h', '5 h', '1 d'][hash(it.text + it.who.id) % 5];
    return `<div class="ig-cm ${it.re ? 'rep' : ''}" data-k="${k}"><div class="ig-cmi" data-i="${it.i}"><img class="av" src="${cu.av}" alt=""><div class="ig-cmb"><div class="ig-cmh">${igH(cu)}<span>${esc(ago)}</span></div><div class="ig-cmt">${it.re && it.re.who ? `<span class="ig-link">@${esc(igUser(it.re.who).handle)}</span> ` : ''}${fmtIg(it.text)}</div><div class="ig-cmr">${T('igReply')}</div></div><div class="ig-cml">${it.iliked ? IG.heartF : IG.heart}<span>${s.likes}</span></div></div></div>`;
  }).join('');
  return `<div class="phone ig ${g('dark') ? 'dark' : ''} ${o.full ? 'full' : ''} ${o.measure ? 'measure' : ''} igpost">
${statusBar(g)}
<div class="ig-pt"><span class="ig-ico">${IG.back}</span><span class="ig-ptc"><small>${esc(u.handle)}</small><b>${T('igPostsTitle')}</b></span><span class="ig-ico"></span></div>
<div class="chat ig-feed">${post}${rows}</div>
<div class="ig-addc"><img class="av" src="${igUser(c.pov).av}" alt=""><span>${T('igAddComment')}</span></div>
<div class="home"></div></div>`;
}
function igPhone(c, items, o) {
  const s = c.g('screen');
  if (s === 'profile') return igProfile(c, o);
  if (s === 'story') return igStory(c, o);
  if (s === 'post') return igPost(c, items, o);
  return igDM(c, items, o);
}

/* ---------------- Telas (cortes) ---------------- */
// quantos minutos atrás foi o tweet, lendo a data livre ("3h", "16 de jan.", "16/01/25"); null = não deu pra ler
const MONTHS = { jan: 0, ene: 0, fev: 1, feb: 1, mar: 2, abr: 3, apr: 3, mai: 4, may: 4, jun: 5, jul: 6, ago: 7, aug: 7, set: 8, sep: 8, out: 9, oct: 9, nov: 10, dez: 11, dec: 11, dic: 11 };
function tweetAge(c, it) {
  const t = norm(it.date || xAgo(c, it));
  let m;
  if ((m = t.match(/^(\d+)\s*(s|seg)$/))) return 0;
  if ((m = t.match(/^(\d+)\s*(m|min)$/))) return +m[1];
  if ((m = t.match(/^(\d+)\s*h$/))) return +m[1] * 60;
  if ((m = t.match(/^(\d+)\s*d$/))) return +m[1] * 1440;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  let day, mon, yr;
  if ((m = t.match(/(\d{1,2})\s*\/\s*(\d{1,2})(?:\s*\/\s*(\d{2,4}))?/))) { day = +m[1]; mon = +m[2] - 1; yr = m[3]; }
  else {
    const mw = Object.keys(MONTHS).find(k => new RegExp('(^|[^a-z])' + k).test(t)); if (!mw) return null;
    mon = MONTHS[mw]; const dm = t.match(/(^|\D)(\d{1,2})(\D|$)/); day = dm ? +dm[2] : 1;
    const ym = t.match(/(\d{4})/); yr = ym ? ym[1] : null;
  }
  let y = yr ? (+yr < 100 ? 2000 + +yr : +yr) : today.getFullYear();
  let dt = new Date(y, mon, day);
  if (!yr && dt > today) dt = new Date(y - 1, mon, day);
  return Math.max(1440, Math.round((today - dt) / 60000) + 1440);
}
function screensFor(p) {
  const c = buildCtx(p), F = FORMATS[p.fmt], mode = c.g('screens');
  let list = c.items;
  if (p.fmt === 'twitter' && c.g('screen') === 'profile') {
    // perfil: fixado primeiro, depois do mais novo pro mais antigo (sem mexer no roteiro)
    const ms = c.items.filter(x => x.type === 'msg').map((x, n) => ({ x, n, a: tweetAge(c, x) }));
    ms.sort((A, B) => (B.x.pinned ? 1 : 0) - (A.x.pinned ? 1 : 0) || (A.a ?? Infinity) - (B.a ?? Infinity) || A.n - B.n);
    list = ms.map(o => o.x);
  }
  const segs = [[]];
  list.forEach(it => { if (it.type === 'cut') segs.push([]); else segs[segs.length - 1].push(it); });
  const parts = segs.filter(s => s.length);
  if (!parts.length) parts.push([]);
  if (F.single && F.single(c.g)) return [F.render(c, parts.flat(), { full: true })];
  if (mode === 'long') return [F.render(c, parts.flat(), { full: false })];
  if (mode === 'manual') return parts.map(s => F.render(c, s, { full: true }));
  return parts.flatMap(s => autoSplit(c, F, s));
}
function autoSplit(c, F, items) {
  if (!items.length) return [F.render(c, items, { full: true })];
  const off = $('#offscreen');
  off.innerHTML = F.render(c, items, { full: true, measure: true });
  const chat = off.querySelector('.chat');
  const cs = getComputedStyle(chat);
  const H = chat.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) - 6;
  const rows = [...chat.children].filter(r => r.dataset.k != null);
  const pages = []; let start = 0;
  // na 1ª tela conta também o que vem antes das linhas (ex: a foto do post no Instagram)
  const topOf = s => s === 0 && chat.firstElementChild ? Math.min(chat.firstElementChild.offsetTop, rows[0] ? rows[0].offsetTop : 0) : rows[s].offsetTop;
  for (let i = 0; i < rows.length; i++) {
    const bottom = rows[i].offsetTop + rows[i].offsetHeight;
    if (bottom - topOf(start) > H && i > start) { pages.push([start, i - 1]); start = i; }
  }
  pages.push([start, rows.length - 1]);
  off.innerHTML = '';
  return pages.map(([a, b]) => {
    const s = +rows[a].dataset.k, e = +(rows[b].dataset.ke ?? rows[b].dataset.k);
    return F.render(c, items.slice(s, e + 1), { full: true });
  });
}

/* ---------------- Salvar ---------------- */
let saveT;
function scheduleSave() {
  if (!AU) return;
  $('#saveNote').textContent = T('saving');
  clearTimeout(saveT);
  const au = AU;
  saveT = setTimeout(async () => {
    au.updated = Date.now();
    try { await DB.put('aus', au); if (AU === au) $('#saveNote').textContent = T('saved'); }
    catch (e) { console.error(e); $('#saveNote').textContent = T('saveErr'); }
  }, 450);
}
let rafT;
function renderPreview() {
  cancelAnimationFrame(rafT);
  rafT = requestAnimationFrame(() => {
    if (!AU) return;
    const scr = screensFor(curPrint());
    const w = $('.stage').clientWidth || 420;
    const z = Math.min(1, (w - 16) / 390);
    const pv = $('#preview');
    pv.innerHTML = scr.map((h, i) =>
      `<div class="screen">${scr.length > 1 ? `<div class="screen-label">${T('screenOf', { a: i + 1, b: scr.length })}</div>` : ''}<div class="screen-phone" style="zoom:${z}">${h}</div></div>`).join('');
  });
}
function touch() { renderPreview(); scheduleSave(); }

/* ---------------- Editor: blocos ---------------- */
function renderStudio() {
  applyI18n();
  $('#auTitle').value = AU.title;
  renderPrints(); renderChars(); renderSpeakers(); renderWriteTools();
  $('#script').value = curPrint().script;
  renderGallery(); renderFormats(); renderFields(); renderPreview();
}
/* ---------------- Tipos de print (cardápio) ---------------- */
const KINDS = [
  { id: 'whatsapp', fmt: 'whatsapp', g: 'npChats', l: 'WhatsApp', sh: 'WA' },
  { id: 'imessage', fmt: 'imessage', g: 'npChats', l: 'iMessage', sh: 'iMsg' },
  { id: 'x-tweet', fmt: 'twitter', screen: 'tweet', g: 'Twitter', t: 'nkTweet', st: 'tsTweet' },
  { id: 'x-timeline', fmt: 'twitter', screen: 'timeline', g: 'Twitter', t: 'scrTimeline', st: 'tsTL' },
  { id: 'x-profile', fmt: 'twitter', screen: 'profile', g: 'Twitter', t: 'scrProfile', st: 'tsProfile' },
  { id: 'x-notif', fmt: 'twitter', screen: 'notif', g: 'Twitter', t: 'scrNotif', st: 'tsNotif' },
  { id: 'x-dm', fmt: 'twitter', screen: 'dm', g: 'Twitter', t: 'scrDM', l2: 'DM' },
  { id: 'ig-dm', fmt: 'instagram', screen: 'dm', g: 'Instagram', t: 'scrDM', st: 'tsIgDM' },
  { id: 'ig-profile', fmt: 'instagram', screen: 'profile', g: 'Instagram', t: 'scrProfile', st: 'tsIgProfile' },
  { id: 'ig-story', fmt: 'instagram', screen: 'story', g: 'Instagram', t: 'scrStory', st: 'tsStory' },
  { id: 'ig-post', fmt: 'instagram', screen: 'post', g: 'Instagram', t: 'scrPost', st: 'tsPost' },
  { id: 'narr', fmt: 'narr', g: 'npText', t: 'npNarr', st: 'tsNarr' },
];
const SOON = [];
const kindLabel = K => K.t ? T(K.t) : K.l;
const kindShort = K => K.st ? T(K.st) : (K.sh || K.l2 || kindLabel(K));
const kindOf = p => KINDS.find(K => K.fmt === p.fmt && (!K.screen || K.screen === getter(p)('screen'))) || KINDS[0];
function kindArt(id) {
  const R = (x, y, w, h, f, r = 3) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${f}"/>`;
  const C = (x, y, r, f) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}"/>`;
  const ink = '#0f1419', gr = '#536471', lt = '#8b98a5', av = '#cfd9de', ln = '#eff3f4', blue = '#1d9bf0';
  const acts = y => [10, 22, 34, 46].map(x => C(x, y, 1.4, lt)).join('');
  const row = y => C(8, y + 4, 4, av) + R(15, y, 16, 2.5, ink, 1) + R(15, y + 5, 38, 2.5, gr, 1) + R(15, y + 10, 30, 2.5, gr, 1) + acts(y + 17) + R(0, y + 22, 60, .6, ln, 0);
  let b;
  switch (id) {
    case 'whatsapp': b = R(0, 0, 60, 96, '#0b141a', 0) + R(0, 0, 60, 14, '#1f2c34', 0) + C(9, 7, 4, '#6b7c85') + R(16, 5, 18, 4, '#d1d7db', 2)
      + R(5, 20, 30, 8, '#1f2c34') + R(5, 31, 22, 8, '#1f2c34') + R(25, 44, 30, 8, '#005c4b') + R(31, 55, 24, 8, '#005c4b') + R(5, 68, 34, 8, '#1f2c34') + R(0, 86, 60, 10, '#1f2c34', 0); break;
    case 'imessage': b = R(0, 0, 60, 96, '#fff', 0) + R(0, 0, 60, 18, '#f4f4f6', 0) + C(30, 7, 4.5, '#a8adb6') + R(24, 13, 12, 2.5, '#c7c7cc', 1)
      + R(5, 24, 28, 8, '#e9e9eb', 4) + R(5, 35, 20, 8, '#e9e9eb', 4) + R(27, 48, 28, 8, '#0b84ff', 4) + R(33, 59, 22, 8, '#0b84ff', 4) + R(5, 72, 30, 8, '#e9e9eb', 4) + R(4, 86, 52, 7, '#e9e9eb', 4); break;
    case 'x-tweet': b = R(0, 0, 60, 96, '#fff', 0) + C(9, 10, 5, av) + R(17, 7, 18, 3, ink, 1.5) + R(17, 12, 12, 2.5, lt, 1) + R(5, 19, 50, 3, ink, 1.5) + R(5, 25, 40, 3, ink, 1.5)
      + R(5, 32, 50, 22, '#cfe8fc', 3) + R(5, 58, 26, 2.5, lt, 1) + R(0, 64, 60, .6, ln, 0) + acts(69) + R(0, 73, 60, .6, ln, 0) + C(9, 81, 4, av) + R(16, 78, 20, 2.5, ink, 1) + R(16, 83, 34, 2.5, gr, 1); break;
    case 'x-timeline': b = R(0, 0, 60, 96, '#fff', 0) + R(12, 9, 14, 1.6, blue, 1) + R(34, 6, 14, 2, lt, 1) + R(0, 11, 60, .6, ln, 0) + row(15) + row(41) + row(67); break;
    case 'x-profile': b = R(0, 0, 60, 96, '#fff', 0) + R(0, 0, 60, 24, '#8ecdf8', 0) + C(12, 26, 8, '#fff') + C(12, 26, 6.5, av) + R(38, 27, 17, 6, ink, 3)
      + R(5, 37, 22, 3.5, ink, 1.5) + R(5, 43, 14, 2.5, lt, 1) + R(5, 49, 44, 2.5, gr, 1) + R(0, 58, 60, .6, ln, 0) + R(4, 57, 12, 1.6, blue, 1) + row(63); break;
    case 'x-notif': b = R(0, 0, 60, 96, '#fff', 0) + [[6, '#f91880'], [36, '#00ba7c'], [66, blue]].map(([y, c]) =>
      C(8, y + 4, 3.5, c) + C(18, y + 3, 3.5, av) + C(26, y + 3, 3.5, av) + R(15, y + 10, 38, 2.5, ink, 1) + R(15, y + 15, 28, 2.5, gr, 1) + R(0, y + 25, 60, .6, ln, 0)).join(''); break;
    case 'x-dm': b = R(0, 0, 60, 96, '#fff', 0) + C(30, 8, 4.5, av) + R(23, 15, 14, 2.5, ink, 1) + R(0, 21, 60, .6, ln, 0)
      + R(5, 28, 28, 9, ln, 5) + R(27, 42, 28, 9, blue, 5) + R(33, 54, 22, 9, blue, 5) + R(5, 68, 30, 9, ln, 5) + R(4, 84, 52, 8, ln, 4); break;
    case 'ig-dm': b = R(0, 0, 60, 96, '#fff', 0) + C(15, 8, 4, av) + R(22, 5, 16, 2.6, ink, 1) + R(22, 9.5, 11, 2, lt, 1) + R(0, 16, 60, .6, ln, 0)
      + C(7, 30, 2.5, av) + R(11, 24, 26, 9, '#efefef', 5) + R(11, 35, 20, 9, '#efefef', 5) + R(26, 49, 29, 9, '#7a3cff', 5) + R(32, 60, 23, 9, '#3797f0', 5) + R(29, 66, 8, 4, '#fff', 2)
      + R(11, 74, 24, 9, '#efefef', 5) + R(4, 85, 52, 8, '#efefef', 4) + C(9, 89, 3, '#3797f0'); break;
    case 'ig-profile': b = R(0, 0, 60, 96, '#fff', 0) + R(5, 4, 18, 3, ink, 1.5) + C(12, 18, 7, '#f58529') + C(12, 18, 5.8, '#fff') + C(12, 18, 5, av)
      + [26, 37, 48].map(x => R(x, 15, 7, 2.5, ink, 1) + R(x - 1, 19.5, 9, 1.8, lt, 1)).join('') + R(5, 28, 16, 2.5, ink, 1) + R(5, 32, 30, 2, gr, 1)
      + R(5, 37, 24, 6, '#efefef', 2) + R(31, 37, 24, 6, '#efefef', 2) + R(0, 47, 60, .6, ln, 0)
      + [0, 1, 2].map(rw => [0, 1, 2].map(cl => R(cl * 20.3, 49 + rw * 15.5, 19.6, 15, ['#f6c2a8', '#c9dcf2', '#d8e8c4', '#f2d6e4', '#e9dcc8', '#cfd8f5', '#f5e2b8', '#d4ecec', '#ecd0d0'][rw * 3 + cl], 0)).join('')).join(''); break;
    case 'ig-story': b = R(0, 0, 60, 96, '#1b1b1b', 0) + `<defs><linearGradient id="igsg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f58529"/><stop offset=".5" stop-color="#dd2a7b"/><stop offset="1" stop-color="#515bd4"/></linearGradient></defs>`
      + R(2, 2, 56, 82, 'url(#igsg)', 4) + R(5, 5, 24, 1.2, '#fff', .6) + R(31, 5, 24, 1.2, 'rgba(255,255,255,.5)', .6) + C(9, 11, 3, '#fff') + R(14, 9.6, 12, 2.4, '#fff', 1) + C(30, 11, 2.4, '#1bc35b')
      + R(12, 38, 36, 9, '#fff', 3) + R(15, 41, 30, 3, ink, 1.5) + R(4, 87, 40, 6, '#1b1b1b', 3) + `<rect x="4" y="87" width="40" height="6" rx="3" fill="none" stroke="#777" stroke-width=".6"/>`; break;
    case 'ig-post': b = R(0, 0, 60, 96, '#fff', 0) + C(7, 6, 3.5, av) + R(13, 4.6, 14, 2.6, ink, 1) + R(0, 11, 60, 38, '#f4c6b0', 0) + C(30, 30, 8, '#f9e0d2')
      + [6, 14, 22].map(x => C(x, 54, 2.4, ink)).join('') + R(52, 52, 4, 5, ink, 1) + R(4, 60, 24, 2.5, ink, 1) + R(4, 65, 44, 2.2, gr, 1)
      + R(0, 71, 60, .6, ln, 0) + C(7, 77, 3, av) + R(13, 75, 26, 2.2, ink, 1) + R(13, 79, 18, 2, lt, 1) + C(7, 87, 3, av) + R(13, 85, 30, 2.2, ink, 1) + R(13, 89, 14, 2, lt, 1); break;
    case 'narr': b = R(0, 0, 60, 96, '#241d37', 0) + R(12, 36, 36, 3, '#e3d6e4', 1.5) + R(8, 42, 44, 3, '#e3d6e4', 1.5) + R(14, 48, 32, 3, '#e3d6e4', 1.5) + R(20, 58, 20, 3, '#8c80b5', 1.5); break;
    default: b = R(0, 0, 60, 96, '#e4dccb', 0) + C(12, 12, 5, '#cdbf9f') + R(20, 9, 20, 3, '#cdbf9f', 1.5) + R(6, 24, 48, 40, '#d6c9ab', 3) + R(6, 70, 40, 3, '#cdbf9f', 1.5) + R(6, 77, 30, 3, '#cdbf9f', 1.5);
  }
  return `<svg viewBox="0 0 60 96" aria-hidden="true">${b}</svg>`;
}
/* novo print: copia os ajustes do último print do mesmo formato */
function addPrintOfKind(id) {
  const K = KINDS.find(k => k.id === id) || KINDS[0];
  const before = AU.prints.slice(0, AU.cur + 1).reverse();
  const prev = before.find(p => p.fmt === K.fmt) || AU.prints.find(p => p.fmt === K.fmt);
  const s = prev ? structuredClone(prev.s) : {};
  if (K.screen) s.screen = K.screen;
  AU.prints.splice(AU.cur + 1, 0, { id: uid(), fmt: K.fmt, s, script: '' });
  AU.cur += 1;
  renderStudio(); scheduleSave();
}
/* mode 'add' = cria o print; mode 'next' = só escolhe o tipo dos próximos */
function openNewPrint(mode = 'add') {
  const el = $('#modal');
  const cur = AU.next || (mode === 'next' ? kindOf(curPrint()).id : '');
  const groups = [...new Set(KINDS.map(K => K.g))];
  openSheet(el, `<div class="sheet-head"><b>${T(mode === 'next' ? 'nextChange' : 'npTitle')}</b><button class="x" data-close>×</button></div>
    ${groups.map(g => `<div class="np-group"><h3>${STR[g] ? T(g) : g}</h3><div class="np-grid">${KINDS.filter(K => K.g === g).map(K =>
      `<button class="np-tile ${K.id === cur ? 'on' : ''}" data-k="${K.id}">${kindArt(K.id)}<span>${esc(kindLabel(K))}</span></button>`).join('')}</div></div>`).join('')}
    ${SOON.length ? `<div class="np-group"><h3>${T('npSoon')}</h3><div class="np-grid">${SOON.map(([k, l]) =>
      `<button class="np-tile soon" disabled>${kindArt(k)}<span>${STR[l] ? T(l) : l}</span></button>`).join('')}</div></div>` : ''}
    <label class="np-pin"><input type="checkbox" id="npPin" ${AU.next || mode === 'next' ? 'checked' : ''}><span>${T('npPin')}</span></label>`);
  el.querySelectorAll('.np-tile[data-k]').forEach(b => b.onclick = () => {
    AU.next = $('#npPin').checked ? b.dataset.k : null;
    closeSheet(el);
    if (mode === 'add') addPrintOfKind(b.dataset.k);
    else { renderPrints(); scheduleSave(); }
  });
}
function renderPrints() {
  const NK = AU.next && KINDS.find(K => K.id === AU.next);
  // guarda onde a fileira estava rolada, pra não voltar pro começo ao trocar de print
  const keep = $('#prints .tab-scroll')?.scrollLeft || 0;
  requestAnimationFrame(() => {
    const sc = $('#prints .tab-scroll'); if (!sc) return;
    sc.scrollLeft = keep;
    const on = sc.querySelector('.tab.on');
    if (on && (on.offsetLeft < sc.scrollLeft || on.offsetLeft + on.offsetWidth > sc.scrollLeft + sc.clientWidth)) sc.scrollTo({ left: on.offsetLeft - 8, behavior: 'smooth' });
  });
  $('#prints').innerHTML = `<div class="tab-scroll">${AU.prints.map((p, i) =>
    `<button class="tab ${i === AU.cur ? 'on' : ''}" data-i="${i}">${i + 1}<small>${esc(kindShort(kindOf(p)))}</small></button>`).join('')}</div>` +
    `<div class="tab-tools"><button data-act="add" class="np-add">${T('newPrint')}</button>${NK ? `<span class="next-chip"><button data-act="next" title="${T('nextChange')}">${T('nextIs', { k: esc(kindLabel(NK)) })} ▾</button><button data-act="unpin" title="${T('nextOff')}" aria-label="${T('nextOff')}">×</button></span>` : ''}<button data-act="dup">${T('duplicate')}</button><button data-act="left" title="${T('moveL')}">←</button><button data-act="right" title="${T('moveR')}">→</button><button data-act="del" class="danger">${T('del')}</button></div>`;
}
function renderChars() {
  $('#chars').innerHTML = AU.chars.map(c =>
    `<button class="cast-item" data-id="${c.id}"><span class="ring"><img src="${avatarSrc(c)}" alt=""></span><span>${esc(c.name || T('noName'))}</span></button>`).join('') +
    `<button class="cast-item add-new" data-act="new"><span class="ring">+</span><span class="muted">${T('newChar')}</span></button>` +
    `<button class="cast-item lib" data-act="lib"><span class="ring">☆</span><span class="muted">${T('library')}</span></button>`;
}
function renderSpeakers() {
  const c = buildCtx(curPrint());
  if (!speaker || !AU.chars.find(x => x.id === speaker)) speaker = c.pov.id;
  $('#speakers').innerHTML = AU.chars.map(ch =>
    `<button class="spk ${ch.id === speaker ? 'on' : ''}" data-id="${ch.id}"><img src="${avatarSrc(ch)}" alt="">${esc(ch.name || T('noName'))}${ch.id === c.pov.id ? ` <small>${T('owner')}</small>` : ''}</button>`).join('')
    || `<p class="empty">${T('createCharFirst')}</p>`;
}
/* botões de inserir + ajuda mudam com o formato */
function insertKeys(p) {
  if (p.fmt === 'narr') return [];
  if (FORMATS[p.fmt].chat) return ['photo', 'sticker', 'audio', 'deleted', 'call', 'vcall', 'day', 'cut'];
  const s = getter(p)('screen');
  if (p.fmt === 'instagram') return s === 'dm' ? ['photo', 'audio', 'react', 'storyre', 'day', 'cut'] : s === 'post' ? ['iliked', 'cut'] : [];
  if (s === 'dm') return ['photo', 'day', 'cut'];
  if (s === 'notif') return ['nlike', 'nrt', 'nfollow', 'nreply', 'nmention'];
  return ['nums', 'photo', 'quote', ...(s === 'profile' ? ['pinned'] : []), 'cut'];
}
function renderWriteTools() {
  const p = curPrint(), tw = p.fmt === 'twitter' && !isChatPrint(p);
  const igPost = p.fmt === 'instagram' && getter(p)('screen') === 'post', setup = isIgSetup(p);
  $('#composer').closest('.block').classList.toggle('noscript', setup);
  $('#composer').closest('.block').classList.toggle('narrmode', p.fmt === 'narr');
  $('#whoLabel').textContent = T(p.fmt === 'narr' ? 'narrHint' : setup ? 'igNoScript' : igPost ? 'whoComments' : tw ? 'whoPosts' : 'whoTalks');
  $('#msgInput').placeholder = T(igPost ? 'commentPh' : tw ? 'postPh' : 'msgPh');
  const lab = { photo: 'insPhoto', sticker: 'insSticker', audio: 'insAudio', deleted: 'insDeleted', call: 'insCall', vcall: 'insVcall', day: 'insDay', cut: 'insCut', quote: 'insQuote', pinned: 'insPinned', nlike: 'insNlike', nrt: 'insNrt', nfollow: 'insNfollow', nreply: 'insNreply', nmention: 'insNmention', react: 'insReact', storyre: 'insStoryRe', iliked: 'insILiked', nums: 'insNums' };
  $('#inserts').innerHTML = insertKeys(p).map(k => `<button data-ins="${k}">${T(lab[k])}</button>`).join('');
  const li = LI(), rows = [...HELP.common, ...(p.fmt === 'twitter' ? HELP.twitter : p.fmt === 'instagram' ? HELP.instagram : HELP.chat)];
  $('#helpList').innerHTML = rows.map(r => `<li>${r[li]}</li>`).join('');
}
function renderGallery() {
  const list = Object.values(IMGS).sort((a, b) => a.n - b.n);
  $('#galCount').textContent = list.length ? `(${list.length})` : '';
  $('#gallery').innerHTML = list.length
    ? list.map(im => `<div class="gimg" data-n="${im.n}"><img src="${im.src}" alt=""><span>${im.n}</span><button class="g-del">×</button></div>`).join('')
    : `<p class="empty">${T('galEmpty')}</p>`;
}
function renderFormats() {
  const p = curPrint();
  $('#formats').innerHTML = Object.entries(FORMATS).sort(([a], [b]) => (a === 'narr') - (b === 'narr')).map(([k, F]) =>
    `<button class="tpl ${k === p.fmt ? 'on' : ''}" data-f="${k}"><i style="background:${F.color}"></i>${F.label}</button>`).join('');
}
const NARR_COLORS = ['#000000', '#ffffff', '#241d37', '#5c1f31', '#8c80b5', '#e3d6e4', '#95805f', '#f2ece1'];
function renderFields() {
  const p = curPrint(), F = FORMATS[p.fmt], g = getter(p);
  $('#fields').innerHTML = F.fields.filter(f => !f.when || f.when(g)).map(f => {
    const v = g(f.k), lab = `<span>${T(f.l)}</span>`, cls = 'f' + (f.wide ? ' wide' : '');
    switch (f.t) {
      case 'toggle': return `<label class="f tog wide"><input type="checkbox" data-k="${f.k}" ${v ? 'checked' : ''}><span>${T(f.l)}</span></label>`;
      case 'select': return `<label class="${cls}">${lab}<select data-k="${f.k}">${f.o.map(([a, b]) => `<option value="${a}" ${a === v ? 'selected' : ''}>${T(b)}</option>`).join('')}</select></label>`;
      case 'char': return `<label class="${cls}">${lab}<select data-k="${f.k}"><option value="">${T('auto')}</option>${AU.chars.map(c => `<option value="${c.id}" ${c.id === v ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>`;
      case 'img': return `<div class="${cls}">${lab}<button class="imgpick" type="button" data-k="${f.k}">${IMGS[v] ? `<img src="${IMGS[v].src}" alt="">` : ''}<span>${T(IMGS[v] ? 'change' : 'chooseGallery')}</span></button></div>`;
      case 'imgs': {
        const list = igImgs(v);
        return `<div class="${cls}">${lab}<button class="imgspick" type="button" data-k="${f.k}">${list.length ? `<span class="imgs-row">${list.slice(0, 9).map(n => `<img src="${IMGS[n].src}" alt="">`).join('')}${list.length > 9 ? `<b>+${list.length - 9}</b>` : ''}</span>` : ''}<span>${list.length ? T('pickedN', { n: list.length }) + ' · ' + T('change') : T('pickPhotos')}</span></button></div>`;
      }
      case 'area': return `<label class="${cls}">${lab}<textarea data-k="${f.k}" rows="2">${esc(v)}</textarea></label>`;
      case 'color': return `<div class="${cls}">${lab}<div class="colorrow">${NARR_COLORS.map(cc => `<button type="button" class="swatch sm ${cc === v ? 'on' : ''}" style="--c:${cc}" data-ck="${f.k}" data-c="${cc}" aria-label="${cc}"></button>`).join('')}<label class="swatch sm custom ${NARR_COLORS.includes(v) ? '' : 'on'}" style="--c:${esc(v)}" title="${T('otherColor')}"><input type="color" data-k="${f.k}" value="${esc(v)}"></label></div></div>`;
      default: return `<label class="${cls}">${lab}<input type="${f.t === 'number' ? 'number' : 'text'}" data-k="${f.k}" value="${esc(v)}" placeholder="${esc(f.ph ? T(f.ph) : '')}"></label>`;
    }
  }).join('');
}

/* ---------------- Roteiro: inserir linhas ---------------- */
function appendLine(line) {
  const ta = $('#script');
  const v = ta.value.replace(/\s+$/, '');
  ta.value = (v ? v + '\n' : '') + line;
  curPrint().script = ta.value;
  ta.scrollTop = ta.scrollHeight;
  touch();
}
const speakerChar = () => AU.chars.find(c => c.id === speaker) || AU.chars[0];
// põe "nome: " de quem está selecionado na linha do cursor do roteiro (ou numa linha nova)
let lastField = 'msg';
function scriptPrefix() {
  const ta = $('#script'), c = speakerChar(); if (!c) return;
  const pre = keyOf(c) + ': ';
  const v = ta.value, pos = ta.selectionStart ?? v.length;
  const ls = v.lastIndexOf('\n', pos - 1) + 1, le = v.indexOf('\n', pos) < 0 ? v.length : v.indexOf('\n', pos);
  const line = v.slice(ls, le);
  let out, cur;
  if (!line.trim() || /^[^:{}]{1,40}:\s*$/.test(line)) { out = v.slice(0, ls) + pre + v.slice(le); cur = ls + pre.length; }
  else { out = v.slice(0, le) + '\n' + pre + v.slice(le); cur = le + 1 + pre.length; }
  ta.value = out; ta.focus(); ta.setSelectionRange(cur, cur);
  curPrint().script = ta.value; touch();
}
// painel de emojis: põe na caixinha de mensagem (ou no roteiro, se estava escrevendo lá)
const EMOJIS = '😂 🤣 😭 🥹 🥺 😍 🥰 😘 😊 🙂 😉 😅 😆 😁 😳 😱 😡 🤬 😤 😒 🙄 😏 😐 😶 🫠 🤔 🤨 😬 🤭 🫢 😴 🤡 💀 👀 🙏 👍 👎 👏 🙌 🤝 💪 🫶 ❤️ 🩷 🧡 💛 💚 💙 💜 🖤 🤍 💔 ❤️‍🔥 💕 💖 ✨ 🔥 💯 🎉 🥳 🌹 🌸 ⭐ 🌙 ☀️ 🍓 🍷 ☕ 📸 🎵 🎤 💍 💋 🐰 🐻 🐯 🐱 🐶 🦋 ✅ ❌ ‼️ ❓'.split(' ');
function openEmoji() {
  const el = $('#modal');
  openSheet(el, `<div class="sheet-head"><b>Emoji</b><button class="x" data-close>×</button></div><div class="emoji-grid">${EMOJIS.map(e => `<button type="button">${e}</button>`).join('')}</div>`);
  el.querySelectorAll('.emoji-grid button').forEach(b => b.onclick = () => {
    const tgt = lastField === 'script' ? $('#script') : $('#msgInput');
    const a = tgt.selectionStart ?? tgt.value.length, z = tgt.selectionEnd ?? a;
    tgt.setRangeText(b.textContent, a, z, 'end');
    if (tgt.id === 'script') { curPrint().script = tgt.value; touch(); }
    toast(b.textContent);
  });
}
function sendAs(body) {
  const c = speakerChar();
  if (!c) { toast(T('createCharFirst')); return; }
  appendLine(`${keyOf(c)}: ${body}`.trimEnd());
}
function takeInput(fallback) {
  const inp = $('#msgInput'); const v = inp.value.trim(); inp.value = '';
  return v || fallback;
}

/* ---------------- Modais ---------------- */
function openSheet(el, html) {
  el.innerHTML = `<div class="sheet-card">${html}</div>`;
  el.hidden = false;
}
function closeSheet(el) { el.hidden = true; el.innerHTML = ''; }
for (const id of ['modal', 'picker']) {
  const el = document.getElementById(id);
  el.addEventListener('click', e => { if (e.target === el || e.target.closest('[data-close]')) closeSheet(el); });
}
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (!$('#picker').hidden) closeSheet($('#picker')); else if (!$('#modal').hidden) closeSheet($('#modal'));
});

function openPicker(cb, title = T('pickPhoto')) {
  const el = $('#picker');
  const draw = () => {
    const list = Object.values(IMGS).sort((a, b) => a.n - b.n);
    openSheet(el, `<div class="sheet-head"><b>${esc(title)}</b><button class="x" data-close>×</button></div>
      ${list.length ? `<div class="pick-grid">${list.map(im => `<button class="gimg" data-n="${im.n}"><img src="${im.src}" alt=""><span>${im.n}</span></button>`).join('')}</div>` : `<p class="empty">${T('galleryEmpty2')}</p>`}
      <label class="add btn">${T('uploadPhotos')}<input type="file" accept="image/*" multiple hidden></label>`);
    el.querySelectorAll('.gimg').forEach(b => b.onclick = () => { closeSheet(el); cb(+b.dataset.n); });
    el.querySelector('input[type=file]').onchange = async e => { await addImages(e.target.files); draw(); };
  };
  draw();
}

/* escolher várias fotos, na ordem */
function openMultiPicker(sel, cb) {
  const el = $('#picker'); let pick = [...sel];
  const draw = () => {
    const list = Object.values(IMGS).sort((a, b) => a.n - b.n);
    openSheet(el, `<div class="sheet-head"><b>${T('pickPhotos')}</b><button class="x" data-close>×</button></div>
      <p class="ce-sub">${T('pickOrder')}</p>
      ${list.length ? `<div class="pick-grid">${list.map(im => { const o = pick.indexOf(im.n); return `<button class="gimg ${o >= 0 ? 'sel' : ''}" data-n="${im.n}"><img src="${im.src}" alt="">${o >= 0 ? `<span class="ord">${o + 1}</span>` : `<span>${im.n}</span>`}</button>`; }).join('')}</div>` : `<p class="empty">${T('galleryEmpty2')}</p>`}
      <div class="sheet-actions"><label class="add btn">${T('uploadPhotos')}<input type="file" accept="image/*" multiple hidden></label><button class="ghost" id="mp-clear">${T('nothing')}</button><button class="primary" id="mp-ok">${T('done')}</button></div>`);
    el.querySelectorAll('.gimg').forEach(b => b.onclick = () => {
      const n = +b.dataset.n, o = pick.indexOf(n);
      if (o >= 0) pick.splice(o, 1); else pick.push(n);
      draw();
    });
    el.querySelector('input[type=file]').onchange = async e => { const ns = await addImages(e.target.files); pick.push(...ns); draw(); };
    $('#mp-clear').onclick = () => { pick = []; draw(); };
    $('#mp-ok').onclick = () => { closeSheet(el); cb(pick); };
  };
  draw();
}

/* ---------------- Editar clicando (mensagem ou tweet) ---------------- */
const KIND_LABEL = { text: 'kText', photo: 'kPhoto', sticker: 'kSticker', audio: 'kAudio', deleted: 'kDeleted', call: 'kCall', vcall: 'kVcall', nlike: 'kNlike', nrt: 'kNrt', nfollow: 'kNfollow', nreply: 'kNreply', nmention: 'kNmention' };
function openMsgEditor(i, pi = AU.cur) {
  const p = AU.prints[pi], c = buildCtx(p), it = c.items[i];
  if (!it || it.type !== 'msg') return;
  if (it.src) return openMsgEditor(it.src.i, it.src.pi); // tweet puxado de outro print: edita no original
  const el = $('#modal');
  const tw = p.fmt === 'twitter', screen = c.g('screen');
  const ig = p.fmt === 'instagram', igDm = ig && screen === 'dm', igCm = ig && screen === 'post';
  const chat = isChatPrint(p);
  const kinds = igDm ? ['text', 'photo', 'sticker', 'audio'] : igCm ? ['text'] : !tw ? ['text', 'photo', 'sticker', 'audio', 'deleted', 'call', 'vcall'] : screen === 'notif' ? ['text', 'nlike', 'nrt', 'nfollow', 'nreply', 'nmention'] : ['text', 'photo'];
  const isTweet = tw && !chat && !['nlike', 'nrt', 'nfollow'].includes(it.kind);
  const commit = () => { p.script = serialize(c.items.filter(x => !x.src), c.g('time')); if (pi === AU.cur) $('#script').value = p.script; touch(); };
  const draw = () => {
    const prev = c.items.slice(0, i).filter(x => x.type === 'msg' && x.text);
    const chars = [...AU.chars, ...(it.who.ghost ? [it.who] : [])];
    const reIdx = it.re ? prev.findIndex(x => clean(x.text) === it.re.text) : -1;
    const qIdx = it.quote ? prev.findIndex(x => clean(x.text) === it.quote.text) : -1;
    const textLabel = it.kind === 'photo' ? 'caption' : ['nlike', 'nrt'].includes(it.kind) ? 'postText' : 'text';
    const nScale = screen === 'tweet' && c.items.find(x => x.type === 'msg') !== it ? .04 : 1;
    const auto = isTweet ? stats(it, nScale, c.g('nums')) : null;
    const optList = (sel, cur, idx) => `<option value="">${T('nothing')}</option>${cur && idx < 0 ? `<option value="keep" selected>${esc(cur.name)}: ${esc(cur.text.slice(0, 50))}</option>` : ''}${prev.map((x, j) => `<option value="${x.i}" ${j === idx ? 'selected' : ''}>${esc(x.who.name)}: ${esc(x.text.slice(0, 50))}</option>`).join('')}`;
    openSheet(el, `<div class="sheet-head"><b>${T(igCm ? 'editComment' : tw && !chat ? 'editPost' : 'editMsg')}</b><button class="x" data-close>×</button></div>
      <div class="fields">
        <label class="f"><span>${T('who')}</span><select id="me-who">${chars.map(ch => `<option value="${ch.id}" ${ch.id === it.who.id ? 'selected' : ''}>${esc(ch.name)}</option>`).join('')}</select></label>
        <label class="f"><span>${T('kind')}</span><select id="me-kind">${kinds.map(k => `<option value="${k}" ${k === it.kind ? 'selected' : ''}>${T(tw && !chat && k === 'text' ? 'kTweet' : KIND_LABEL[k])}</option>`).join('')}</select></label>
        ${['text', 'photo', 'nlike', 'nrt', 'nreply', 'nmention'].includes(it.kind) ? `<label class="f wide"><span>${T(textLabel)}</span><textarea id="me-text">${esc(it.text)}</textarea></label>` : ''}
        ${['photo', 'sticker'].includes(it.kind) ? `<div class="f wide"><span>${T('photo')}</span><button class="imgpick" id="me-img" type="button">${IMGS[it.img] ? `<img src="${IMGS[it.img].src}" alt="">` : ''}<span>${T(IMGS[it.img] ? 'change' : 'chooseGallery')}</span></button></div>` : ''}
        ${it.kind === 'audio' ? `<label class="f"><span>${T('duration')}</span><input id="me-dur" value="${esc(it.dur)}"></label>` : ''}
        <label class="f"><span>${T('timeL')}</span><input id="me-time" value="${esc(it.time)}"></label>
        ${isTweet ? `<label class="f"><span>${T('dateL')}</span><input id="me-date" value="${esc(it.date || '')}" placeholder="${esc(nScale === 1 && screen === 'tweet' ? c.g('date') : xAgo(c, it))}"></label>` : ''}
        ${(chat || igCm || (isTweet && ['tweet', 'timeline'].includes(screen) && prev.length)) && !['deleted', 'call', 'vcall'].includes(it.kind) ? `<label class="f wide"><span>${T(igCm ? 'replyingToCm' : tw ? 'xReplying' : 'replyingTo')}</span><select id="me-re">${optList('re', it.re, reIdx)}</select></label>` : ''}
        ${igDm ? `<label class="f"><span>${T('reactL')}</span><input id="me-react" value="${esc(it.react || '')}" placeholder="❤️"></label>
          <div class="f"><span>${T('storyReL')}</span><button class="imgpick" id="me-story" type="button">${IMGS[it.story] ? `<img src="${IMGS[it.story].src}" alt="">` : ''}<span>${T(IMGS[it.story] ? 'change' : 'chooseGallery')}</span></button>${it.story ? `<button class="linkbtn" id="me-story-x" type="button">${T('removePhoto')}</button>` : ''}</div>` : ''}
        ${igCm ? `<label class="f"><span>${T('likesL')}</span><input data-st="likes" value="${esc((it.st && it.st.likes) || '')}" placeholder="${esc(T('autoPh'))}"></label>
          <label class="f tog wide"><input type="checkbox" data-flag="iliked" ${it.iliked ? 'checked' : ''}><span>${T('ilikedCm')}</span></label>` : ''}
        ${isTweet ? `<label class="f wide"><span>${T('quoting')}</span><select id="me-q">${optList('q', it.quote, qIdx)}</select></label>
          <p class="ce-sub">${T('numbersHint')}</p>
          <div class="f wide numrand"><button type="button" class="ghost" data-rand="zero">${T('numZero')}</button><button type="button" class="ghost" data-rand="few">${T('numFewR')}</button><button type="button" class="ghost" data-rand="many">${T('numManyR')}</button></div>
          ${['likes', 'reposts', 'replies', 'views'].map(k => `<label class="f"><span>${T(k + 'L')}</span><input data-st="${k}" value="${esc((it.st && it.st[k]) || '')}" placeholder="${esc(auto[k] || '0')}"></label>`).join('')}
          <label class="f tog wide"><input type="checkbox" data-flag="iliked" ${it.iliked ? 'checked' : ''}><span>${T('ilikedL')}</span></label>
          <label class="f tog wide"><input type="checkbox" data-flag="irt" ${it.irt ? 'checked' : ''}><span>${T('irtL')}</span></label>
          ${screen === 'profile' ? `<label class="f tog wide"><input type="checkbox" data-flag="pinned" ${it.pinned ? 'checked' : ''}><span>${T('pinnedL')}</span></label>` : ''}` : ''}
      </div>
      <div class="sheet-actions"><button class="ghost danger" id="me-del">${T('delMsg')}</button><button class="ghost" id="me-add">${T('addBelow')}</button><button class="primary" data-close>${T('done')}</button></div>`);
    $('#me-who').onchange = e => { it.who = chars.find(ch => ch.id === e.target.value) || it.who; commit(); };
    $('#me-kind').onchange = e => {
      it.kind = e.target.value;
      if (it.kind === 'audio' && !it.dur) it.dur = '0:15';
      commit(); draw();
      if ((it.kind === 'photo' || it.kind === 'sticker') && !it.img) openPicker(n => { it.img = n; commit(); draw(); });
    };
    const tx = $('#me-text'); if (tx) tx.oninput = () => { it.text = tx.value.replace(/\n/g, ' // '); commit(); };
    const ib = $('#me-img'); if (ib) ib.onclick = () => openPicker(n => { it.img = n; commit(); draw(); });
    const du = $('#me-dur'); if (du) du.oninput = () => { it.dur = du.value.trim() || '0:15'; commit(); };
    $('#me-time').oninput = e => { it.time = e.target.value; commit(); };
    const dt = $('#me-date'); if (dt) dt.oninput = () => { if (dt.value.trim()) it.date = dt.value.trim(); else delete it.date; commit(); };
    const pick = (sel, field) => {
      if (!sel) return;
      sel.onchange = () => {
        if (sel.value === '') delete it[field];
        else if (sel.value !== 'keep') { const x = c.items[+sel.value]; it[field] = { name: keyOf(x.who), text: clean(x.text).slice(0, 140), who: x.who }; }
        commit();
      };
    };
    pick($('#me-re'), 're'); pick($('#me-q'), 'quote');
    const rx = $('#me-react'); if (rx) rx.oninput = () => { if (rx.value.trim()) it.react = rx.value.trim(); else delete it.react; commit(); };
    const sb = $('#me-story'); if (sb) sb.onclick = () => openPicker(n => { it.story = n; commit(); draw(); }, T('pickStory'));
    const sx = $('#me-story-x'); if (sx) sx.onclick = () => { delete it.story; commit(); draw(); };
    el.querySelectorAll('[data-st]').forEach(inp => inp.oninput = () => { (it.st = it.st || {})[inp.dataset.st] = inp.value.trim(); commit(); });
    el.querySelectorAll('[data-rand]').forEach(b => b.onclick = () => {
      // sorteia números novos só pra este tweet (ou zera)
      const m = b.dataset.rand, r = m === 'zero' ? null : autoStats({ ...it, text: (it.text || '') + Math.random() }, nScale * NUM_SCALE[m], m === 'many' ? Math.max(1, 400 * nScale) : 1);
      it.st = { likes: r ? cfmt(r.likes) : '0', reposts: r ? cfmt(r.reposts) : '0', replies: r ? cfmt(r.replies) : '0', views: r ? cfmt(r.views) : '0' };
      commit(); draw();
    });
    el.querySelectorAll('[data-flag]').forEach(cb => cb.onchange = () => { it[cb.dataset.flag] = cb.checked; commit(); });
    $('#me-del').onclick = () => { c.items.splice(i, 1); commit(); closeSheet(el); };
    $('#me-add').onclick = () => {
      c.items.splice(i + 1, 0, { type: 'msg', who: it.who, kind: 'text', text: T('newMsg'), time: it.time });
      commit(); openMsgEditor(i + 1, pi);
    };
  };
  draw();
}

/* ---------------- Pop-up do personagem ---------------- */
const getPath = (o, path) => path.split('.').reduce((a, k) => a == null ? a : a[k], o);
function setPath(o, path, v) {
  const ks = path.split('.'); let a = o;
  ks.slice(0, -1).forEach(k => { if (a[k] == null || typeof a[k] !== 'object') a[k] = {}; a = a[k]; });
  a[ks[ks.length - 1]] = v;
}
const NETS = {
  tw: { label: 'Twitter', fields: [
    ['name', 'nProfileName', 'text'], ['handle', '@', 'text'],
    ['avatar', 'nTwPhoto', 'img'], ['cover', 'nCover', 'cover'],
    ['bio', 'nBio', 'area'], ['location', 'nLocation', 'text'], ['link', 'nLink', 'text'], ['joined', 'nJoined', 'text', 'nJoinedPh'],
    ['following', 'nFollowing', 'text', 'ex: 312'], ['followers', 'nFollowers', 'text', 'ex: 12,4 mil'],
    ['verified', 'nVerified', 'toggle'], ['private', 'nPrivate', 'toggle']] },
  ig: { label: 'Instagram', fields: [
    ['name', 'nProfileName', 'text'], ['handle', '@', 'text'],
    ['avatar', 'nIgPhoto', 'img'], ['bio', 'nBio', 'area'], ['link', 'nLink', 'text'],
    ['posts', 'nPosts', 'text', 'ex: 48'], ['followers', 'nFollowers', 'text', 'ex: 2.341'], ['following', 'nFollowing', 'text', 'ex: 580'],
    ['verified', 'nVerified', 'toggle'], ['private', 'nPrivate', 'toggle']] },
};
function openCharEditor(id, tab = 'geral') {
  const c = AU.chars.find(x => x.id === id); if (!c) return;
  const el = $('#modal');
  let oldKey = keyOf(c);
  const changed = () => { renderChars(); renderSpeakers(); renderFields(); touch(); };
  const imgBtn = (path, cls = 'imgpick') => {
    const n = getPath(c, path);
    return `<button class="${cls}" type="button" data-img="${path}">${IMGS[n] ? `<img src="${IMGS[n].src}" alt="">` : ''}<span>${T(IMGS[n] ? 'change' : 'choose')}</span></button>`;
  };
  const draw = () => {
    let body = '';
    if (tab === 'geral') {
      body = `<div class="fields">
        <label class="f"><span>${T('mainHandle')}</span><input data-path="handle" value="${esc(c.handle || '')}" placeholder="${T('exHandle')}"></label>
        <label class="f"><span>${T('phone')}</span><input data-path="phone" value="${esc(c.phone || '')}" placeholder="+55 11 9…"></label>
        <p class="ce-sub">${T('geralHint', { k: esc(keyOf(c)) })}</p>
      </div>`;
    } else if (NETS[tab]) {
      const N = NETS[tab];
      body = `<div class="fields">${N.fields.map(([k, l, t, ph]) => {
        const path = `${tab}.${k}`, v = getPath(c, path);
        if (t === 'toggle') return `<label class="f tog wide"><input type="checkbox" data-path="${path}" ${v ? 'checked' : ''}><span>${T(l)}</span></label>`;
        if (t === 'img') return `<div class="f"><span>${T(l)}</span>${imgBtn(path)}</div>`;
        if (t === 'cover') { const im = IMGS[v]; return `<div class="ce-cover" data-img="${path}" style="${im ? `background-image:url('${im.src}')` : ''}"><span>${T(im ? 'changeCover' : 'chooseCover')}</span></div>`; }
        if (t === 'area') return `<label class="f wide"><span>${T(l)}</span><textarea data-path="${path}">${esc(v || '')}</textarea></label>`;
        const fallback = k === 'name' ? c.name : k === 'handle' ? (c.handle || '') : '';
        return `<label class="f"><span>${T(l)}</span><input data-path="${path}" value="${esc(v || '')}" placeholder="${esc(ph ? T(ph) : fallback)}"></label>`;
      }).join('')}</div>`;
    } else if (tab === 'cel') {
      const others = AU.chars.filter(o => o.id !== c.id);
      const on = hasDiff(c);
      const isOn = o => { const ct = c.contacts && c.contacts[o.id]; return !!ct && ct.on !== false; };
      if (!others.length) body = `<p class="empty">${T('needOthers')}</p>`;
      else {
        body = `<label class="f tog ce-q"><input type="checkbox" id="ce-diff" ${on ? 'checked' : ''}><span>${esc(T('diffQ', { n: c.name }))}</span></label>`;
        if (on) {
          body += `<div class="ce-sub" style="margin-top:12px">${T('onWhosePhone')}</div>
            <div class="ce-checks">${others.map(o => `<label class="ce-check ${isOn(o) ? 'on' : ''}"><input type="checkbox" data-owner="${o.id}" ${isOn(o) ? 'checked' : ''}><img src="${avatarSrc(o)}" alt="">${esc(o.name)}</label>`).join('')}</div>`;
          const chosen = others.filter(isOn);
          body += chosen.length ? chosen.map(o => {
            const ct = c.contacts[o.id], n = ct.avatar;
            return `<div class="ce-phone"><div class="who">${esc(T('onPhoneOf', { n: o.name }))}</div>
              <button class="ce-ph-av" type="button" data-img="contacts.${o.id}.avatar" title="${T('diffPhoto')}">${IMGS[n] ? `<img src="${IMGS[n].src}" alt="">` : `<img src="${avatarSrc(c)}" alt="" style="opacity:.35">`}</button>
              <input data-path="contacts.${o.id}.name" value="${esc(ct.name || '')}" placeholder="${esc(T('savedAs'))}">
              ${n ? `<button class="linkbtn" data-clear="contacts.${o.id}.avatar">${T('removePhoto')}</button>` : '<span></span>'}</div>`;
          }).join('') : `<p class="hint">${T('markAbove')}</p>`;
        }
      }
    }
    openSheet(el, `<div class="sheet-head"><b>${T('character')}</b><button class="x" data-close>×</button></div>
      <div class="ce-top"><button class="ce-av" type="button" data-img="avatar" data-label="${T('change')}"><img src="${avatarSrc(c)}" alt=""></button>
        <label class="f"><span>${T('name')}</span><input id="ce-name" value="${esc(c.name)}"></label></div>
      <div class="ce-tabs">${[['geral', T('tabGeneral')], ['tw', 'Twitter'], ['ig', 'Instagram'], ['cel', T('tabPhones')]].map(([k, l]) => `<button data-tab="${k}" class="${k === tab ? 'on' : ''}">${l}</button>`).join('')}</div>
      ${body}
      <div class="sheet-actions"><button class="ghost danger" id="ce-del">${T('del')}</button><button class="ghost" id="ce-lib">${T('saveLib')}</button><button class="primary" data-close>${T('done')}</button></div>`);

    $('#ce-name').oninput = e => { c.name = e.target.value; el.querySelector('.ce-av img').src = avatarSrc(c); changed(); };
    $('#ce-name').onchange = () => { const nk = keyOf(c); if (nk !== oldKey) renameInScripts(oldKey, nk); oldKey = nk; changed(); };
    el.querySelectorAll('.ce-tabs button').forEach(b => b.onclick = () => { tab = b.dataset.tab; draw(); });
    el.querySelectorAll('[data-path]').forEach(inp => {
      inp.addEventListener(inp.type === 'checkbox' ? 'change' : 'input', () => {
        let v = inp.type === 'checkbox' ? inp.checked : inp.value;
        if (/handle$/.test(inp.dataset.path)) v = String(v).replace(/^@/, '');
        setPath(c, inp.dataset.path, v); changed();
      });
    });
    el.querySelectorAll('[data-img]').forEach(b => b.onclick = () =>
      openPicker(n => { setPath(c, b.dataset.img, n); changed(); draw(); }, b.dataset.img === 'avatar' ? T('photoOf', { n: c.name }) : T('pickPhoto')));
    const df = $('#ce-diff'); if (df) df.onchange = () => { c.diff = df.checked; changed(); draw(); };
    el.querySelectorAll('[data-owner]').forEach(cb => cb.onchange = () => {
      const oid = cb.dataset.owner;
      c.contacts = c.contacts || {};
      c.contacts[oid] = { ...(c.contacts[oid] || {}), on: cb.checked }; // desmarcar guarda o que já foi escrito
      changed(); draw();
    });
    el.querySelectorAll('[data-clear]').forEach(b => b.onclick = () => { setPath(c, b.dataset.clear, null); changed(); draw(); });
    $('#ce-del').onclick = () => {
      if (!confirm(T('confirmRemoveChar', { n: c.name }))) return;
      AU.chars = AU.chars.filter(x => x !== c);
      AU.chars.forEach(o => { if (o.contacts) delete o.contacts[c.id]; });
      closeSheet(el); changed();
    };
    $('#ce-lib').onclick = () => saveToLibrary(c);
  };
  draw();
}

/* ---------------- Biblioteca geral de personagens ---------------- */
const IMG_PATHS = c => ['avatar', 'tw.avatar', 'tw.cover', 'ig.avatar', ...Object.keys(c.contacts || {}).map(k => `contacts.${k}.avatar`)];
async function saveToLibrary(c) {
  const copy = structuredClone(c);
  const imgs = {};
  for (const p of IMG_PATHS(copy)) { const n = getPath(copy, p); if (IMGS[n]) imgs[n] = { src: IMGS[n].src, w: IMGS[n].w, h: IMGS[n].h }; }
  // "no celular de" fica guardado pelo nome de quem é o celular (os ids mudam entre AUs)
  const contacts = {};
  for (const [oid, ct] of Object.entries(copy.contacts || {})) { const o = AU.chars.find(x => x.id === oid); if (o) contacts[o.name] = ct; }
  copy.contacts = contacts;
  const libId = c.libId || uid();
  c.libId = libId; scheduleSave();
  delete copy.id;
  await DB.put('lib', { id: libId, char: copy, imgs, updated: Date.now() });
  toast(T('libSaved', { n: c.name }));
}
async function importFromLibrary(entry) {
  const c = structuredClone(entry.char);
  c.id = uid(); c.libId = entry.id;
  const map = {};
  for (const [oldN, im] of Object.entries(entry.imgs || {})) {
    const n = AU.nextImg++;
    const rec = { id: `${AU.id}:${n}`, au: AU.id, n, src: im.src, w: im.w, h: im.h };
    await DB.put('imgs', rec); IMGS[n] = rec; map[oldN] = n;
  }
  const contacts = {};
  for (const [ownerName, ct] of Object.entries(c.contacts || {})) {
    const o = AU.chars.find(x => norm(x.name) === norm(ownerName)); if (o) contacts[o.id] = ct;
  }
  c.contacts = contacts;
  for (const p of IMG_PATHS(c)) { const n = getPath(c, p); if (n != null) setPath(c, p, map[n] ?? null); }
  AU.chars.push(c);
  renderChars(); renderSpeakers(); renderGallery(); renderFields(); touch();
  toast(T('libImported', { n: c.name }));
}
async function openLibrary() {
  const el = $('#modal');
  const list = (await DB.all('lib')).sort((a, b) => norm(a.char.name).localeCompare(norm(b.char.name)));
  const src = e => { const n = e.char.avatar; return e.imgs && e.imgs[n] ? e.imgs[n].src : initials(e.char.name); };
  openSheet(el, `<div class="sheet-head"><b>${T('libTitle')}</b><button class="x" data-close>×</button></div>
    <p class="ce-sub" style="margin-bottom:12px">${T('libHint')}</p>
    ${list.length ? `<div class="lib-list">${list.map(e => `<div class="lib-row" data-id="${e.id}"><img src="${src(e)}" alt=""><b>${esc(e.char.name)}</b>${AU.chars.some(c => c.libId === e.id) ? `<small class="note">${T('libInAU')}</small>` : ''}<button class="primary" data-act="add">${T('libUse')}</button><button data-act="del" class="danger">×</button></div>`).join('')}</div>`
      : `<p class="empty">${T('libEmpty')}</p>`}`);
  el.querySelectorAll('.lib-row').forEach(row => row.onclick = async e => {
    const act = e.target.closest('[data-act]')?.dataset.act; if (!act) return;
    const entry = list.find(x => x.id === row.dataset.id);
    if (act === 'add') { await importFromLibrary(entry); closeSheet(el); }
    if (act === 'del' && confirm(T('libConfirmDel', { n: entry.char.name }))) { await DB.del('lib', entry.id); openLibrary(); }
  });
}

/* ---------------- Baixar ---------------- */
async function capture(html) {
  const off = $('#offscreen');
  off.innerHTML = html;
  const node = off.firstElementChild;
  await document.fonts.ready;
  await Promise.all([...node.querySelectorAll('img')].map(im => im.decode ? im.decode().catch(() => { }) : null));
  try { return await htmlToImage.toPng(node, { pixelRatio: 3 }); }
  finally { off.innerHTML = ''; }
}
async function exportPrints(indices, btn) {
  if (typeof htmlToImage === 'undefined') { toast(T('noNet')); return; }
  const label = btn.innerHTML; btn.disabled = true; btn.textContent = T('generating');
  const files = [];
  try {
    for (const pi of indices) {
      const scr = screensFor(AU.prints[pi]);
      for (let s = 0; s < scr.length; s++) {
        const url = await capture(scr[s]);
        files.push({ name: `${slug(AU.title)}-${String(pi + 1).padStart(2, '0')}${scr.length > 1 ? '-' + (s + 1) : ''}.png`, url });
      }
    }
  } catch (e) { console.error(e); toast(T('genFail')); return; }
  finally { btn.disabled = false; btn.innerHTML = label; }
  if (isMobile()) return showResults(files);
  for (const f of files) {
    const a = document.createElement('a'); a.href = f.url; a.download = f.name;
    document.body.appendChild(a); a.click(); a.remove();
    await sleep(300);
  }
  toast(files.length === 1 ? T('downloaded1') : T('downloadedN', { n: files.length }));
}
function showResults(files) {
  const el = $('#modal');
  openSheet(el, `<div class="sheet-head"><b>${files.length === 1 ? T('yourPrint') : T('nImages', { n: files.length })}</b><button class="x" data-close>×</button></div>
    <p class="hint" style="margin:0 0 12px">${T('holdToSave')}</p>
    <div class="results">${files.map(f => `<img src="${f.url}" alt="${esc(f.name)}">`).join('')}</div>
    <div class="sheet-actions"><button class="primary" id="shareAll">${T('saveShare')}</button></div>`);
  $('#shareAll').onclick = async () => {
    try {
      const fs = await Promise.all(files.map(async f => new File([await (await fetch(f.url)).blob()], f.name, { type: 'image/png' })));
      if (navigator.canShare && navigator.canShare({ files: fs })) { await navigator.share({ files: fs }); return; }
    } catch (e) { if (e.name === 'AbortError') return; }
    for (const f of files) { const a = document.createElement('a'); a.href = f.url; a.download = f.name; a.click(); await sleep(300); }
  };
}

/* ---------------- Baixar vários: escolher telas, ZIP ou separados ---------------- */
const fileSafe = s => String(s || 'AU').replace(/[\\/:*?"<>|]+/g, '').trim() || 'AU';
function openDownloadPicker() {
  const all = [];
  AU.prints.forEach((p, pi) => screensFor(p).forEach((h, s, arr) => all.push({ pi, s, n: arr.length, h })));
  const sel = new Set(all.map((_, k) => k));
  const el = $('#modal');
  const groups = AU.prints.map((p, pi) => {
    const ks = all.map((x, k) => x.pi === pi ? k : -1).filter(k => k >= 0);
    return `<div class="dl-group"><button type="button" class="dl-ghead" data-g="${pi}"><b>${pi + 1}</b> ${esc(kindLabel(kindOf(p)))}${ks.length > 1 ? ` <small>· ${T('nScreens', { n: ks.length })}</small>` : ''}</button>
      <div class="dl-row">${ks.map(k => `<button type="button" class="dl-thumb on" data-k="${k}"><div class="dl-mini"><div class="dl-zoom">${all[k].h}</div></div><span class="dl-check">✓</span>${all[k].n > 1 ? `<small>${all[k].s + 1}/${all[k].n}</small>` : ''}</button>`).join('')}</div></div>`;
  }).join('');
  openSheet(el, `<div class="sheet-head"><b>${T('dlPickTitle')}</b><button class="x" data-close>×</button></div>
    <div class="dl-bar"><span id="dlCount"></span><button type="button" class="linkbtn" id="dlAllOn">${T('dlSelAll')}</button><button type="button" class="linkbtn" id="dlAllOff">${T('dlSelNone')}</button></div>
    <div class="dl-list">${groups}</div>
    <div class="sheet-actions"><button class="ghost" id="dlSep">${T('dlSeparate')}</button><button class="primary" id="dlZip">${T('dlZip')}</button></div>`);
  const sync = () => {
    el.querySelectorAll('.dl-thumb').forEach(b => b.classList.toggle('on', sel.has(+b.dataset.k)));
    $('#dlCount').textContent = T('dlSelected', { n: sel.size });
    $('#dlZip').disabled = $('#dlSep').disabled = !sel.size;
  };
  el.querySelectorAll('.dl-thumb').forEach(b => b.onclick = () => { const k = +b.dataset.k; sel.has(k) ? sel.delete(k) : sel.add(k); sync(); });
  el.querySelectorAll('.dl-ghead').forEach(b => b.onclick = () => {
    const ks = all.map((x, k) => x.pi === +b.dataset.g ? k : -1).filter(k => k >= 0);
    const allOn = ks.every(k => sel.has(k)); ks.forEach(k => allOn ? sel.delete(k) : sel.add(k)); sync();
  });
  $('#dlAllOn').onclick = () => { all.forEach((_, k) => sel.add(k)); sync(); };
  $('#dlAllOff').onclick = () => { sel.clear(); sync(); };
  const run = async (zip, btn) => {
    if (typeof htmlToImage === 'undefined') { toast(T('noNet')); return; }
    const ks = [...sel].sort((a, b) => a - b), files = [];
    const label = btn.textContent; el.querySelectorAll('.sheet-actions button').forEach(b => b.disabled = true);
    const pad = String(all.length).length < 2 ? 2 : String(all.length).length;
    try {
      for (let j = 0; j < ks.length; j++) {
        btn.textContent = T('generatingN', { a: j + 1, b: ks.length });
        // número da tela na ordem da história (mesmo número mesmo se baixar só algumas)
        files.push({ name: `${fileSafe(AU.title)} ${String(ks[j] + 1).padStart(pad, '0')}.png`, url: await capture(all[ks[j]].h) });
      }
    } catch (e) { console.error(e); toast(T('genFail')); return; }
    finally { btn.textContent = label; el.querySelectorAll('.sheet-actions button').forEach(b => b.disabled = false); }
    if (zip) {
      const blob = makeZip(await Promise.all(files.map(async f => ({ name: f.name, data: new Uint8Array(await (await fetch(f.url)).arrayBuffer()) }))));
      const url = URL.createObjectURL(blob), a = document.createElement('a');
      a.href = url; a.download = `${fileSafe(AU.title)}.zip`; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      toast(T('downloadedZip', { n: files.length })); closeSheet(el); return;
    }
    closeSheet(el);
    if (isMobile()) return showResults(files);
    for (const f of files) { const a = document.createElement('a'); a.href = f.url; a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); await sleep(300); }
    toast(files.length === 1 ? T('downloaded1') : T('downloadedN', { n: files.length }));
  };
  $('#dlZip').onclick = e => run(true, e.currentTarget);
  $('#dlSep').onclick = e => run(false, e.currentTarget);
  sync();
}
// ZIP simples (sem compressão: PNG já é comprimido)
const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC_T[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function makeZip(files) {
  const enc = new TextEncoder(), parts = [], central = []; let off = 0;
  const now = new Date(), dt = ((now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)), dd = (((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate());
  for (const f of files) {
    const name = enc.encode(f.name), crc = crc32(f.data), sz = f.data.length;
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
    h.setUint16(10, dt, true); h.setUint16(12, dd, true); h.setUint32(14, crc, true); h.setUint32(18, sz, true); h.setUint32(22, sz, true);
    h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
    parts.push(h.buffer, name, f.data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
    c.setUint16(12, dt, true); c.setUint16(14, dd, true); c.setUint32(16, crc, true); c.setUint32(20, sz, true); c.setUint32(24, sz, true);
    c.setUint16(28, name.length, true); c.setUint32(42, off, true);
    central.push(c.buffer, name);
    off += 30 + name.length + sz;
  }
  const cdSize = central.reduce((a, b) => a + b.byteLength, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, cdSize, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...central, e.buffer], { type: 'application/zip' });
}

/* ---------------- Backup ---------------- */
async function exportBackup(au) {
  const imgs = await DB.imgsOf(au.id);
  const data = { app: 'austudio', v: 1, au, imgs: imgs.map(({ n, src, w, h }) => ({ n, src, w, h })) };
  const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
  const a = document.createElement('a'); a.href = url; a.download = `${slug(au.title)}.austudio.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  toast(T('backupDone'));
}
async function importBackup(file) {
  try {
    const data = JSON.parse(await file.text());
    if (data.app !== 'austudio' || !data.au) throw new Error('arquivo inválido');
    const au = { ...data.au, id: uid(), updated: Date.now() };
    await DB.put('aus', au);
    for (const im of data.imgs || []) await DB.put('imgs', { id: `${au.id}:${im.n}`, au: au.id, ...im });
    toast(T('imported', { t: au.title }));
    openAU(au.id);
  } catch (e) { console.error(e); toast(T('badBackup')); }
}

/* ---------------- AUs ---------------- */
const SAMPLE = [
  '-- Hoje\n@21:04\nbia: lek\nbia: cd tu\n@22:26\nana: tô dando um rolê no shopping // tomando sorvete\nana: acordei meio mal ainda\n@22:27\nbia: {re ana: acordei meio mal ainda} slg que a parada é séria agora\nbia: {audio 0:14}\nana: QUE',
  "-- Today\n@21:04\nbia: hey\nbia: where are you\n@22:26\nana: walking around the mall // getting ice cream\nana: still feeling kinda bad\n@22:27\nbia: {re ana: still feeling kinda bad} ok this is serious now\nbia: {audio 0:14}\nana: WHAT",
  '-- Hoy\n@21:04\nbia: oye\nbia: dónde estás\n@22:26\nana: paseando por el centro comercial // tomando helado\nana: todavía me siento mal\n@22:27\nbia: {re ana: todavía me siento mal} ok esto ya es serio\nbia: {audio 0:14}\nana: QUÉ',
];
function newAUObject() {
  const a = { id: uid(), name: 'Ana', handle: 'ana' }, b = { id: uid(), name: 'Bia', handle: 'bia' };
  return {
    id: uid(), title: T('newAUTitle'), created: Date.now(), updated: Date.now(), nextImg: 1, cur: 0,
    chars: [a, b],
    prints: [{ id: uid(), fmt: 'whatsapp', s: {}, script: SAMPLE[LI()] }],
  };
}
function when(ts) {
  const d = new Date(ts);
  return d.toLocaleDateString(LOCALE(), { day: '2-digit', month: 'short' }) + ' ' + T('at') + ' ' + d.toLocaleTimeString(LOCALE(), { hour: '2-digit', minute: '2-digit' });
}
/* cores dos cards (capa) */
const CARD_COLORS = ['#5c1f31', '#8c80b5', '#241d37', '#95805f', '#7d3149', '#6b5f99', '#a796c4', '#3a2f52'];
// cores antigas (verde, terracota…) viram a cor da paleta nova na mesma posição
const OLD_COLORS = ['#5b7036', '#c4552f', '#d39a1c', '#9c3a52', '#3f7192', '#6b4a7a', '#2f3a24', '#c98a6b'];
const auColor = a => { const o = OLD_COLORS.indexOf(a.color); return o >= 0 ? CARD_COLORS[o] : a.color || CARD_COLORS[hash(a.id) % CARD_COLORS.length]; };
const ICO = {
  pencil: SV('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>'),
  download: SV('<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>'),
  trash: SV('<path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13"/>'),
};
function showView(id) {
  for (const v of ['home', 'studio', 'tutorial']) $('#' + v).hidden = v !== id;
  window.scrollTo(0, 0);
}
async function showHome() {
  AU = null; IMGS = {};
  applyI18n();
  showView('home');
  if (location.hash) history.replaceState(null, '', location.pathname);
  const aus = (await DB.all('aus')).sort((a, b) => b.updated - a.updated);
  const covers = {};
  await Promise.all(aus.filter(a => a.cover).map(async a => { const im = await DB.get('imgs', `${a.id}:${a.cover}`); if (im) covers[a.id] = im.src; }));
  const fmts = a => [...new Set(a.prints.map(p => FORMATS[p.fmt]?.label).filter(Boolean))].join(' · ');
  $('#auList').innerHTML = aus.map(a => {
    const t = esc(a.title);
    return `<article class="au-card" data-id="${a.id}" style="--c:${auColor(a)}">
      <button class="au-cover" data-act="open" aria-label="${T('open')}: ${t}">${covers[a.id] ? `<img src="${covers[a.id]}" alt="">` : `<span class="au-letter">${esc(([...a.title.trim()][0] || 'A').toUpperCase())}</span>`}</button>
      <div class="au-info"><span class="au-tag">${esc(fmts(a)) || T('emptyAU')}</span><h3>${t}</h3>
        <p>${T(a.prints.length === 1 ? 'printsN1' : 'printsN', { n: a.prints.length })} · ${T(a.chars.length === 1 ? 'charsN1' : 'charsN', { n: a.chars.length })}</p>
        <small>${T('edited', { d: when(a.updated) })}</small>
        <div class="au-actions"><button class="pill" data-act="open">${T('open')}</button>
          <button class="ic" data-act="style" title="${T('coverColor')}" aria-label="${T('coverColor')}">${ICO.pencil}</button>
          <button class="ic" data-act="backup" title="${T('backup')}" aria-label="${T('backup')}">${ICO.download}</button>
          <button class="ic danger" data-act="del" title="${T('del')}" aria-label="${T('del')}">${ICO.trash}</button></div></div>
    </article>`;
  }).join('') + `<button class="au-new" id="createCard"><span>+</span>${T('newAUCard')}</button>`;
  $('#createCard').onclick = createAU;
}
/* janela "Capa e cor" do card */
async function openCoverEditor(id) {
  const el = $('#modal');
  const draw = async () => {
    const a = await DB.get('aus', id);
    const imgs = (await DB.imgsOf(id)).sort((x, y) => x.n - y.n);
    openSheet(el, `<div class="sheet-head"><b>${T('coverColor')} — ${esc(a.title)}</b><button class="x" data-close>×</button></div>
      <div class="f"><span>${T('color')}</span></div>
      <div class="swatches">${CARD_COLORS.map(c => `<button class="swatch ${c === auColor(a) ? 'on' : ''}" style="--c:${c}" data-c="${c}" aria-label="${c}"></button>`).join('')}</div>
      <div class="f"><span>${T('cover')}</span></div>
      <div class="pick-grid" style="margin:6px 0 12px"><button class="gimg cover-none" data-n="">${T('noCover')}</button>${imgs.map(im => `<button class="gimg" data-n="${im.n}" style="${a.cover === im.n ? 'outline:3px solid var(--accent)' : ''}"><img src="${im.src}" alt=""><span>${im.n}</span></button>`).join('')}</div>
      <label class="add btn">${T('uploadPhotos')}<input type="file" accept="image/*" multiple hidden></label>
      <div class="sheet-actions"><button class="primary" data-close>${T('done')}</button></div>`);
    const save = async patch => { const cur = await DB.get('aus', id); await DB.put('aus', { ...cur, ...patch }); await draw(); showHome(); };
    el.querySelectorAll('.swatch').forEach(b => b.onclick = () => save({ color: b.dataset.c }));
    el.querySelectorAll('.pick-grid .gimg').forEach(b => b.onclick = () => save({ cover: b.dataset.n ? +b.dataset.n : null }));
    el.querySelector('input[type=file]').onchange = async e => {
      const cur = await DB.get('aus', id); let last = null;
      for (const f of [...e.target.files].filter(f => f.type.startsWith('image/'))) {
        const { src, w, h } = await readImage(f); const n = cur.nextImg++;
        await DB.put('imgs', { id: `${id}:${n}`, au: id, n, src, w, h }); last = n;
      }
      await DB.put('aus', cur);
      if (last) save({ cover: last });
    };
  };
  await draw();
}
function showTutorial() {
  applyI18n();
  showView('tutorial');
  const li = LI();
  $('#tutSteps').innerHTML = TUT.map(s => `<li><div><h3>${s[li][0]}</h3><p>${s[li][1]}</p></div></li>`).join('');
}
async function createAU() {
  const au = newAUObject();
  await DB.put('aus', au);
  openAU(au.id);
}
async function openAU(id) {
  const au = await DB.get('aus', id);
  if (!au) return showHome();
  AU = au; IMGS = {};
  (await DB.imgsOf(id)).forEach(im => IMGS[im.n] = im);
  speaker = null;
  if (location.hash !== '#' + id) history.pushState(null, '', '#' + id);
  showView('studio');
  setTab('write');
  $('#saveNote').textContent = '';
  renderStudio();
}
function setTab(t) {
  document.body.dataset.tab = t;
  document.querySelectorAll('.mtabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
  if (t === 'view') renderPreview();
}
function setLang(l) {
  LANG = l; localStorage.setItem('austudio-lang', l);
  if (!$('#tutorial').hidden) showTutorial();
  else if (AU) renderStudio(); else showHome();
}
/* rotas: #tutorial, #<id da AU> ou nada (início) */
async function route() {
  const h = location.hash.slice(1);
  if (h === 'tutorial') { if (AU) { clearTimeout(saveT); await DB.put('aus', { ...AU, updated: Date.now() }); AU = null; } return showTutorial(); }
  if (h && (!AU || AU.id !== h) && await DB.get('aus', h)) return openAU(h);
  if (!h) return showHome();
}

/* ---------------- Eventos ---------------- */
function bind() {
  document.querySelectorAll('.langSel').forEach(s => s.onchange = () => setLang(s.value));
  $('#newAU').onclick = createAU;
  document.querySelectorAll('.importAU').forEach(inp => inp.onchange = e => { if (e.target.files[0]) importBackup(e.target.files[0]); e.target.value = ''; });
  $('#auList').onclick = async e => {
    const card = e.target.closest('.au-card'); if (!card) return;
    const id = card.dataset.id, act = e.target.closest('[data-act]')?.dataset.act;
    if (!act) return;
    if (act === 'style') { openCoverEditor(id); return; }
    if (act === 'backup') { exportBackup(await DB.get('aus', id)); return; }
    if (act === 'del') {
      const au = await DB.get('aus', id);
      if (!confirm(T('confirmDelAU', { t: au.title }))) return;
      for (const im of await DB.imgsOf(id)) await DB.del('imgs', im.id);
      await DB.del('aus', id); showHome(); return;
    }
    openAU(id);
  };
  $('#goHome').onclick = () => { clearTimeout(saveT); if (AU) DB.put('aus', { ...AU, updated: Date.now() }); showHome(); };
  $('#auTitle').oninput = e => { AU.title = e.target.value || T('untitled'); scheduleSave(); };
  $('#btnBackup').onclick = () => exportBackup(AU);
  $('#btnPng').onclick = e => exportPrints([AU.cur], e.currentTarget);
  $('#btnAll').onclick = () => openDownloadPicker();
  document.querySelectorAll('.mtabs button').forEach(b => b.onclick = () => setTab(b.dataset.tab));

  // prints
  $('#prints').onclick = e => {
    const tab = e.target.closest('.tab');
    if (tab) { AU.cur = +tab.dataset.i; renderStudio(); scheduleSave(); return; }
    const act = e.target.closest('[data-act]')?.dataset.act; if (!act) return;
    const p = curPrint(), i = AU.cur;
    if (act === 'add') return AU.next ? addPrintOfKind(AU.next) : openNewPrint('add');
    if (act === 'next') return openNewPrint('next');
    if (act === 'unpin') { AU.next = null; renderPrints(); scheduleSave(); return; }
    if (act === 'dup') { AU.prints.splice(i + 1, 0, { ...structuredClone(p), id: uid() }); AU.cur = i + 1; }
    if (act === 'left' && i > 0) { [AU.prints[i - 1], AU.prints[i]] = [AU.prints[i], AU.prints[i - 1]]; AU.cur = i - 1; }
    if (act === 'right' && i < AU.prints.length - 1) { [AU.prints[i + 1], AU.prints[i]] = [AU.prints[i], AU.prints[i + 1]]; AU.cur = i + 1; }
    if (act === 'del') {
      if (AU.prints.length === 1) { toast(T('needOnePrint')); return; }
      if (!confirm(T('confirmDelPrint', { n: i + 1 }))) return;
      AU.prints.splice(i, 1); AU.cur = Math.max(0, i - 1);
    }
    renderStudio(); scheduleSave();
  };

  // personagens
  $('#chars').onclick = e => {
    const b = e.target.closest('.cast-item'); if (!b) return;
    if (b.dataset.act === 'lib') return openLibrary();
    if (b.dataset.act === 'new') {
      const c = { id: uid(), name: T('charN', { n: AU.chars.length + 1 }), handle: '' };
      AU.chars.push(c);
      renderChars(); renderSpeakers(); renderFields(); touch();
      openCharEditor(c.id);
      const n = $('#ce-name'); n.focus(); n.select();
      return;
    }
    openCharEditor(b.dataset.id);
  };

  // escrever
  $('#speakers').onclick = e => {
    const b = e.target.closest('.spk'); if (!b) return;
    speaker = b.dataset.id; renderSpeakers();
    // se a pessoa estava escrevendo no roteiro, já começa a linha com o nome escolhido
    if (lastField === 'script') scriptPrefix(); else $('#msgInput').focus();
  };
  $('#composer').onsubmit = e => {
    e.preventDefault();
    const v = $('#msgInput').value.trim(); if (!v) return;
    sendAs(v); $('#msgInput').value = '';
  };
  $('#inserts').onclick = e => {
    const t = e.target.closest('[data-ins]')?.dataset.ins; if (!t) return;
    const other = () => AU.chars.find(c => c.id !== speaker) || speakerChar();
    switch (t) {
      case 'photo': openPicker(n => sendAs(`{${tok('photo')} ${n}} ${takeInput('')}`)); break;
      case 'sticker': openPicker(n => sendAs(`{${tok('sticker')} ${n}}`), T('pickSticker')); break;
      case 'audio': sendAs('{audio 0:15}'); break;
      case 'deleted': case 'call': case 'vcall': case 'nfollow': sendAs(`{${tok(t)}}`); break;
      case 'nlike': case 'nrt': case 'nreply': case 'nmention': sendAs(`{${tok(t)}} ${takeInput(T('tweetTemplate'))}`); break;
      case 'quote': sendAs(`{${tok('quote')} ${keyOf(other())}: ${T('quoteTemplate')}} ${takeInput('')}`); break;
      case 'pinned': sendAs(`{${tok('pinned')}} ${takeInput(T('tweetTemplate'))}`); break;
      case 'storyre': openPicker(n => sendAs(`{${tok('storyre')} ${n}} ${takeInput(T('storyReplyTpl'))}`), T('pickStory')); break;
      case 'nums': {
        // abre o editor do tweet principal (tela do tweet) ou do último tweet escrito
        const its = buildCtx(curPrint()).items, idx = its.map((x, k) => x.type === 'msg' ? k : -1).filter(k => k >= 0);
        if (!idx.length) { toast(T('numsNeedTweet')); break; }
        openMsgEditor(getter(curPrint())('screen') === 'tweet' ? idx[0] : idx[idx.length - 1]);
        break;
      }
      case 'iliked': sendAs(`{${tok('iliked')}} ${takeInput(T('commentTpl'))}`); break;
      case 'react': {
        // põe a reação na última mensagem do roteiro
        const ta = $('#script'), lines = ta.value.split('\n');
        let j = lines.length - 1;
        while (j >= 0 && (!lines[j].trim() || /^(@|-{2,}|={3,})/.test(lines[j].trim()))) j--;
        if (j < 0) { toast(T('reactNeedsMsg')); break; }
        const mm = lines[j].match(/^(\s*[^:{}]{1,40}:\s*)(.*)$/);
        // se tiver só um emoji digitado na caixinha, usa ele; senão, coração
        const inp = $('#msgInput'), typed = inp.value.trim();
        const emo = typed && [...typed].length <= 3 ? typed : '❤️';
        if (emo === typed) inp.value = '';
        const mod = `{${tok('react')} ${emo}} `;
        lines[j] = mm ? mm[1] + mod + mm[2] : mod + lines[j];
        ta.value = lines.join('\n'); curPrint().script = ta.value; touch();
        break;
      }
      case 'day': appendLine(T('dayToday')); break;
      case 'cut': appendLine('==='); toast(T('newScreenToast')); break;
    }
  };
  const ta = $('#script');
  ta.oninput = () => { curPrint().script = ta.value; touch(); };
  ta.addEventListener('focus', () => { lastField = 'script'; if (!ta.value.trim()) scriptPrefix(); });
  $('#msgInput').addEventListener('focus', () => { lastField = 'msg'; });
  ta.addEventListener('paste', async e => {
    const files = [...(e.clipboardData?.files || [])].filter(f => f.type.startsWith('image/'));
    if (!files.length) return;
    e.preventDefault();
    const ns = await addImages(files);
    ns.forEach(n => sendAs(`{${tok('photo')} ${n}}`));
  });
  for (const zone of [ta, $('#galBlock')]) {
    zone.addEventListener('dragover', e => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); zone.classList.add('drag'); } });
    zone.addEventListener('dragleave', () => zone.classList.remove('drag'));
    zone.addEventListener('drop', async e => {
      if (!e.dataTransfer.files.length) return;
      e.preventDefault(); zone.classList.remove('drag');
      const ns = await addImages(e.dataTransfer.files);
      if (zone === ta) ns.forEach(n => sendAs(`{${tok('photo')} ${n}}`));
    });
  }

  // galeria
  $('#imgUp').onchange = async e => { await addImages(e.target.files); e.target.value = ''; };
  $('#gallery').onclick = async e => {
    const card = e.target.closest('.gimg'); if (!card) return;
    const n = +card.dataset.n;
    if (e.target.closest('.g-del')) {
      if (!confirm(T('confirmDelPhoto', { n }))) return;
      await DB.del('imgs', IMGS[n].id); delete IMGS[n];
      renderGallery(); renderChars(); renderSpeakers(); touch(); return;
    }
    const p = curPrint(), gs = getter(p);
    if (isIgSetup(p)) { // story: vira a foto do story · perfil: entra na grade
      if (gs('screen') === 'story') { p.s.storyImg = n; toast(T('storyPhotoSet', { n })); }
      else { p.s.grid = [...igImgs(gs('grid')), n]; toast(T('gridPhotoAdded', { n })); }
      renderFields(); touch(); return;
    }
    if (curPrint().fmt === 'narr') { toast(T('narrNoPhoto')); return; }
    sendAs(`{${tok('photo')} ${n}}`);
    toast(T('photoSent', { n, w: speakerChar()?.name || '?' }));
  };

  // formato e ajustes
  $('#formats').onclick = e => {
    const b = e.target.closest('[data-f]'); if (!b) return;
    curPrint().fmt = b.dataset.f; renderFormats(); renderFields(); renderPrints(); renderWriteTools(); touch();
  };
  const fieldChange = e => {
    const k = e.target.dataset.k; if (!k) return;
    curPrint().s[k] = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    if (e.type === 'change' && e.target.tagName === 'SELECT') { renderFields(); renderSpeakers(); renderWriteTools(); if (k === 'screen') renderPrints(); }
    touch();
  };
  $('#fields').addEventListener('input', fieldChange);
  $('#fields').addEventListener('change', e => { if (e.target.tagName === 'SELECT') fieldChange(e); });
  $('#fields').addEventListener('click', e => {
    const sw = e.target.closest('[data-ck]');
    if (sw) { curPrint().s[sw.dataset.ck] = sw.dataset.c; renderFields(); touch(); return; }
    const bs = e.target.closest('.imgspick');
    if (bs) return openMultiPicker(igImgs(getter(curPrint())(bs.dataset.k)), list => { curPrint().s[bs.dataset.k] = list; renderFields(); touch(); });
    const b = e.target.closest('.imgpick'); if (!b) return;
    openPicker(n => { curPrint().s[b.dataset.k] = n; renderFields(); touch(); });
  });
  // campos que aparecem/somem conforme o texto (ex: estilo do texto do story)
  $('#fields').addEventListener('change', e => { if (e.target.tagName === 'TEXTAREA') renderFields(); });

  // clicar no balão / tweet
  $('#emojiBtn').onclick = () => openEmoji();
  $('#preview').onclick = e => {
    const el = e.target.closest('[data-i]'); if (el) openMsgEditor(+el.dataset.i);
  };

  window.addEventListener('resize', () => { if (AU) renderPreview(); });
  window.addEventListener('hashchange', route);
  $('#tutBack').onclick = e => { e.preventDefault(); history.length > 1 ? history.back() : showHome(); };
  $('#tutStart').onclick = () => { location.hash = ''; showHome(); };
}
function renameInScripts(oldKey, newKey) {
  const q = oldKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const rx = new RegExp('^(\\s*)' + q + '(\\s*:)', 'i');
  const rxRe = new RegExp('\\{(re|cita|quote)\\s+' + q + '\\s*:', 'gi');
  for (const p of AU.prints) {
    p.script = p.script.split('\n').map(l => l.replace(rx, `$1${newKey}$2`).replace(rxRe, (_, w) => `{${w} ${newKey}:`)).join('\n');
  }
  $('#script').value = curPrint().script;
}

/* ---------------- Início ---------------- */
(async function start() {
  applyI18n();
  bind();
  try { await DB.open(); }
  catch (e) { document.body.innerHTML = `<p style="padding:40px">${T('noStorage')}</p>`; return; }
  const h = location.hash.slice(1);
  if (h === 'tutorial') showTutorial();
  else if (h && await DB.get('aus', h)) openAU(h); else showHome();
})();
