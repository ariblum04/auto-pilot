// Plays the blocks the engine worker sends, and asks for more before running out.
class Speaker extends AudioWorkletProcessor {
  constructor() {
    super();
    this.blocks = []; this.at = 0; this.have = 0; this.asked = 0; this.dry = 0;
    this.port.onmessage = e => {
      this.engine = e.data.port; this.target = e.data.target;
      this.engine.onmessage = m => { this.blocks.push(m.data); const n = m.data.length / 2; this.have += n; this.asked -= n; };
      this.ask();
    };
  }
  ask() {
    const want = this.target - this.have - this.asked;
    if (want >= 512) { const n = Math.floor(want / 512) * 512; this.asked += n; this.engine.postMessage(n); }
  }
  process(_, outputs) {
    const out = outputs[0], L = out[0], R = out[1] || L, n = L.length;
    if (!this.engine) return true;
    for (let i = 0; i < n;) {
      const b = this.blocks[0];
      if (!b) { if (this.warm) { this.warm = false; this.dry++; this.target = Math.min(16384, this.target * 2); this.port.postMessage({ dry: this.dry }); } break; }      // ran out: keep more in hand
      const len = b.length / 2, m = Math.min(n - i, len - this.at);
      L.set(b.subarray(this.at, this.at + m), i); R.set(b.subarray(len + this.at, len + this.at + m), i);
      this.warm = true; this.at += m; i += m; this.have -= m;
      if (this.at === len) { this.blocks.shift(); this.at = 0; }
    }
    this.ask();
    return true;
  }
}
registerProcessor("speaker", Speaker);
