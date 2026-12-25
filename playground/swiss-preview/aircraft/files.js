// What each aircraft of the start screen loads (first paint), so that it can be fetched before it is chosen. '~' = the version tag of the scripts.
// Made by recording the requests of the start screen (tools: see memory); a file missing here only loads a little later.
const T = new URL(import.meta.url).search, F = {
  pc24: 'pc24.js~ pc24/acmat.js~ pc24/pc24.glbz?v=9 pc24/livery_swiss.webp?v=9 pc24/detail.webp?v=9',
  si2: 'si2.js~ si2/acmat.js~ si2_sound.js~ si2_flight.js~ si2/si2.glbz?v=2 si2/decal.png?v=2',
  rega: 'rega.js~ rega/acmat.js~ rega_sound.js~ rega_flight.js~ rega/rega.glbz?v=1 rega/livery_rega.webp?v=1 rega/detail.webp?v=1',
  pc21: 'pc21.js~ pc21/acmat.js~ pc21/pc21.glbz?v=9 pc21/livery_raaf.webp?v=9 pc21/detail.webp?v=9',
  ranger: 'ranger.js~ ranger/acmat.js~ ranger_flight.js~ ranger_sound.js~ p1_sound.js~ ranger/ranger.glbz?v=1 ranger/livery_d109.webp?v=1 ranger/detail.webp?v=1',
  hornet: 'hornet.js~ miljet.js~ hornet_flight.js~ hornet/hornet.glbz?v=1 hornet/livery_grey.webp?v=1 hornet/detail.webp?v=1',
  do328: 'do328.js~ do328/acmat.js~ do328_flight.js~ do328/livery_skywork.webp?v=2 do328/do328.glbz?v=2 do328/detail.webp?v=2 do328/livery_body_skywork.webp?v=2 do328/detail_body.webp?v=2',
  pc12: 'pc12.js~ pc12/acmat.js~ pc12/pc12.glbz?v=8 pc12/livery_ngx.webp?v=8 pc12/detail.webp?v=8',
  md11: 'md11.js~ airliner.js~ md11_flight.js~ airliner_sound.js~ md11/md11.glbz?v=6 md11/livery_swissair.webp?v=6 md11/detail.webp?v=6 md11/deck.webp?v=6 md11/livery_swissair_2.webp?v=6 md11/detail_2.webp?v=6',
  pc9: 'pc9.js~ pc9/acmat.js~ pc9_flight.js~ pc9/pc9.glbz?v=5 pc9/livery_gold.webp?v=5 pc9/detail.webp?v=5',
  b747: 'b747.js~ airliner.js~ b747_flight.js~ airliner_sound.js~ b747/b747.glbz?v=3 b747/livery_swissair.webp?v=3 b747/detail.webp?v=3 b747/deck.webp?v=3 b747/livery_swissair_2.webp?v=3 b747/detail_2.webp?v=3',
  pc7: 'pc7.js~ pc7/acmat.js~ pc7_flight.js~ pc7/pc7.glbz?v=5 pc7/livery_team.webp?v=5 pc7/detail.webp?v=5',
  tiger: 'tiger.js~ tiger_flight.js~ tiger/tiger.glbz?v=1 tiger/livery_ps.webp?v=1 tiger/detail.webp?v=1',
  zisch74: 'zisch74.js~ zisch74/acmat.js~ rotarysound.js~ boatfx.js~ zisch74_flight.js~ zisch74/zisch74.glbz?v=2 zisch74/livery_lindau.webp?v=2 zisch74/detail.webp?v=2',
  b4: 'b4.js~ b4/acmat.js~ b4_sound.js~ b4_flight.js~ b4/b4.glbz?v=6 b4/livery_swiss.webp?v=6 b4/detail.webp?v=6',
  pc10: 'pc10.js~ pc10_flight.js~ pc10/acmat.js~ pc10/pc10.glbz?v=3 pc10/livery_topo.webp?v=3 pc10/detail.webp?v=3',
  pc6s: 'pc6s.js~ porter.js~ pc6s_flight.js~ pc6_flight.js~ pistonsound.js~ pc6/acmat.js~ pc6s/pc6s.glbz?v=1 pc6s/livery_hbffw.webp?v=1 pc6s/detail.webp?v=1',
  pc8d: 'pc8d.js~ pc8d_flight.js~ pc8d/pc8d.glbz?v=1 pc8d/livery_hbkoa.webp?v=1 pc8d/detail.webp?v=1',
  mirage: 'mirage3rs/mirage3rs.glbz?v=1 mirage3rs/detail.webp?v=1 mirage3rs/livery_dark.webp?v=1',
  p16: 'p16.js~ p16/acmat.js~ dials.js~ p16_flight.js~ p16/p16.glbz?v=1 p16/livery_vad.webp?v=1 p16/detail.webp?v=1',
  pc6: 'pc6.js~ pc6/pc6.glbz?v=2 pc6/livery_hbfkc.webp?v=2 pc6/detail.webp?v=2',
  hunter: 'hunter.js~ hunter_flight.js~ hunter/acmat.js~ hunter/hunter.glbz?v=1 hunter/livery_ps.webp?v=1 hunter/detail.webp?v=1',
  p3: 'p3.js~ p3/acmat.js~ p3_flight.js~ p3/p3.glbz?v=2 p3/livery_swiss.webp?v=2 p3/detail.webp?v=2',
  p5: 'p5.js~ p5/acmat.js~ p5_flight.js~ p5/p5.glbz?v=1 p5/livery_kab304.webp?v=1 p5/detail.webp?v=1',
  vampire: 'vampire.js~ vampire/acmat.js~ vampire_flight.js~ vampire/vampire.glbz?v=1 vampire/livery_silver.webp?v=1 vampire/detail.webp?v=1',
  p4: 'p4.js~ p4_flight.js~ p4/acmat.js~ p4/p4.glbz?v=2 p4/livery_1948.webp?v=2 p4/detail.webp?v=2',
  dc3: 'dc3.js~ dc3/acmat.js~ dc3_sound.js~ dc3_flight.js~ dc3/dc3.glbz?v=4 dc3/livery_polished.webp?v=4 dc3/livery_body_polished.webp?v=4 dc3/detail.webp?v=4 dc3/detail_body.webp?v=4',
  p2: 'p2.js~ p2_sound.js~ p2/acmat.js~ p2_flight.js~ p2/p2.glbz?v=1 p2/detail.webp?v=1 p2/livery_u134.webp?v=1',
  sb2: 'sb2.js~ sb2/acmat.js~ sb2_flight.js~ sb2_sound.js~ sb2/sb2.glbz?v=8 sb2/livery_1944.webp?v=8 sb2/detail.webp?v=8',
  sb5: 'sb5.js~ sb5/acmat.js~ sb5_sound.js~ sb5_flight.js~ sb5/sb5.glbz?v=1 sb5/detail.webp?v=1 sb5/livery_silver.webp?v=1',
  b17: 'b17.js~ b17_flight.js~ b17_sound.js~ b17/acmat.js~ b17/b17.glbz?v=1 b17/livery_swiss.webp?v=1 b17/detail.webp?v=1',
  p1: 'p1.js~ p1/acmat.js~ p1_flight.js~ p1/p1.glbz?v=1 p1/livery_a38.webp?v=1 p1/detail.webp?v=1',
  morane: 'morane.js~ morane/acmat.js~ morane_sound.js~ morane_flight.js~ morane/morane.glbz?v=1 morane/livery_n44.webp?v=1 morane/detail.webp?v=1',
  sb1: 'sb1.js~ sb1_flight.js~ sb1_sound.js~ sb1/acmat.js~ sb1/sb1.glbz?v=7 sb1/livery_eth.webp?v=7 sb1/detail.webp?v=7',
  ju52: 'ju52.js~ ju52_flight.js~ ju52_sound.js~ ju52/acmat.js~ ju52/ju52.glbz?v=1 ju52/livery_silver.webp?v=1 ju52/livery_body_silver.webp?v=1 ju52/detail_body.webp?v=1 ju52/detail.webp?v=1',
  bider: 'bider.js~ bider/acmat.js~ bider_wires.js~ bider_sound.js~ bider_flight.js~ bider/bider.glbz?v=1 bider/livery_1913.webp?v=1 bider/detail.webp?v=1',
};
const done = new Map();
/** puts the files of an aircraft into the browser's store. now = it has been chosen, otherwise only when the line is free */
export function warm(id, now) {
  if (!F[id]) return Promise.resolve(); if (done.has(id) && !now) return done.get(id); if (done.get(id)?.ok) return done.get(id);
  const p = Promise.all(F[id].split(' ').map((f) => fetch(new URL('./' + f.replace('~', T), import.meta.url), { priority: now ? 'high' : 'low' }).then((r) => r.arrayBuffer()).catch(() => 0))).then(() => { p.ok = true; }); done.set(id, p); return p;
}
