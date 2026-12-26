// Разбор FB2. Свой терпимый разборщик вместо DOMParser: книги часто не совсем правильный XML.
// Результат: { title, author, series, cover: {type, b64} | null, paras: [[вид, текст]], chapters: [{title, para, depth}] }
// Виды абзацев: p — обычный, h — заголовок, v — строка стихов.

export function decode(u8) {
  if (u8[0] === 0xff && u8[1] === 0xfe) return new TextDecoder('utf-16le').decode(u8);
  if (u8[0] === 0xfe && u8[1] === 0xff) return new TextDecoder('utf-16be').decode(u8);
  const head = new TextDecoder('latin1').decode(u8.subarray(0, 300));
  const enc = (/<\?xml[^>]*encoding\s*=\s*["']([\w-]+)["']/i.exec(head) || [])[1] || 'utf-8';
  try {
    return new TextDecoder(enc, { fatal: true }).decode(u8);
  } catch {
    // Объявленная кодировка не подошла: пробуем UTF-8, затем windows-1251.
    try { return new TextDecoder('utf-8', { fatal: true }).decode(u8); } catch { return new TextDecoder('windows-1251').decode(u8); }
  }
}

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '—', ndash: '–', laquo: '«', raquo: '»', hellip: '…', shy: '' };
const unescape = (s) => s.includes('&')
  ? s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e) => {
    if (e[0] !== '#') return NAMED[e.toLowerCase()] ?? m;
    const c = /x/i.test(e[1]) ? parseInt(e.slice(2), 16) : +e.slice(1);
    return c > 0 && c <= 0x10ffff ? String.fromCodePoint(c) : '';
  })
  : s;
const clean = (s) => s.replace(/\u00ad/g, '').replace(/\s+/g, ' ').trim();

const PARA = new Set(['p', 'v', 'subtitle', 'text-author', 'td', 'th', 'date']);
const NOTE = /^(\[.{1,6}\]|\{.{1,6}\}|\d{1,4}|\*+)$/;

export function parseFb2(src) {
  if (!/<FictionBook/i.test(src.slice(0, 5000))) throw new Error('Это не FB2');
  const info = { title: '', series: '' };
  const authors = [];
  let author = null, coverId = '', cover = null;
  const paras = [], chapters = [];
  const stack = [];
  let buf = '', capture = false, link = null, heading = null, skipBody = false, bodies = 0;
  const inside = (n) => stack.includes(n);
  const depth = () => stack.filter((n) => n === 'section').length;

  function flush(kind) {
    const t = clean(buf);
    buf = '';
    if (!t) return;
    if (heading) heading.push(t); else paras.push([kind, t]);
  }
  function text(s) {
    s = unescape(s);
    if (link) link.text += s; else if (capture) buf += s;
  }
  function open(name, attrs, selfClosed) {
    if (name === 'body') {
      bodies++;
      skipBody = /name\s*=\s*["'](notes|comments|footnotes)["']/i.test(attrs);
    }
    if (inside('title-info')) {
      if (name === 'author') author = {};
      if (name === 'image' && inside('coverpage')) coverId ||= (/href\s*=\s*["']#?([^"']+)/i.exec(attrs) || [])[1] || '';
      if (name === 'sequence') {
        const a = (k) => unescape((new RegExp(k + '\\s*=\\s*["\']([^"\']*)', 'i').exec(attrs) || [])[1] || '');
        if (a('name')) info.series ||= a('name') + (a('number') ? ' — ' + a('number') : '');
      }
    }
    if (selfClosed) { if (name === 'empty-line' || name === 'br') buf += ' '; return; }
    stack.push(name);
    if (['book-title', 'first-name', 'middle-name', 'last-name', 'nickname'].includes(name)) { buf = ''; capture = true; }
    if (inside('body') && !skipBody) {
      if (name === 'title') heading = [];
      if (PARA.has(name)) { buf = ''; capture = true; }
      if (name === 'a' && capture) link = { note: /type\s*=\s*["']note["']/i.test(attrs), text: '' };
    }
  }
  function close(name) {
    const at = stack.lastIndexOf(name);
    if (at < 0) return;
    if (inside('title-info')) {
      const t = clean(buf);
      if (name === 'book-title') info.title ||= t;
      if (author && /-name$|nickname/.test(name)) author[name] = t;
      if (name === 'author' && author) {
        const a = [author['first-name'], author['middle-name'], author['last-name']].filter(Boolean).join(' ') || author.nickname;
        if (a) authors.push(a);
        author = null;
      }
      if (/title$|name$/.test(name)) { capture = false; buf = ''; }
    } else if (inside('body') && !skipBody) {
      if (name === 'a' && link) {
        const l = link; link = null;
        if (!l.note && !NOTE.test(l.text.trim())) text(l.text);
      }
      if (PARA.has(name)) { flush(name === 'v' ? 'v' : name === 'subtitle' ? 'h' : 'p'); capture = false; }
      if (name === 'title' && heading) {
        // «Глава 1» + «Название» → одна строка заголовка
        const t = heading.map((h, i) => (i < heading.length - 1 && !/[.!?…:,;]$/.test(h) ? h + '.' : h)).join(' ');
        heading = null;
        if (t) { chapters.push({ title: t, para: paras.length, depth: Math.max(0, depth() - 1) }); paras.push(['h', t]); }
      }
    }
    stack.length = at;
  }

  let i = 0;
  while (i < src.length) {
    const lt = src.indexOf('<', i);
    if (lt < 0) { text(src.slice(i)); break; }
    if (lt > i) text(src.slice(i, lt));
    if (src.startsWith('<!--', lt)) { const e = src.indexOf('-->', lt); i = e < 0 ? src.length : e + 3; continue; }
    if (src.startsWith('<![CDATA[', lt)) {
      const e = src.indexOf(']]>', lt), stop = e < 0 ? src.length : e;
      const raw = src.slice(lt + 9, stop);
      if (link) link.text += raw; else if (capture) buf += raw;
      i = stop + 3; continue;
    }
    if (!/[a-z/!?]/i.test(src[lt + 1] || '')) { text('<'); i = lt + 1; continue; }
    const gt = src.indexOf('>', lt);
    if (gt < 0) break;
    let tag = src.slice(lt + 1, gt);
    i = gt + 1;
    if (tag[0] === '?' || tag[0] === '!') continue;
    const closing = tag[0] === '/';
    if (closing) tag = tag.slice(1);
    const m = /^([\w.:-]+)([\s\S]*)$/.exec(tag);
    if (!m) continue;
    const name = m[1].replace(/^.*:/, '').toLowerCase(), attrs = m[2];
    if (closing) { close(name); continue; }
    if (name === 'binary') {
      const e = src.indexOf('</', i), stop = e < 0 ? src.length : e;
      const id = (/\bid\s*=\s*["']([^"']+)/i.exec(attrs) || [])[1];
      if (coverId && id === coverId && !/\/\s*$/.test(attrs)) {
        cover = { type: (/content-type\s*=\s*["']([^"']+)/i.exec(attrs) || [])[1] || 'image/jpeg', b64: src.slice(i, stop).replace(/\s+/g, '') };
      }
      if (!/\/\s*$/.test(attrs)) i = stop;
      continue;
    }
    open(name, attrs, /\/\s*$/.test(attrs));
  }
  if (!paras.length) throw new Error('В книге нет текста');
  return { title: info.title || 'Без названия', author: authors.join(', '), series: info.series, cover, paras, chapters };
}
