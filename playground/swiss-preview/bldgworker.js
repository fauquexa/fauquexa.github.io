// house worker: one 1 km chunk in (tile urls + the terrain under it), finished mesh arrays and kit records out
import { Buildings2 } from './buildings2.js?v=c1227c';
import { DRACOLoader } from './vendor/DRACOLoader.js';
import { GLTFLoader } from 'three/addons/GLTFLoader.js';
import { triHeight } from './tilebuild.js?v=18';
const B = Object.create(Buildings2.prototype); B.initGen();
const draco = new DRACOLoader(); draco.setDecoderPath(new URL('./vendor/draco/', import.meta.url).href); draco.setWorkerLimit(1); B.loader = new GLTFLoader(); B.loader.setDRACOLoader(draco);
const bufs = (o, s = new Set(), seen = new Set()) => { if (!o || typeof o !== 'object' || seen.has(o)) return s; seen.add(o); if (ArrayBuffer.isView(o)) { s.add(o.buffer); return s; } for (const k in o) if (typeof o[k] === 'object') bufs(o[k], s, seen); return s; };
const OPEN = new Map();   // the chunks in work; drop: the page does not want this one any more
export async function onmessage(e) {
  const { id, c, nodes, camLV, drop } = e.data; if (drop) { const q = OPEN.get(id); if (q) q.gone = true; return; } OPEN.set(id, c); B.camLV = camLV;
  const drawn = nodes.map((node) => ({ userData: { node } })).sort((a, b) => b.userData.node.z - a.userData.node.z);
  const T = { drawn, hmCover: [], heightAt(x, z) { for (const m of drawn) { const n = m.userData.node; if (x < n.box.min.x || x > n.box.max.x || z < n.box.min.z || z > n.box.max.z) continue; const y = triHeight(n, x - n.cx, z - n.cz); if (y != null) return y; } return null; } };
  try {
    await B.genChunk(c, T, (kind, o) => { if (c.gone) return; if (o.data) o = { ...o, data: { ...o.data, walls: [], nw: kind === 'mesh' ? o.data.walls.length : 0 } }; const t = kind === 'kit' ? [] : [...bufs([o.data && o.data.main, o.data && o.data.det, o.footprint])]; self.postMessage({ lane: kind === 'kit' ? 1 : 0, id }); self.postMessage({ id, kind, o }, t); }, 60);   // lane: what the next message is, known without unpacking it
    self.postMessage({ lane: 1, id, end: true }); self.postMessage({ id, kind: 'end' });
  } catch (err) { self.postMessage({ lane: 0, id, end: true }); self.postMessage({ id, kind: 'err', err: String(err && err.stack || err) }); }
  OPEN.delete(id);
}
