// The new Mirage IIIRS (mirage3rs.js) behind the interface of the class Mirage: same constructor, load(), setLivery('dark' | 'light'),
// thr / ab / gear / brake / wow, fx2.update(st), fx2.pilot, snd, selfShadow, jetProj. Flight model, cameras, keys and HUD are those of mirage.js.
import * as THREE from 'three';
import { Mirage } from '../mirage.js?v=c1225a';
import { MirageFx, JetSound, JETP } from '../miragefx.js?v=c1225a';
import { U } from '../shaders.js?v=c1225a';
import { load, VARIANTS } from './mirage3rs.js?v=c1225a';

export class MirageRS extends Mirage {
  async load() {
    const m = this.ac = await load({ uniforms: { ...U, uJetP: JETP, uJetSh: this.shU }, variant: VARIANTS[this.livery === 'light' ? 1 : 0] });
    this.jet.add(m.group); this.AC = { ...this.AC, wheels: m.wheels, eye: m.eye };
    // vapour over the wing in hard turns, from the first model (nose +X there, a little larger)
    const v = new THREE.Group(), vap = { root: v }; v.rotation.y = Math.PI / 2; v.scale.setScalar(0.949); this.jet.add(v); MirageFx.prototype._vapour.call(vap); vap.cone.m.visible = vap.wingV.m.visible = false; let iw = 0;
    this.meshes = []; m.group.traverse((o) => { if (!o.isMesh) return; this.meshes.push([o, o.frustumCulled]); if (!o.material.transparent && o.material.uniforms) o.material.uniforms.uKind ??= { value: 0 }; });   // uKind: the film picks the solid meshes by it (shadow on the runway)
    const pilot = { lookYaw: null, lookPitch: 0, salute: 0, s: 0 };   // salute: this pilot has no moving arm
    this.fx2 = { pilot, model: m, setVisible() {}, update: (st) => {
      const cam = this.camera;
      m.update({ dt: st.dt, pitch: st.pitch, roll: st.roll, yaw: st.yaw, alpha: st.alpha, thr: st.thr, ab: !!st.ab, gearT: st.gearT, V: st.V, brake: this.brake || 0, wow: this.wow ? 0.6 : 0, camPos: st.camPos,
        zoom: cam.isPerspectiveCamera ? Math.tan(cam.fov * Math.PI / 360) / 0.52 : 1, look: pilot.lookYaw, lookPitch: pilot.lookPitch });
      const w = THREE.MathUtils.smoothstep(st.g ?? 1, 3, 6) * THREE.MathUtils.smoothstep(st.mach ?? 0, 0.45, 0.7); iw += (w - iw) * (1 - Math.exp(-st.dt / 0.15)); vap.wingV.u.uI.value = iw; vap.wingV.u.uT.value += st.dt; vap.wingV.m.visible = iw > 0.01;
    } };
    this.snd = new JetSound(); this.ready = true;
  }
  setLivery(name) { this.livery = name; return this.ac?.setVariant(VARIANTS[name === 'light' ? 1 : 0]); }
  jetProj(cam) {
    super.jetProj(cam); const inside = this.view === 1 && !this.crash && !this.cine; if (!this.ac || inside === this._in) return;
    this._in = inside; for (const [o, c] of this.meshes) o.frustumCulled = inside ? false : c; this.ac.nodes.headF.visible = !inside;
  }
  selfShadow(r) { if (!this.ready || !this.jet.visible) return; this.jet.updateMatrixWorld(true); this.ac.selfShadow(r, this.camera); }
  dispose() { this.exit(); this.scene.remove(this.jet); this.ac?.dispose(); this.hud.root.remove(); this.lt.root.remove(); this.touchEl?.remove(); }
}
