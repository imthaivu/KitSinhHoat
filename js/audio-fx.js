// Bộ tổng hợp âm thanh bằng Web Audio API - không cần file MP3 ngoài, chạy tức thì!
class AudioFX {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  _ensureCtx() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  // Tiếng "Ting!" chuông giành quyền trả lời
  playTing() {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Harmonic bell chime
    const freqs = [1046.5, 1567.98, 2093.0];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx === 0 ? "triangle" : "sine";
      osc.frequency.setValueAtTime(f, now);

      gain.gain.setValueAtTime(0.28 / (idx + 1), now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.9);

      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.92);
    });
  }

  // Tiếng hết giờ / hoàn thành
  playFanfare() {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "triangle";
      o.frequency.setValueAtTime(f, now + i * 0.09);
      g.gain.setValueAtTime(0.2, now + i * 0.09);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.09 + 0.35);
      o.connect(g).connect(ctx.destination);
      o.start(now + i * 0.09);
      o.stop(now + i * 0.09 + 0.36);
    });
  }
}

export const audioFX = new AudioFX();
