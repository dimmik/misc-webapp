// Список книг, загрузка, настройки, управление (касания, клавиши, встряхивание), полный экран.
import { VERSION } from './version.js';
import { isZip, unzip } from './zip.js';
import { decode, parseFb2 } from './fb2.js';
import { buildBook } from './text.js';
import { Shake } from './shake.js';
import { DEMO } from './demo.js';
import * as store from './store.js';
import { Reader, duration } from './reader.js';

const $ = (id) => document.getElementById(id);
const settings = store.loadSettings();
const save = () => store.saveSettings(settings);

const I = {
  back: '<path d="M15 5l-7 7 7 7"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>', toc: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  day: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4"/>',
  night: '<path d="M20 14A8.5 8.5 0 0 1 10 4a8.5 8.5 0 1 0 10 10z"/>',
  full: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>', unfull: '<path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5"/>',
  prev: '<path d="M18 6l-8 6 8 6zM6 6v12"/>', next: '<path d="M6 6l8 6-8 6zM18 6v12"/>',
  play: '<path d="M8 5l11 7-11 7z" fill="currentColor"/>', pause: '<path d="M8 5v14M16 5v14" stroke-width="4"/>', del: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>',
};
const svg = (n) => `<svg viewBox="0 0 24 24" aria-hidden="true">${I[n]}</svg>`;
const setIcon = (act, n) => document.querySelectorAll(`[data-act=${act}]`).forEach((b) => { b.innerHTML = svg(n); });
for (const a of ['back', 'close', 'toc', 'settings', 'prev', 'next', 'play', 'full']) setIcon(a, a);

let toastTimer;
function toast(msg, ms = 3000) {
  const t = $('toast'), host = document.querySelector('dialog[open]') || document.body;
  host.append(t); t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, ms);
}

// ——— Тема ———
const dark = matchMedia('(prefers-color-scheme: dark)');
const isNight = () => settings.theme === 'night' || (settings.theme === 'auto' && dark.matches);
function applyTheme() {
  document.documentElement.dataset.theme = isNight() ? 'night' : 'day';
  document.querySelector('meta[name=theme-color]').content = isNight() ? '#15130f' : '#f3f0e5';
  setIcon('theme', isNight() ? 'day' : 'night');
}
dark.addEventListener('change', applyTheme);
applyTheme();

// ——— Чтение ———
let wake = null;
async function keepAwake(on) {
  try {
    if (!on) { const w = wake; wake = null; await w?.release(); return; }
    const w = await navigator.wakeLock?.request('screen');
    if (reader.playing) wake = w; else w?.release();
  } catch { /* не поддерживается */ }
}
const reader = new Reader(settings, {
  state(on) {
    $('play').innerHTML = svg(on ? 'pause' : 'play');
    $('play').setAttribute('aria-label', on ? 'Пауза' : 'Читать');
    keepAwake(on);
  },
  finished: () => toast('Книга прочитана', 5000),
});
function toggle() {
  if (!reader.playing) { askMotion(); if (settings.orient !== 'auto') applyOrientation(); }
  reader.toggle();
}

// ——— Встряхивание ———
const shake = new Shake(settings.shakeLevel);
let motionAsked = false;
function askMotion() { // iPhone отдаёт датчик только после разрешения по касанию
  if (motionAsked || !settings.shake) return;
  motionAsked = true;
  if (typeof DeviceMotionEvent !== 'undefined' && DeviceMotionEvent.requestPermission) DeviceMotionEvent.requestPermission().catch(() => {});
}
addEventListener('devicemotion', (e) => {
  if (!settings.shake || !reader.book || document.querySelector('dialog[open]')) return;
  if (!shake.feed(e.acceleration, e.accelerationIncludingGravity, performance.now())) return;
  if (reader.playing) reader.pause(); else if (settings.shakeResume) reader.play(); else return;
  navigator.vibrate?.(40);
});

// ——— Полный экран и поворот ———
const doc = document, el = doc.documentElement;
const fullEl = () => doc.fullscreenElement || doc.webkitFullscreenElement;
const canFull = !!(doc.fullscreenEnabled || doc.webkitFullscreenEnabled);
const enterFull = () => (el.requestFullscreen ? el.requestFullscreen({ navigationUI: 'hide' }) : Promise.resolve(el.webkitRequestFullscreen?.()));
async function toggleFull() {
  try {
    if (fullEl()) await (doc.exitFullscreen ? doc.exitFullscreen() : doc.webkitExitFullscreen());
    else { await enterFull(); if (settings.orient !== 'auto') await applyOrientation(); }
  } catch { toast('Браузер не разрешил полный экран'); }
}
async function applyOrientation(tell = false) {
  const o = screen.orientation;
  if (settings.orient === 'auto') { try { o?.unlock?.(); } catch { /* не закреплён */ } return; }
  try { await o.lock(settings.orient); return; } catch { /* нужен полный экран */ }
  try {
    if (!fullEl()) await enterFull();
    await o.lock(settings.orient);
  } catch { if (tell) toast('Здесь поворот закрепить нельзя: поверните само устройство'); }
}
document.querySelectorAll('[data-act=full]').forEach((b) => { b.hidden = !canFull; });
for (const n of ['fullscreenchange', 'webkitfullscreenchange']) doc.addEventListener(n, () => setIcon('full', fullEl() ? 'unfull' : 'full'));

// ——— Список книг ———
let covers = [];
async function renderLibrary() {
  let books = [];
  try { books = await store.listBooks(); } catch { toast('Браузер не даёт хранить книги (приватный режим?)', 6000); }
  for (const b of books) b.pos = store.getPos(b.id);
  books.sort((a, b) => Math.max(b.pos.at, b.added) - Math.max(a.pos.at, a.added));
  covers.forEach((u) => URL.revokeObjectURL(u)); covers = [];
  $('empty').hidden = books.length > 0;
  $('books').replaceChildren(...books.map((b) => {
    const li = doc.createElement('li'), a = doc.createElement('a');
    a.href = '#' + b.id;
    let cover;
    if (b.cover) {
      cover = doc.createElement('img'); cover.alt = '';
      const u = URL.createObjectURL(b.cover); covers.push(u); cover.src = u;
    } else { cover = doc.createElement('div'); cover.textContent = [...b.title][0]; }
    cover.className = 'cover';
    const meta = doc.createElement('div'); meta.className = 'meta';
    const add = (tag, t) => { if (t) { const x = doc.createElement(tag); x.textContent = t; meta.append(x); } };
    add('b', b.title); add('span', b.author); add('span', b.series);
    const done = Math.min(1, b.pos.i / b.words), left = duration((b.words - b.pos.i) / settings.max);
    add('span', done >= 1 ? 'Прочитана' : b.pos.i ? `${Math.floor(done * 100)} % · ещё ${left}` : `Не начата · ${left}`);
    const pr = doc.createElement('progress'); pr.value = done; meta.append(pr);
    a.append(cover, meta);
    const del = doc.createElement('button');
    del.className = 'ic'; del.innerHTML = svg('del'); del.title = 'Удалить'; del.setAttribute('aria-label', `Удалить «${b.title}»`);
    del.onclick = async () => {
      if (!confirm(`Удалить «${b.title}» с этого устройства?`)) return;
      await store.removeBook(b.id); renderLibrary();
    };
    li.append(a, del);
    return li;
  }));
}

async function importBook(u8) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', u8));
  const id = [...hash.slice(0, 10)].map((x) => x.toString(16).padStart(2, '0')).join('');
  const b = parseFb2(decode(u8));
  let cover = null;
  if (b.cover) {
    try { cover = new Blob([Uint8Array.from(atob(b.cover.b64), (c) => c.charCodeAt(0))], { type: b.cover.type }); } catch { /* битая картинка */ }
  }
  await store.putBook(
    { id, title: b.title, author: b.author, series: b.series, cover, words: buildBook(b.paras).words.length, added: Date.now() },
    { title: b.title, author: b.author, paras: b.paras, chapters: b.chapters },
  );
  return id;
}
async function addFiles(files) {
  const ids = [], errors = [];
  toast('Загружаю…', 60000);
  for (const f of files) {
    try {
      const u8 = new Uint8Array(await f.arrayBuffer());
      let list = [{ name: f.name, data: u8 }];
      if (isZip(u8)) {
        list = await unzip(u8, (n) => /\.fb2$/i.test(n));
        if (!list.length) throw new Error('в архиве нет FB2');
      }
      for (const x of list) ids.push(await importBook(x.data));
    } catch (e) {
      errors.push(`${f.name}: ${e.name === 'QuotaExceededError' ? 'не хватает места' : e.message}`);
    }
  }
  if (ids.length) navigator.storage?.persist?.().catch(() => {});
  if (errors.length) toast(errors.join('\n'), 7000); else $('toast').hidden = true;
  if (ids.length === 1 && !errors.length) location.hash = ids[0]; else renderLibrary();
}
$('add').onclick = () => $('file').click();
$('file').onchange = (e) => { const f = [...e.target.files]; e.target.value = ''; if (f.length) addFiles(f); };
$('demo').onclick = () => { location.hash = 'demo'; };
addEventListener('dragover', (e) => { e.preventDefault(); doc.body.classList.add('drop'); });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) doc.body.classList.remove('drop'); });
addEventListener('drop', (e) => { e.preventDefault(); doc.body.classList.remove('drop'); const f = [...e.dataTransfer.files]; if (f.length) addFiles(f); });
window.launchQueue?.setConsumer(async (p) => { if (p.files?.length) addFiles(await Promise.all(p.files.map((h) => h.getFile()))); });

// ——— Переходы: адрес #<книга>, «назад» возвращает к списку ———
async function route() {
  const id = location.hash.slice(1);
  document.querySelectorAll('dialog[open]').forEach((d) => d.close());
  if (reader.book) reader.close();
  let data = null;
  if (id === 'demo') data = DEMO;
  else if (id) { try { data = await store.getText(id); } catch { /* ниже */ } }
  if (id !== location.hash.slice(1)) return;
  if (id && !data) { toast('Этой книги на устройстве нет'); history.replaceState(null, '', './'); }
  $('library').hidden = !!data; $('reader').hidden = !data;
  if (!data) { doc.title = 'Скорочтение'; renderLibrary(); return; }
  doc.title = data.title;
  $('title').textContent = data.title; $('author').textContent = data.author;
  reader.open(id, data);
}
addEventListener('hashchange', route);

// ——— Настройки и оглавление ———
const form = $('settings').querySelector('form');
const FMT = {
  start: (v) => `${v} слов/мин`, max: (v) => `${v} слов/мин`, ramp: (v) => (v ? (v < 60 ? `${v} с` : `${Math.floor(v / 60)} мин${v % 60 ? ` ${v % 60} с` : ''}`) : 'сразу максимальная'),
  size: (v) => `${v} %`, textSize: (v) => `${v} %`, shakeLevel: (v) => ['', 'низкая', 'средняя', 'высокая'][v],
};
function fillSettings() {
  for (const f of form.elements) {
    if (!f.name) continue;
    if (f.type === 'checkbox') f.checked = settings[f.name]; else f.value = settings[f.name];
    if (FMT[f.name]) f.closest('label').querySelector('output').textContent = FMT[f.name](settings[f.name]);
  }
}
form.oninput = (e) => {
  const f = e.target;
  settings[f.name] = f.type === 'checkbox' ? f.checked : f.type === 'range' ? +f.value : f.value;
  if (f.name === 'start' && settings.start > settings.max) settings.max = settings.start;
  if (f.name === 'max' && settings.max < settings.start) settings.start = settings.max;
  if (f.name === 'theme') applyTheme();
  if (f.name === 'orient') applyOrientation(true);
  if (f.name === 'shake') askMotion();
  shake.level = settings.shakeLevel;
  save(); fillSettings(); reader.changed();
};
$('version').textContent = VERSION;
document.querySelectorAll('dialog').forEach((d) => {
  d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
  d.addEventListener('close', () => { if (d.id === 'settings' && !reader.book) renderLibrary(); });
});
function openToc() {
  reader.pause();
  const cur = reader.chapter(), ch = reader.data.chapters;
  if (!ch.length) { toast('В этой книге нет оглавления'); return; }
  $('toc').querySelector('ol').replaceChildren(...ch.map((c, i) => {
    const li = doc.createElement('li'), b = doc.createElement('button');
    b.textContent = c.title; b.style.paddingLeft = 8 + c.depth * 18 + 'px';
    b.classList.toggle('cur', i === cur);
    b.onclick = () => { $('toc').close(); reader.go(reader.book.paraStart[c.para]); };
    li.append(b); return li;
  }));
  $('toc').showModal();
  $('toc').querySelector('.cur')?.scrollIntoView({ block: 'center' });
}

const resize = (d) => { settings.size = Math.max(50, Math.min(220, settings.size + d)); save(); reader.changed(); };
const nudge = (d) => { reader.nudge(d); save(); };
const goBack = () => { location.hash = ''; };
const ACTS = {
  back: goBack, play: toggle, full: toggleFull, toc: openToc,
  prev: () => reader.step(-1), next: () => reader.step(1), slower: () => nudge(-25), faster: () => nudge(25),
  smaller: () => resize(-10), bigger: () => resize(10),
  theme: () => { settings.theme = isNight() ? 'day' : 'night'; save(); applyTheme(); },
  settings: () => { reader.pause(); fillSettings(); $('settings').showModal(); },
  close: (b) => b.closest('dialog').close(),
};
doc.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (b) { e.preventDefault(); ACTS[b.dataset.act](b); }
});
$('stage').onclick = toggle;

addEventListener('keydown', (e) => {
  if (!reader.book || e.ctrlKey || e.metaKey || e.altKey || doc.querySelector('dialog[open]')) return;
  const act = { Space: 'play', ArrowLeft: 'prev', ArrowRight: 'next', ArrowUp: 'faster', ArrowDown: 'slower', KeyF: 'full', KeyT: 'theme', Escape: 'back', Equal: 'bigger', Minus: 'smaller' }[e.code];
  if (!act || (e.repeat && ['play', 'full', 'theme'].includes(act))) return;
  e.preventDefault();
  if (act === 'back' && reader.playing) reader.pause(); else ACTS[act]();
});
doc.addEventListener('visibilitychange', () => { if (doc.hidden) reader.pause(); });
addEventListener('pagehide', () => { if (reader.playing) reader.pause(); });

let deferred = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; $('install').hidden = false; });
$('install').onclick = () => { deferred?.prompt(); deferred = null; $('install').hidden = true; };

route();
doc.fonts?.ready.then(() => reader.book && reader.changed());
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
