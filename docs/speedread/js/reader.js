// Экран чтения: показ слов по времени, пауза, перемотка, строка текста и место в книге.
import { buildBook, splitWord, sentenceStart, sentenceStep, floorIndex } from './text.js';
import { Speed, clampWpm } from './speed.js';
import { getPos, setPos } from './store.js';

const $ = (id) => document.getElementById(id);
const root = $('reader'), frame = $('frame'), word = $('word'), textBox = $('text'), seek = $('seek');
const [wl, wa, wr] = word.children;

export function duration(min) {
  if (min < 1) return 'меньше минуты';
  const h = Math.floor(min / 60), m = Math.round(min % 60);
  return h ? `${h} ч${m ? ` ${m} мин` : ''}` : `${m} мин`;
}

export class Reader {
  constructor(settings, hooks) {
    this.s = settings; this.hooks = hooks;
    this.book = null; this.playing = false; this.i = 0;
    this.speed = new Speed(settings);
    seek.oninput = () => { this.pause(false); this.go(+seek.value, false); };
    seek.onchange = () => this.go(sentenceStart(this.book, this.i));
    textBox.onclick = (e) => {
      if (this.playing) this.pause();
      else if (e.target.dataset.i) this.go(+e.target.dataset.i);
    };
    new ResizeObserver(() => { if (this.book) { this.fit(); this.show(); this.scroll(); } }).observe(frame);
  }

  open(id, data) {
    this.id = id; this.data = data; this.book = buildBook(data.paras);
    this.n = this.book.words.length;
    const p = getPos(id).i;
    this.i = p >= this.n ? 0 : p;
    seek.max = this.n - 1;
    this.fit(); this.go(this.i);
  }
  close() { this.pause(); this.book = null; }

  play() {
    if (this.playing || !this.book) return;
    if (this.i >= this.n - 1) this.i = 0;
    this.playing = true;
    this.speed.set(this.s); this.speed.restart(); // каждый пуск — с небольшой скорости
    root.classList.add('playing');
    this.renderText(); this.show();
    this.last = performance.now();
    this.due = this.last + this.delay() + 350; // успеть поймать взглядом якорь
    this.raf = requestAnimationFrame((t) => this.frame(t));
    this.hooks.state(true);
  }
  // Пауза возвращает к началу предложения.
  pause(rewind = true) {
    if (!this.playing) return;
    this.playing = false;
    cancelAnimationFrame(this.raf);
    root.classList.remove('playing');
    if (rewind) this.i = sentenceStart(this.book, this.i);
    this.save(); this.renderText(); this.show();
    this.hooks.state(false);
  }
  toggle() { if (this.playing) this.pause(); else this.play(); }

  delay() { return (60000 / this.speed.now) * this.book.factors[this.i]; }
  frame(t) {
    if (!this.playing) return;
    this.speed.tick(Math.min(100, Math.max(0, t - this.last)));
    this.last = t;
    if (t >= this.due) {
      if (this.i >= this.n - 1) {
        this.pause(false); setPos(this.id, this.n); this.hooks.finished();
        return;
      }
      this.i++;
      if (t - this.due > 250) this.due = t; // подвисли — не навёрстываем
      this.due += this.delay();
      this.show();
      if (this.i % 20 === 0) this.save();
    }
    this.raf = requestAnimationFrame((x) => this.frame(x));
  }

  go(i, render = true) {
    this.i = Math.max(0, Math.min(this.n - 1, i));
    if (this.playing) this.due = performance.now() + this.delay() + 250;
    if (render) { this.save(); this.renderText(); }
    this.show();
  }
  step(dir) {
    // «Назад» с середины предложения — к его началу.
    const s = sentenceStart(this.book, this.i);
    this.go(dir < 0 && this.i - s > 2 ? s : sentenceStep(this.book, this.i, dir));
  }
  nudge(d) {
    if (this.playing) { this.speed.nudge(d); this.s.max = this.speed.max; }
    else this.s.max = clampWpm(this.s.max + d);
    this.show();
  }
  save() { if (this.book) setPos(this.id, this.i); }
  changed() { if (this.playing) this.speed.set(this.s); if (this.book) { this.fit(); this.show(); this.scroll(); } }

  fit() {
    this.w = frame.clientWidth;
    word.style.fontSize = Math.min(this.w / 8.5, frame.clientHeight * 0.36) * (this.s.size / 100) + 'px';
    textBox.style.fontSize = 19 * (this.s.textSize / 100) + 'px';
    root.classList.toggle('noline', !this.s.line);
  }

  show() {
    const { words, paraOf } = this.book;
    [wl.textContent, wa.textContent, wr.textContent] = splitWord(words[this.i]);
    // Середина буквы-якоря всегда на черте; не помещается — слово уменьшаем.
    const l = wl.offsetWidth + wa.offsetWidth / 2, r = wa.offsetWidth / 2 + wr.offsetWidth;
    const k = Math.min(1, (this.w * 0.4 - 8) / l, (this.w * 0.6 - 8) / r);
    word.style.transform = `translate(${-l * k}px, -50%) scale(${k})`;

    const wpm = this.playing ? this.speed.now : this.s.max;
    $('speed').textContent = this.playing || !this.s.ramp || this.s.start >= wpm
      ? `${Math.round(wpm / 5) * 5} слов/мин` : `${this.s.start} → ${wpm} слов/мин`;
    seek.value = this.i;
    const pct = (100 * this.i) / Math.max(1, this.n - 1);
    $('left').textContent = `${pct < 10 ? pct.toFixed(1).replace('.', ',') : Math.floor(pct)} % · ещё ${duration((this.n - this.i) / this.s.max)}`;
    const c = this.chapter();
    $('chapter').textContent = c < 0 ? '' : this.data.chapters[c].title;

    if (this.playing && (paraOf[this.i] !== this.shownPara || this.i >= this.shownTo || this.i < this.shownFrom)) this.renderText();
    else this.mark();
  }
  chapter() {
    const ch = this.data.chapters, p = this.book.paraOf[this.i];
    if (!ch.length || ch[0].para > p) return -1;
    return floorIndex(ch.map((c) => c.para), p);
  }

  // Во время чтения — текущий абзац (видна одна строка), на паузе — и соседние.
  renderText() {
    const { words, paraOf, paraStart } = this.book;
    const p = paraOf[this.i];
    let from = p, to = p;
    if (!this.playing) { from = Math.max(0, p - 8); to = Math.min(paraStart.length - 1, p + 16); }
    const out = document.createDocumentFragment();
    this.shownPara = p; this.shownFrom = Infinity; this.shownTo = 0;
    for (let q = from; q <= to; q++) {
      let a = paraStart[q], b = paraStart[q + 1] ?? words.length;
      if (a >= b) continue;
      if (b - a > 600) { // огромный абзац показываем куском
        const base = q === p ? a + Math.floor((this.i - a) / 300) * 300 : q < p ? b - 300 : a;
        a = Math.max(a, base); b = Math.min(b, a + 600);
      }
      const el = document.createElement('p');
      el.className = this.data.paras[q][0];
      for (let i = a; i < b; i++) {
        const sp = document.createElement('span');
        sp.dataset.i = i; sp.textContent = words[i];
        el.append(sp, ' ');
      }
      if (q === p) { this.shownFrom = a; this.shownTo = b; this.paraEl = el; }
      out.append(el);
    }
    textBox.replaceChildren(out);
    this.cur = null;
    this.mark(); this.scroll();
  }
  mark() {
    this.cur?.classList.remove('cur');
    this.cur = this.i >= this.shownFrom && this.i < this.shownTo ? this.paraEl.children[this.i - this.shownFrom] : null;
    this.cur?.classList.add('cur');
    if (this.playing) this.scroll();
  }
  scroll() {
    if (!this.cur) return;
    const y = this.cur.offsetTop - (this.playing ? 0 : textBox.clientHeight / 3);
    if (Math.abs(textBox.scrollTop - y) > 2) textBox.scrollTop = y;
  }
}
