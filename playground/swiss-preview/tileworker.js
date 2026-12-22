// terrain tile worker: one job in, one finished tile out (typed arrays, transferred)
import { buildTile, buffersOf } from './tilebuild.js?v=3';
self.onmessage = async (e) => {
  const { id, job } = e.data;
  try { const o = await buildTile(job); self.postMessage({ id, o }, buffersOf(o)); } catch (err) { self.postMessage({ id, err: String(err && err.message || err) }); }
};
