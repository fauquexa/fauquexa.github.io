// One shared per-frame budget for background main-thread work (perf agent). Every layer that does sliced work (tile
// builds, impostor bakes, forest / meadow uploads, label selection, texture warm-up) draws from the same pool instead of
// its own private budget, so the budgets no longer stack: about 4 ms per frame while the camera stands or flies, about
// 1 ms while it turns (Alain: the frame rate drops for as long as the camera turns). ?sched=0 or ?perf=0 = old behaviour.
//
// API (window.sched as well, so a module can use it without importing):
//   sched.turning                      true while the view rotates (> 8 deg/s, held 250 ms), set by perf.js every frame
//   sched.add(fn, prio, {name, idle})  queue a job; runs inside the frame before render, highest prio first. fn() returns
//                                      true if it has more to do (it stays queued), anything else = done.
//                                      idle: true = only while the camera is still (texture warm-up and the like)
//   sched.budget(name, wantMs)         ms an inline time-sliced loop may spend now; then call sched.charge(ms)
//   sched.slice(name, wantMs, step)    runs step() until it returns false or the budget is spent; returns the count
//   sched.gate(prio)                   promise resolved in a task right after a frame, inside the budget: put
//                                      `await sched.gate()` in front of a heavy synchronous step of an async loader
const Q = new URLSearchParams(location.search);
const OFF = Q.get('sched') === '0' || Q.get('perf') === '0';

class Scheduler {
  constructor() {
    this.off = OFF;
    this.standMs = +(Q.get('budget') || 4); this.turnMs = +(Q.get('turnbudget') || 1);
    this.turning = false; this.yawRate = 0; this.still = false;
    this.jobs = []; this.gates = [];
    this.used = 0; this.frameNo = 0; this.gatesFrame = 0; this.lastTurnGate = 0;
    this.want = new Map();      // name -> frame it last asked and got (nearly) nothing (starvation guard)
    this.stats = { jobs: 0, gates: 0, ms: 0, queued: 0, waiting: 0 };   // last frame
    this.total = { jobs: 0, gates: 0 };                                 // cumulative (bench.js diffs them per frame)
    this._posted = false; this._pend = null;
    this.ch = new MessageChannel(); this.ch.port1.onmessage = () => this._tick();
    // safety net for a hidden tab, a stopped frame loop or a place that loads behind its curtain: a gate never waits more than 1 s.
    // [perf] not in flight: whatever had waited for a second went off at once, dozens of ground pictures in one frame (0.1-0.17 s over Zurich)
    this.lastF = 0; setInterval(() => { const t = performance.now(); if (t - this.lastF < 500 && !window.life?.hurry && t > 15000) return; while (this.gates.length && t - this.gates[0].t > 1000) this.gates.shift().resolve(); }, 250);
  }
  get limit() { return this.turning ? this.turnMs : this.standMs; }

  // perf.js: start of a frame (after the camera moved for this frame)
  beginFrame(turning, still) {
    this.lastF = performance.now(); this.frameNo++; this.used = 0; this.gatesFrame = 0;
    this.turning = turning; this.still = still;
    if (this.frameNo % 15 === 0 && this.jobs.length > 1) this.tidy();
  }

  // [memory] opts.gone(): the place of a job has been left behind: it goes (opts.drop cleans up) instead of waiting here with all
  // its data; opts.at(): its priority now. In flight the queue only grew, and old squares were served before the near ones
  tidy() {
    let ch = false; this.jobs = this.jobs.filter((j) => { if (j.gone?.()) { try { j.drop?.(); } catch (e) { console.warn('[sched]', j.name, e); } return false; } if (j.at) { const p = j.at(); if (p !== j.prio) { j.prio = p; ch = true; } } return true; });
    if (ch) this.jobs.sort((a, b) => b.prio - a.prio);
  }
  add(fn, prio = 0, opts = {}) {
    const j = { fn, prio, name: opts.name || 'job', idle: !!opts.idle, t: performance.now(), gone: opts.gone, drop: opts.drop, at: opts.at };
    if (this.off) { if (!j.idle) { try { while (fn() === true); } catch (e) { console.warn('[sched]', j.name, e); } return j; } }
    let i = this.jobs.length; while (i > 0 && this.jobs[i - 1].prio < prio) i--;
    this.jobs.splice(i, 0, j); return j;
  }

  budget(name, want) {
    if (this.off) return want;
    const left = this.limit - this.used;
    if (left > 0.05) { this.want.delete(name); return Math.min(want, left); }
    // nothing left: standing still every consumer still gets one unit per frame (a 0.5 ms floor); while turning it
    // waits, but never longer than 30 frames
    const since = this.want.get(name);
    if (since === undefined) this.want.set(name, this.frameNo);
    if (!this.turning || (since !== undefined && this.frameNo - since > 30)) { this.want.delete(name); return Math.min(want, 0.5); }
    return 0;
  }
  charge(ms) { this.used += ms; }
  slice(name, want, step) {
    const b = this.budget(name, want), t0 = performance.now(); let n = 0;
    while (performance.now() - t0 < b) { if (!step()) break; n++; }
    this.charge(performance.now() - t0); return n;
  }

  // in the frame, before render
  run() {
    const t0 = performance.now(); let n = 0;
    this.stats.jobs = 0;
    if (this.jobs.length) {
      const lim = this.limit;
      for (let i = 0; i < this.jobs.length;) {
        const el = performance.now() - t0;
        if (this.used + el >= lim && (n > 0 || this.turning)) break;
        const j = this.jobs[i];
        if (j.idle && !this.still) { i++; continue; }
        let more = false;
        try { more = j.fn() === true; } catch (e) { console.warn('[sched]', j.name, e); }
        n++;
        if (!more) this.jobs.splice(i, 1);
      }
    }
    const ms = performance.now() - t0; this.used += ms; this.total.jobs += n;
    this.stats.jobs = n; this.stats.ms = ms; this.stats.queued = this.jobs.length; this.stats.waiting = this.gates.length;
  }

  gate(prio = 0) {
    if (this.off) return Promise.resolve();
    return new Promise((resolve) => {
      const g = { resolve, prio, t: performance.now() };
      let i = this.gates.length; while (i > 0 && this.gates[i - 1].prio < prio) i--;
      this.gates.splice(i, 0, g);
    });
  }
  // perf.js: end of the frame; gates are released in tasks after it (after the frame's commands are submitted)
  afterFrame() { this.stats.gates = 0; if (this.gates.length && !this._posted) { this._posted = true; this.ch.port2.postMessage(0); } }
  _tick() {
    // charge the synchronous work the last released gate ran (its continuation ran as microtasks after that task)
    if (this._pend) { if (this._pend.f === this.frameNo) this.used += performance.now() - this._pend.t; this._pend = null; }
    if (!this.gates.length) { this._posted = false; return; }
    // in flight the one that has waited longest goes first once it is over a second, and then there is twice the time for them
    let late = -1; { let t = performance.now() - 1000; for (let i = 0; i < this.gates.length; i++) if (this.gates[i].t < t) { t = this.gates[i].t; late = i; } }
    const first = this.gatesFrame === 0;
    let ok = this.used < this.limit * (late < 0 ? 1 : 2) || first;
    if (this.turning && first) ok = this.frameNo - this.lastTurnGate >= 4;   // turning: one per 4 frames
    if (!ok) { this._posted = false; return; }   // resumes after the next frame
    const g = this.gates.splice(Math.max(0, late), 1)[0]; this.gatesFrame++; this.stats.gates++; this.total.gates++;
    if (this.turning) this.lastTurnGate = this.frameNo;
    this._pend = { t: performance.now(), f: this.frameNo };
    g.resolve();
    this.ch.port2.postMessage(0);
  }
}

export const sched = new Scheduler();
window.sched = sched;
