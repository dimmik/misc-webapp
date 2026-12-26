// Распознавание встряхивания: несколько резких рывков в разные стороны за короткое время.
export class Shake {
  constructor(level = 2) { this.level = level; this.reset(); }
  reset() { this.hits = []; this.g = null; this.muteUntil = 0; }
  get threshold() { return [0, 19, 13, 8][this.level]; } // м/с²: 1 — сильно трясти, 3 — слегка
  // a — ускорение без силы тяжести; если его нет, ag — вместе с ней. Возвращает true при встряхивании.
  feed(a, ag, t) {
    let v = a && a.x != null ? [a.x, a.y, a.z] : null;
    if (!v) {
      if (!ag || ag.x == null) return false;
      const r = [ag.x, ag.y, ag.z];
      this.g = this.g ? this.g.map((g, i) => g * 0.9 + r[i] * 0.1) : r;
      v = r.map((x, i) => x - this.g[i]);
    }
    if (t < this.muteUntil || Math.hypot(...v) < this.threshold) return false;
    const last = this.hits[this.hits.length - 1];
    // Новый рывок — только в сторону, противоположную прошлому.
    if (last && t - last.t < 500 && last.v[0] * v[0] + last.v[1] * v[1] + last.v[2] * v[2] > 0) return false;
    this.hits = this.hits.filter((h) => t - h.t < 800);
    this.hits.push({ t, v });
    if (this.hits.length < 3) return false;
    this.hits = [];
    this.muteUntil = t + 1000;
    return true;
  }
}
