// Small helpers for building the page, plus every icon and picture (all drawn here, no image files).
export function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else if (k === "html") e.innerHTML = v; else if (k === "class") e.className = v;
    else if (k === "style" && typeof v === "object") for (const [a, b] of Object.entries(v)) e.style.setProperty(a, b); else e.setAttribute(k, v === true ? "" : v);
  }
  for (const c of kids.flat(3)) if (c != null && c !== false) e.append(c);
  return e;
}
const L = (d, extra = "") => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${d}</svg>`;
const F = (d) => `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${d}</svg>`;
const ICONS = {
  path: F('<ellipse cx="6.2" cy="10" rx="2.1" ry="2.8"/><ellipse cx="10" cy="5.8" rx="2.1" ry="2.9"/><ellipse cx="14.6" cy="5.9" rx="2.1" ry="2.9"/><ellipse cx="18.2" cy="10.2" rx="2.1" ry="2.8"/><path d="M12.2 11.2c-3 0-5.4 2.9-5.4 5.4 0 1.9 1.4 2.9 2.9 2.9 1 0 1.6-.5 2.5-.5s1.5.5 2.5.5c1.5 0 2.9-1 2.9-2.9 0-2.5-2.4-5.4-5.4-5.4z"/>'),
  yarn: L('<circle cx="11" cy="11" r="8"/><path d="M4.5 7.5c4-1 9 1 12.5 9M8.5 3.6c4 1.500 8 5.400 9.900 10M3 12c4-.5 7.500 1.500 9.500 6.700M17 17c1.500 2 3 3 5 3"/>'),
  us: L('<path d="M8.500 15.500 3.700 10.800a3.400 3.400 0 0 1 4.800-4.800 3.400 3.400 0 0 1 4.800 4.800z"/><path d="M14.800 19.500l-3-2.900M14.800 19.500l5-4.900a3.300 3.300 0 0 0-3.600-5.400"/>'),
  hat: L('<path d="M12 3 5.500 18.500h13z"/><path d="M3.500 18.500c2 2.500 15 2.500 17 0M8.700 11c2 1.200 4.600 1.200 6.600 0"/>'),
  gear: L('<circle cx="12" cy="12" r="3.200"/><path d="M12 3v2.500M12 18.500V21M3 12h2.500M18.500 12H21M5.600 5.600l1.800 1.800M16.600 16.600l1.800 1.800M5.600 18.400l1.800-1.800M16.600 7.400l1.800-1.800"/>'),
  sound: L('<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500z" fill="currentColor"/><path d="M15.500 9a4.300 4.300 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11"/>'),
  slow: L('<path d="M3 18h15.500a2.500 2.500 0 0 0 2.500-2.500V9"/><circle cx="11" cy="12" r="6"/><path d="M11 12a2 2 0 1 0-2-2M21 9l-1.500-3M21 9l1-3"/>'),
  mic: L('<rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path d="M5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3"/>'),
  stop: F('<rect x="6" y="6" width="12" height="12" rx="3"/>'), check: L('<path d="m5 12.500 4.500 4.500L19 7.500"/>', 'style="stroke-width:3"'), x: L('<path d="M6 6l12 12M18 6 6 18"/>', 'style="stroke-width:2.6"'),
  lock: L('<rect x="5" y="11" width="14" height="9" rx="2.500" fill="currentColor"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'), book: L('<path d="M12 6.500C10 5 7 4.500 3.500 5v13c3.500-.5 6.500 0 8.500 1.500 2-1.500 5-2 8.500-1.500V5C17 4.500 14 5 12 6.500zM12 6.500v13"/>'),
  duet: L('<path d="M4 5h9a1.500 1.500 0 0 1 1.500 1.500v5A1.500 1.500 0 0 1 13 13H8l-3.500 3v-3H4a1.500 1.500 0 0 1-1.500-1.500v-5A1.500 1.500 0 0 1 4 5z"/><path d="M18 9.500h2a1.500 1.500 0 0 1 1.500 1.500v5a1.500 1.500 0 0 1-1.500 1.500h-.500v3l-3.500-3h-4a1.500 1.500 0 0 1-1.400-1"/>'),
  fish: F('<path d="M2.500 12c2.500-4.500 6-6 9.200-6 2.900 0 5.200 1.700 6.700 3.700L22 7v10l-3.600-2.700c-1.500 2-3.800 3.700-6.700 3.700-3.200 0-6.700-1.500-9.200-6z"/><circle cx="7.500" cy="11" r="1.200" fill="#fff"/>'),
  flame: F('<path d="M12.500 2c.6 3.400 5.900 6 5.900 11.700A6.400 6.400 0 0 1 12 20.500a6.400 6.400 0 0 1-6.400-6.600c0-2.600 1.300-4.500 2.700-6 .3 1.400 1 2.300 1.900 2.700C10 7.500 10.500 4.500 12.500 2z"/>'),
  star: F('<path d="m12 3 2.700 5.700 6.200.8-4.600 4.300 1.200 6.200L12 17l-5.500 3 1.200-6.200L3.100 9.500l6.200-.8z"/>'), ice: L('<path d="M12 3v18M4.200 7.500l15.600 9M19.800 7.500l-15.600 9M9.500 4.500 12 7l2.500-2.500M9.500 19.500 12 17l2.500 2.500"/>'),
  back: L('<path d="M14.500 5.500 8 12l6.500 6.500"/>'), share: L('<path d="M12 15V4M8 7.500 12 3.500l4 4M5.500 12v6.500A1.500 1.500 0 0 0 7 20h10a1.500 1.500 0 0 0 1.500-1.500V12"/>'), swap: L('<path d="M4 8.500h14M14.500 5 18 8.500 14.500 12M20 15.500H6M9.500 12 6 15.500 9.500 19"/>'),
  clock: L('<circle cx="12" cy="12" r="8.500"/><path d="M12 7.500V12l3 2"/>'), pen: L('<path d="M4 20l1-4.500L16 4.500l3.500 3.500L8.500 19z"/>'), redo: L('<path d="M4.500 12a7.500 7.500 0 1 0 2.500-5.600M4.500 4v4h4"/>'), list: L('<path d="M9 6.500h11M9 12h11M9 17.500h11M4.500 6.500h.01M4.500 12h.01M4.500 17.500h.01"/>'),
};
export const icon = (n, cls = "") => h("span", { class: "i " + cls, html: ICONS[n] });
const P = (d) => `<svg viewBox="0 0 64 64" aria-hidden="true">${d}</svg>`;
const PICS = {
  cat: '<path d="M14 12l11 9h14l11-9 2 22c0 12-9 19-20 19S12 46 12 34z" fill="#2a262d"/><circle cx="24" cy="34" r="5.500" fill="#f0b93a"/><circle cx="40" cy="34" r="5.500" fill="#f0b93a"/><ellipse cx="24" cy="34" rx="2" ry="4.500" fill="#141216"/><ellipse cx="40" cy="34" rx="2" ry="4.500" fill="#141216"/><path d="M30 42h4l-2 2.500z" fill="#e8909b"/>',
  sun: '<circle cx="32" cy="34" r="13" fill="#f7c23f"/><path d="M32 8v7M32 53v5M8 34h6M50 34h6M15 17l4.500 4.500M49 17l-4.500 4.500M15 51l4.500-4.500M49 51l-4.500-4.500" stroke="#f0a02c" stroke-width="4" stroke-linecap="round"/>',
  moon: '<path d="M42 45A20 20 0 0 1 27 12a21 21 0 1 0 25 28 20 20 0 0 1-10 5z" fill="#5b70b8"/><path d="m46 12 2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#f7c23f"/>',
  coffee: '<path d="M12 24h32v14a13 13 0 0 1-13 13h-6a13 13 0 0 1-13-13z" fill="#ef7f8f"/><path d="M44 28h4a6 6 0 0 1 0 13h-4" fill="none" stroke="#ef7f8f" stroke-width="4.500"/><ellipse cx="28" cy="24" rx="16" ry="4.500" fill="#6b4230"/><path d="M22 16c-3-3 3-5 0-9M32 16c-3-3 3-5 0-9" stroke="#b9a7a9" stroke-width="3" fill="none" stroke-linecap="round"/><rect x="8" y="53" width="40" height="4" rx="2" fill="#d9606f"/>',
  mountain: '<path d="M4 52 24 16l9 15 7-10 20 31z" fill="#7d93b8"/><path d="m24 16-8 14 5-2 4 4 4-5 4 4zM40 21l-6 9 5-1 3 3 4-3z" fill="#fff"/><path d="M4 52h56v4H4z" fill="#5fb08f"/>',
  water: '<path d="M16 12h32l-4 42a3 3 0 0 1-3 3H23a3 3 0 0 1-3-3z" fill="#dff0fa"/><path d="M18 27c5-3 9 3 14 0s9-3 14 0l-2.600 26a2 2 0 0 1-2 2H22.600a2 2 0 0 1-2-2z" fill="#5fb3e4"/><path d="M25 34l1.500 14" stroke="#c9e8f8" stroke-width="3" stroke-linecap="round"/>',
  bread: '<path d="M10 30c-5-8 3-16 22-16s27 8 22 16v18a4 4 0 0 1-4 4H14a4 4 0 0 1-4-4z" fill="#d99a4e"/><path d="M15 31c-4-6 3-12 17-12s21 6 17 12v14a3 3 0 0 1-3 3H18a3 3 0 0 1-3-3z" fill="#f6dcae"/><path d="M24 29v8M33 27v8M41 30v8" stroke="#e5bd80" stroke-width="3" stroke-linecap="round"/>',
  cheese: '<path d="M6 34 42 14c9 3 15 10 16 20z" fill="#ffd970"/><path d="M6 34h52v16a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3z" fill="#f7be3b"/><circle cx="20" cy="43" r="4.500" fill="#dd9d22"/><circle cx="38" cy="46" r="3.500" fill="#dd9d22"/><circle cx="49" cy="40" r="3" fill="#dd9d22"/><ellipse cx="38" cy="25" rx="4" ry="2.500" fill="#eebb3f"/>',
  milk: '<path d="M20 22 26 12h14l6 10v32a3 3 0 0 1-3 3H23a3 3 0 0 1-3-3z" fill="#fff" stroke="#c9d6e6" stroke-width="2.500"/><path d="M20 30h26v14H20z" fill="#6aa7e0"/><path d="M25 8h16v5H25z" fill="#6aa7e0"/><path d="M28 40c0-5 4-4 5-7 1 3 5 2 5 7a5 5 0 0 1-10 0z" fill="#fff"/>',
  fish: '<path d="M5 33c7-12 17-16 26-16 8 0 14 4 18 10l10-8v28l-10-8c-4 6-10 10-18 10-9 0-19-4-26-16z" fill="#5aa9d6"/><path d="M26 18c5 10 5 20 0 30" stroke="#3d8bb9" stroke-width="3" fill="none"/><circle cx="17" cy="30" r="3.500" fill="#fff"/><circle cx="17" cy="30" r="1.700" fill="#222"/>',
  house: '<path d="M13 30h38v24H13z" fill="#fbe3c4"/><path d="M6 32 32 10l26 22" fill="#d8566a"/><rect x="27" y="38" width="11" height="16" rx="1.500" fill="#8a5a41"/><rect x="17" y="37" width="7" height="7" rx="1" fill="#79bfe6"/><rect x="41" y="37" width="7" height="7" rx="1" fill="#79bfe6"/>',
  table: '<path d="M14 30h5l-3 26h-5zM50 30h-5l3 26h5z" fill="#a4683c"/><rect x="5" y="23" width="54" height="8" rx="3" fill="#cf8f56"/><path d="M27 23c0-7 1-9 5-9s5 2 5 9z" fill="#7fd0c0"/><path d="M32 14V8M32 12l5-4M32 12l-5-4" stroke="#4ca36c" stroke-width="2.500" stroke-linecap="round"/>',
  bed: '<rect x="5" y="14" width="6" height="40" rx="2.500" fill="#a4683c"/><rect x="53" y="28" width="6" height="26" rx="2.500" fill="#a4683c"/><rect x="9" y="38" width="46" height="10" fill="#cf8f56"/><rect x="12" y="24" width="16" height="12" rx="4" fill="#fff" stroke="#dcd3dc" stroke-width="1.500"/><path d="M25 32h24a6 6 0 0 1 6 6v4H25z" fill="#8a86d6"/>',
  pot: '<rect x="12" y="26" width="40" height="28" rx="6" fill="#e4727f"/><path d="M12 34H6M52 34h6" stroke="#b84d5c" stroke-width="5" stroke-linecap="round"/><rect x="9" y="21" width="46" height="7" rx="3.500" fill="#f29aa4"/><circle cx="32" cy="17" r="4" fill="#b84d5c"/>',
  door: '<rect x="15" y="6" width="34" height="52" rx="3" fill="#8a5a41"/><rect x="19" y="10" width="26" height="48" fill="#4fa58e"/><rect x="23" y="15" width="18" height="14" rx="1.500" fill="#77c4ae"/><rect x="23" y="34" width="18" height="18" rx="1.500" fill="#77c4ae"/><circle cx="41" cy="32" r="2.400" fill="#f7c23f"/>',
  window: '<rect x="9" y="8" width="46" height="44" rx="3" fill="#fff" stroke="#c99a6b" stroke-width="4"/><rect x="14" y="13" width="16" height="34" fill="#9bd4ef"/><rect x="34" y="13" width="16" height="34" fill="#9bd4ef"/><path d="M14 47l8-10 8 10zM34 47l9-13 7 9v4z" fill="#68b694"/><rect x="5" y="51" width="54" height="6" rx="3" fill="#c99a6b"/>',
  heart: '<path d="M32 55C12 42 7 31 9 22c2-9 14-13 23-2 9-11 21-7 23 2 2 9-3 20-23 33z" fill="#e4475f"/><path d="M17 26c0-4 3-6 6-6" stroke="#f9a9b5" stroke-width="4" fill="none" stroke-linecap="round"/>',
  gift: '<rect x="10" y="28" width="44" height="28" rx="3" fill="#e4475f"/><rect x="6" y="19" width="52" height="11" rx="3" fill="#f0697c"/><path d="M28 19h8v37h-8z" fill="#ffe08a"/><path d="M32 19C20 21 15 13 20 9c5-3 11 3 12 10 1-7 7-13 12-10 5 4 0 12-12 10z" fill="none" stroke="#f3c548" stroke-width="4"/>',
  tree: '<path d="M28 50h8v8h-8z" fill="#8a5a41"/><path d="M32 7 45 24h-6l10 13h-7l10 14H12l10-14h-7l10-13h-6z" fill="#3f9d74"/><circle cx="27" cy="33" r="2.700" fill="#f7c23f"/><circle cx="39" cy="42" r="2.700" fill="#e4475f"/><circle cx="35" cy="23" r="2.400" fill="#9bd4ef"/><circle cx="23" cy="46" r="2.400" fill="#e4475f"/>',
  snow: '<path d="M32 8v48M11 20l42 24M53 20 11 44" stroke="#6bb2e2" stroke-width="4.500" stroke-linecap="round"/><path d="M25 12l7 7 7-7M25 52l7-7 7 7M11 29l9-2-2-9M53 35l-9 2 2 9M53 29l-9-2 2-9M11 35l9 2-2 9" stroke="#6bb2e2" stroke-width="3.500" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  star: '<path d="m32 7 7.500 16 17.500 2.200-13 12 3.500 17.300L32 46l-15.500 8.500L20 37.200l-13-12L24.500 23z" fill="#f7c23f"/>',
  cookie: '<path d="m32 7 6.500 14.200 15.500-1.600-9 12.600 9 12.600-15.500-1.600L32 57.400l-6.500-14.200L10 44.800l9-12.600-9-12.600 15.500 1.600z" fill="#d99a4e"/><path d="m32 16 4 9.500 10.500-1-6 7.700 6 7.700-10.500-1L32 48.400l-4-9.500-10.500 1 6-7.700-6-7.700 10.500 1z" fill="#fff"/><circle cx="32" cy="27" r="1.800" fill="#e4475f"/><circle cx="27" cy="34" r="1.800" fill="#3f9d74"/><circle cx="37" cy="35" r="1.800" fill="#5fb3e4"/>',
};
export const pic = (n) => h("span", { class: "pic", html: P(PICS[n] || "") });
export function toast(msg) { document.querySelector(".toast")?.remove(); const t = h("div", { class: "toast", role: "status" }, msg); document.body.append(t); setTimeout(() => t.remove(), 3800); }
export function sheet(title, ...kids) {
  const close = () => { wrap.remove(); document.removeEventListener("keydown", esc); }, esc = (e) => e.key === "Escape" && close();
  const box = h("div", { class: "sheet", role: "dialog", "aria-modal": "true", "aria-label": title }, h("div", { class: "sheet-top" }, h("h2", {}, title), h("button", { class: "round", "aria-label": "Close", onclick: close }, icon("x"))), ...kids);
  const wrap = h("div", { class: "veil", onclick: (e) => e.target === wrap && close() }, box); document.body.append(wrap); document.addEventListener("keydown", esc); box.querySelector("button").focus(); return close;
}
export function sprinkles(n = 46) {   // confetti, in the colours of Dolly's hat
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return; const c = ["#ef7f8f", "#7fd0c0", "#f7c23f", "#8fb4ec", "#e4475f", "#b79be0"];
  const b = h("div", { class: "confetti", "aria-hidden": "true" }, Array.from({ length: n }, (_, i) => h("i", { style: { left: Math.random() * 100 + "%", background: c[i % 6], "animation-delay": Math.random() * 0.6 + "s", "--r": Math.random() * 720 - 360 + "deg", "--x": Math.random() * 120 - 60 + "px" } }))); document.body.append(b); setTimeout(() => b.remove(), 3600);
}
