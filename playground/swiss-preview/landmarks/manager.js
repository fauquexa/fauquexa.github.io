// Loads the landmarks near the camera, one at a time, and gives far ones back.
import { Landmark } from './landmark.js?v=c1226r';
import { Plume } from './plume.js?v=c1226r';
import { LANDMARKS } from './index.js?v=c1226r';
import { lv95ToLocal } from '../geo.js?v=c1226r';
const STEAM = [[2640063.4, 1246273.4, 531.7, 37], [2656147.9, 1272629.5, 469.1, 37.2]];   // cooling towers at work (Gösgen, Leibstadt): E, N, height of the mouth, inner radius
const LOAD = 15000, DROP = 21000;
export class Landmarks {
  constructor(scene) { this.scene = scene; this.plans = []; this.fresh = [];   /* plan views for forest.js; kept when the model is given back */ this.busy = false; this.t = 0; this.list = LANDMARKS.map((l) => { const [x, , z] = lv95ToLocal(l.E, l.N, 0); return { ...l, x, z, o: null }; }); this.steam = STEAM.map(([E, N, h, r]) => { const [x, , z] = lv95ToLocal(E, N, 0); const p = new Plume(scene, x, h, z, r); p.site = this.list.reduce((a, b) => (Math.hypot(a.x - x, a.z - z) < Math.hypot(b.x - x, b.z - z) ? a : b)); return p; }); }
  update(camera, renderer) {
    const c = camera.position, now = performance.now(), scan = now > this.t; if (scan) this.t = now + 700;
    let best = null, bd = LOAD; for (const s of this.steam) s.update(camera, now);
    for (const l of this.list) {
      if (l.o) l.o.update(camera, renderer);
      if (!scan) continue; const d = Math.hypot(l.x - c.x, l.z - c.z); if (l.o && d > DROP) { l.o.dispose(); l.o = null; } else if (!l.o && !l.bad && d < bd) { bd = d; best = l; }
    }
    if (best && !this.busy) { this.busy = true; Landmark.load(new URL(`./${best.id}.lm?v=${best.v}`, import.meta.url).href, (E, N) => { const [x, , z] = lv95ToLocal(E, N, 0); return [x, z]; }).then((o) => { best.o = o; if (!best.plan) { best.plan = o.plan(); this.fresh.push(best.plan); this.plans.push(best.plan); } this.scene.add(o.group); o.update(camera, renderer); }).catch((e) => { best.bad = 1; console.warn('landmark', best.id, e); }).finally(() => { this.busy = false; this.t = 0; }); }
  }
  /** is the point (world) inside or within r of a landmark? near level geometry, a few rays */
  hit(p, r = 2) { for (const l of this.list) { if (!l.o || Math.hypot(l.x - p.x, l.z - p.z) > l.r + 20) continue; if (l.o.hit(p, r)) return l; } return null; }
}
