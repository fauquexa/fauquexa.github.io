// terrain tile worker: one job in, one finished tile out (typed arrays, transferred)
import { buildTile, buffersOf, morphOf } from './tilebuild.js?v=10';
self.onmessage = async (e) => {
  const { id, job } = e.data;
  try { const o = await buildTile(job); if (job.up) o.aMorph = morphOf(o, job.up, job.size); self.postMessage({ id, o }, buffersOf(o)); } catch (err) { self.postMessage({ id, err: String(err && err.message || err) }); }
};
