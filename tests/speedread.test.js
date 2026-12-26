import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { decode, parseFb2 } from '../docs/speedread/js/fb2.js';
import { unzip, isZip } from '../docs/speedread/js/zip.js';
import { splitWord, endsSentence, buildBook, sentenceStart, sentenceStep } from '../docs/speedread/js/text.js';
import { Speed } from '../docs/speedread/js/speed.js';
import { Shake } from '../docs/speedread/js/shake.js';

const FB2 = `<?xml version="1.0" encoding="windows-1251"?>
<FictionBook xmlns:l="http://www.w3.org/1999/xlink"><description><title-info>
<author><first-name>Иван</first-name><last-name>Петров</last-name></author><book-title>Книга &amp; тест</book-title>
<coverpage><image l:href="#c.jpg"/></coverpage><sequence name="Цикл" number="2"/></title-info>
<document-info><author><nickname>scanner</nickname></author></document-info></description>
<body><title><p>Петров</p><p>Книга</p></title>
<section><title><p>Глава 1</p><p>Начало</p></title><p>Пер<emphasis>вый</emphasis> абзац<a l:href="#n1" type="note">[1]</a>. Второе &#8212; тут.</p><empty-line/>
<poem><stanza><v>Строка стиха</v></stanza></poem>
<section><title><p>Вложенная</p></title><p>Незакрытый <strong>тег</p><p>Дальше 2 < 3 всё цело.</p></section></section></body>
<body name="notes"><section id="n1"><p>СНОСКА</p></section></body>
<binary id="c.jpg" content-type="image/png">QUJD
REVG</binary></FictionBook>`;
const to1251 = (s) => Uint8Array.from([...s].map((c) => {
  const n = c.charCodeAt(0);
  return n < 128 ? n : c === 'ё' ? 0xb8 : n - 0x410 + 0xc0;
}));

test('fb2: windows-1251, заголовки, сноски, обложка, ошибки разметки', () => {
  const b = parseFb2(decode(to1251(FB2)));
  assert.equal(b.title, 'Книга & тест');
  assert.equal(b.author, 'Иван Петров');
  assert.equal(b.series, 'Цикл — 2');
  assert.deepEqual(b.cover, { type: 'image/png', b64: 'QUJDREVG' });
  assert.deepEqual(b.paras, [['h', 'Петров. Книга'], ['h', 'Глава 1. Начало'], ['p', 'Первый абзац. Второе — тут.'],
    ['v', 'Строка стиха'], ['h', 'Вложенная'], ['p', 'Незакрытый тег'], ['p', 'Дальше 2 < 3 всё цело.']]);
  assert.deepEqual(b.chapters.map((c) => [c.para, c.depth]), [[0, 0], [1, 0], [4, 1]]);
});
test('fb2: неверно объявленная кодировка и не-fb2', () => {
  assert.match(decode(to1251(FB2.replace('windows-1251', 'utf-8'))), /Иван/);
  assert.match(decode(new TextEncoder().encode(FB2.replace('windows-1251', 'utf-8'))), /Иван/);
  assert.throws(() => parseFb2('<html></html>'), /не FB2/);
});

function zip(files) {
  const parts = [], central = [];
  let off = 0;
  for (const [name, data, method] of files) {
    const n = Buffer.from(name), d = method ? deflateRawSync(data) : Buffer.from(data);
    const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50); l.writeUInt16LE(method, 8); l.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50); c.writeUInt16LE(method, 10); c.writeUInt32LE(d.length, 20);
    c.writeUInt32LE(data.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(off, 42);
    parts.push(l, n, d); central.push(c, n); off += 30 + n.length + d.length;
  }
  const cd = Buffer.concat(central), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return new Uint8Array(Buffer.concat([...parts, cd, e]));
}
test('zip: сжатые и несжатые, фильтр, повреждённый', async () => {
  const body = Buffer.from(to1251(FB2));
  const z = zip([['x.txt', Buffer.from('нет'), 0], ['a.fb2', body, 8], ['b.FB2', body, 0]]);
  assert.ok(isZip(z));
  const r = await unzip(z, (n) => /\.fb2$/i.test(n));
  assert.deepEqual(r.map((f) => f.name), ['a.fb2', 'b.FB2']);
  for (const f of r) assert.deepEqual(Buffer.from(f.data), body);
  await assert.rejects(unzip(z.subarray(0, 60)), /повреждён/);
});

test('якорь: как на образце, знаки не в счёт', () => {
  assert.deepEqual(splitWord('Держи'), ['Д', 'е', 'ржи']);
  assert.deepEqual(splitWord('«Держи»,'), ['«Д', 'е', 'ржи»,']);
  assert.deepEqual(splitWord('—\u00a0Я'), ['—\u00a0', 'Я', '']);
  assert.deepEqual(splitWord('за\u0301мок'), ['з', 'а\u0301', 'мок']);
  assert.equal(splitWord('непосредственно')[0].length, 4);
});
test('предложения', () => {
  for (const [a, b, r] of [['пришёл.', 'Он', true], ['Стой!\u00a0—', 'сказал', false], ['А.', 'Пушкин', false], ['А.С.', 'Пушкин', false],
    ['1990', 'Он', false], ['г.', 'Москва', false], ['«Да».', 'Нет', true], ['ушёл...', 'Потом', true], ['ушёл.\u00a0—', 'Куда', true]]) {
    assert.equal(endsSentence(a, b), r, a + ' ' + b);
  }
  const b = buildBook([['h', 'Глава'], ['p', '— Стой! — сказал он. Она стоит'], ['p', '* * *'], ['p', 'Конец.']]);
  assert.deepEqual(b.words, ['Глава', '—\u00a0Стой!\u00a0—', 'сказал', 'он.', 'Она', 'стоит', 'Конец.']);
  assert.deepEqual(b.sentences, [0, 1, 4, 6]);
  assert.equal(sentenceStart(b, 3), 1);
  assert.equal(sentenceStep(b, 3, 1), 4);
  assert.equal(sentenceStep(b, 0, -1), 0);
  assert.equal(sentenceStep(b, 6, 1), 6);
  assert.ok(Math.abs(b.factors.reduce((x, y) => x + y) / 7 - 1) < 1e-9);
});

test('скорость: разгон, повторный пуск, ручная правка', () => {
  const s = new Speed({ start: 200, max: 500, ramp: 30 });
  assert.equal(s.now, 200);
  for (let i = 0; i < 150; i++) s.tick(100);
  assert.ok(Math.abs(s.now - 350) < 1);
  for (let i = 0; i < 200; i++) s.tick(100);
  assert.equal(s.now, 500);
  s.restart(); assert.equal(s.now, 200);
  s.nudge(25); assert.deepEqual([s.now, s.max], [225, 500]);
  s.nudge(-25); s.tick(9e5); assert.equal(s.now, 200);
  s.nudge(25); assert.equal(s.max, 225);
  const f = new Speed({ start: 200, max: 500, ramp: 0 });
  assert.equal(f.now, 500);
});

test('тряска: три рывка туда-сюда — да; ходьба, один толчок, наклон — нет', () => {
  const run = (f, n = 100, grav = false) => {
    const s = new Shake(2); let c = 0;
    for (let i = 0; i < n; i++) { const x = f(i * 16); if (grav ? s.feed(null, { x, y: 0, z: 9.8 }, i * 16) : s.feed({ x, y: 0, z: 0 }, null, i * 16)) c++; }
    return c;
  };
  assert.equal(run((t) => 22 * Math.sin(t / 40), 60), 1);
  assert.equal(run((t) => 22 * Math.sin(t / 40), 60, true), 1);
  assert.equal(run((t) => 4 * Math.sin(t / 80), 600), 0);
  assert.equal(run((t) => (t > 300 && t < 360 ? 30 : 0)), 0);
  assert.equal(run((t) => Math.min(9.8, t / 100), 200, true), 0);
});
