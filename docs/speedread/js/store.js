// Хранение в браузере: книги — в IndexedDB (в localStorage помещается всего ~5 МБ),
// место чтения и настройки — в localStorage (пишется мгновенно, даже при закрытии).
const P = 'speedread.';
let dbp = null;
const db = () => (dbp ||= new Promise((ok, no) => {
  const r = indexedDB.open('speedread', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('books', { keyPath: 'id' }); r.result.createObjectStore('texts', { keyPath: 'id' }); };
  r.onsuccess = () => ok(r.result);
  r.onerror = () => { dbp = null; no(r.error); };
}));
async function tx(mode, fn) {
  const t = (await db()).transaction(['books', 'texts'], mode);
  return new Promise((ok, no) => {
    const r = fn(t.objectStore('books'), t.objectStore('texts'));
    t.oncomplete = () => ok(r && r.result);
    t.onabort = t.onerror = () => no(t.error);
  });
}
export const listBooks = () => tx('readonly', (b) => b.getAll());
export const getText = (id) => tx('readonly', (_, t) => t.get(id));
export const putBook = (meta, text) => tx('readwrite', (b, t) => { b.put(meta); t.put({ id: meta.id, ...text }); });
export const removeBook = async (id) => {
  await tx('readwrite', (b, t) => { b.delete(id); t.delete(id); });
  try { localStorage.removeItem(P + 'pos.' + id); } catch { /* нет доступа */ }
};

const read = (k, d) => { try { return JSON.parse(localStorage.getItem(P + k)) ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(P + k, JSON.stringify(v)); } catch { /* нет места или доступа */ } };
export const getPos = (id) => read('pos.' + id, { i: 0, at: 0 });
export const setPos = (id, i) => write('pos.' + id, { i, at: Date.now() });

export const DEFAULTS = {
  theme: 'auto', start: 200, max: 500, ramp: 30, size: 100, textSize: 100, line: true,
  shake: true, shakeLevel: 2, shakeResume: false, orient: 'auto',
};
export const loadSettings = () => ({ ...DEFAULTS, ...read('settings', {}) });
export const saveSettings = (s) => write('settings', s);
