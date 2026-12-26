// Скорость: каждый пуск начинается с небольшой и плавно разгоняется до максимальной.
export const MIN_WPM = 60, MAX_WPM = 1500;
export const clampWpm = (v) => Math.max(MIN_WPM, Math.min(MAX_WPM, Math.round(v)));

export class Speed {
  constructor({ start, max, ramp }) { this.set({ start, max, ramp }); this.restart(); }
  set({ start, max, ramp }) {
    this.max = clampWpm(max);
    this.start = Math.min(clampWpm(start), this.max);
    this.ramp = Math.max(0, ramp); // секунд от начальной до максимальной
    this.now = Math.min(this.now ?? this.start, this.max);
  }
  restart() { this.now = this.ramp ? this.start : this.max; }
  // Прошло ms чтения.
  tick(ms) {
    if (this.now >= this.max) return;
    const step = this.ramp ? ((this.max - this.start) * ms) / (this.ramp * 1000) : this.max;
    this.now = Math.min(this.max, this.now + Math.max(step, ms / 1000));
  }
  // Ручное «быстрее/медленнее» на ходу. «Медленнее» делает текущую скорость потолком.
  nudge(d) {
    this.now = clampWpm(this.now + d);
    this.max = d < 0 ? this.now : Math.max(this.max, this.now);
    this.start = Math.min(this.start, this.max);
  }
}
