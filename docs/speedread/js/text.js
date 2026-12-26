// Текст → слова: точка фиксации, начала предложений, относительная длительность показа.

const LETTER = /[\p{L}\p{N}]/u;
const MARK = /\p{M}/u;

// Номер буквы-якоря по числу букв в слове.
export const pivotOf = (len) => (len <= 1 ? 0 : len <= 5 ? 1 : len <= 9 ? 2 : len <= 13 ? 3 : 4);

// Делит слово на [до якоря, якорь, после]. Знаки препинания и тире в счёт не идут.
export function splitWord(word) {
  const ch = [];
  for (const c of word) { if (ch.length && MARK.test(c)) ch[ch.length - 1] += c; else ch.push(c); }
  const letters = [];
  ch.forEach((c, i) => { if (LETTER.test(c)) letters.push(i); });
  const at = letters.length ? letters[pivotOf(letters.length)] : ch.length >> 1;
  return [ch.slice(0, at).join(''), ch[at] || '', ch.slice(at + 1).join('')];
}

const ABBR = new Set(('г гг в вв т д п пп с стр гл рис табл им ул пр просп наб пл обл р руб коп тыс млн млрд др проч св см ср напр ' +
  'проф акад ген полк кап гр тов о оз н э е mr mrs ms dr st prof vs etc no').split(' '));
const ENDS = /[.!?…]["'»”“)\]]*(\s*[—–-]+)*$/;

// Кончается ли предложение на слове word, если дальше next?
export function endsSentence(word, next) {
  if (!ENDS.test(word)) return false;
  const first = [...next].find((c) => LETTER.test(c));
  if (first && first !== first.toUpperCase()) return false; // «— Стой! — сказал он»
  if (/[^.]\.(\s*[—–-]+)*$/.test(word)) {
    const bare = word.replace(/[^\p{L}\p{N}.]/gu, '').replace(/\.$/, '');
    if (/^\p{Lu}(\.\p{Lu})*$/u.test(bare)) return false; // инициалы
    if (ABBR.has(bare.split('.').pop().toLowerCase())) return false;
  }
  return true;
}

export const FACTOR = { long: 0.05, comma: 0.5, end: 1.2, para: 1.7, heading: 2.5 };

export function buildBook(paras) {
  const words = [], paraOf = [], paraStart = [], sentences = [];
  const factors = [];
  let sentenceNext = true;
  paras.forEach(([kind, text], p) => {
    paraStart.push(words.length);
    const list = [];
    let prefix = '';
    for (const t of text.split(/\s+/)) {
      if (!t) continue;
      if (LETTER.test(t)) { list.push(prefix + t); prefix = ''; }
      else if (list.length) list[list.length - 1] += '\u00a0' + t; // тире держится за предыдущее слово
      else prefix += t + '\u00a0'; // тире в начале реплики
    }
    sentenceNext = true;
    list.forEach((w, i) => {
      if (sentenceNext) sentences.push(words.length);
      const last = i === list.length - 1;
      sentenceNext = last || endsSentence(w, list[i + 1]);
      const n = [...w].filter((c) => LETTER.test(c)).length;
      let f = 1 + Math.max(0, n - 7) * FACTOR.long;
      if (last) f += kind === 'h' ? FACTOR.heading : FACTOR.para;
      else if (sentenceNext) f += FACTOR.end;
      else if (/[,;:)…—–]["»”]?$/.test(w)) f += FACTOR.comma;
      words.push(w); paraOf.push(p); factors.push(f);
    });
  });
  // Делим на среднее, чтобы «500 слов/мин» было настоящей средней скоростью вместе с паузами.
  const mean = factors.reduce((a, b) => a + b, 0) / (factors.length || 1);
  return { words, paraOf, paraStart, sentences, factors: factors.map((f) => f / mean) };
}

// Номер последнего элемента arr, не большего x (arr по возрастанию).
export function floorIndex(arr, x) {
  let lo = 0, hi = arr.length - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (arr[m] <= x) lo = m; else hi = m - 1; }
  return lo;
}
export const sentenceStart = (book, i) => book.sentences[floorIndex(book.sentences, i)] ?? 0;
export function sentenceStep(book, i, dir) {
  const s = floorIndex(book.sentences, i);
  return book.sentences[Math.max(0, Math.min(book.sentences.length - 1, s + dir))] ?? 0;
}
