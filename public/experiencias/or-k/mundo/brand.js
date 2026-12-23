// The visitor's own brand: name, sector, logo and colour. Every world wears it.
// It lives only in this browser. A client link carries name, sector and colour after the # (never sent to a server).
import { SECTORS } from './sectors.js';
const KEY = 'ork-marca', HEX = /^#[0-9a-f]{6}$/i, SY = ['cima', 'orbita', 'rayo', 'hoja', 'logo'], TY = ['Anton', 'Inter', 'Georgia'];
export const cleanName = (v) => String(v ?? '').replace(/[<>&"]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24);
export const inkDark = (hex) => { const n = parseInt(hex.slice(1), 16); return ((n >> 16) * 0.299 + (n >> 8 & 255) * 0.587 + (n & 255) * 0.114) > 160; };
const safe = (b) => { if (!b || typeof b !== 'object') return null; const name = cleanName(b.name); if (!name) return null; const o = { name }; if (HEX.test(b.col)) { o.col = b.col; o.dark = inkDark(b.col); } if (SY.includes(b.sy)) o.sy = b.sy; if (TY.includes(b.ty)) o.ty = b.ty; if (SECTORS[b.sector]) o.sector = b.sector; if (b.real) o.real = true; if (/^data:image\/(webp|png);base64,/.test(b.logo)) { o.logo = b.logo; o.logoBg = b.logoBg === '#16171c' ? '#16171c' : '#ffffff'; } else if (o.sy === 'logo') delete o.sy; return o; };
let own = null, img = null, stored = false; try { own = safe(JSON.parse(localStorage.getItem(KEY))); } catch { /* private mode */ }
const keep = () => { try { own ? localStorage.setItem(KEY, JSON.stringify(own)) : localStorage.removeItem(KEY); stored = true; } catch { stored = false; } };
const load = async () => { img = null; if (!own?.logo) return; const i = new Image(); i.src = own.logo; try { await i.decode(); img = i; } catch { /* unreadable: the drawn mark stays */ } };
const tell = () => dispatchEvent(new Event('ork-marca'));
export let invited = false;      // opened from a client link
{ const m = /[#&]cliente=([\w-]+)/.exec(location.hash); if (m) try {
  const q = JSON.parse(decodeURIComponent(atob(m[1].replace(/-/g, '+').replace(/_/g, '/')))), b = safe({ name: q.n, col: q.c, sector: q.s, sy: q.y, ty: q.t, real: q.r });
  if (b) { own = own?.name === b.name ? { ...own, ...b, sy: own.logo ? own.sy : b.sy ?? own.sy } : b; invited = true; keep(); if (stored) history.replaceState(null, '', location.pathname + location.search); }
} catch { /* a broken link opens the normal pavilion */ } }
load().then(tell);
export const hasBrand = () => !!own?.name;
export const brand = () => ({ name: 'Tu marca', sy: 'orbita', col: '#8b5cff', dark: false, ty: 'Anton', sector: 'tienda', ...(own ?? {}) });
export const company = () => own?.name ?? '';
export const sector = () => SECTORS[own?.sector] ?? SECTORS.tienda;
export const logo = () => img;
export async function saveBrand(b) { own = safe({ ...(own ?? {}), ...b }); keep(); await load(); tell(); return stored; }
export async function clearBrand() { own = null; keep(); await load(); tell(); }
export function clientLink() { const b = brand(), s = JSON.stringify({ n: b.name, c: b.col, s: b.sector, y: b.sy === 'logo' ? undefined : b.sy, t: b.ty, r: b.real ? 1 : undefined }); return `${location.origin}${location.pathname}#cliente=${btoa(encodeURIComponent(s)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`; }

// reads a logo file: trims the empty border, keeps it small and finds its main colour
export async function readLogo(file) {
  if (!file?.type.startsWith('image/') || file.size > 8e6) throw new Error('Usa una imagen PNG, JPG, WebP o SVG de menos de 8 MB.');
  const url = URL.createObjectURL(file), im = new Image(); im.src = url;
  try { await im.decode(); } catch { throw new Error('No pudimos leer esa imagen. Prueba con un PNG o un JPG.'); } finally { URL.revokeObjectURL(url); }
  const W = im.naturalWidth || 600, H = im.naturalHeight || 600, z = Math.min(1, 900 / Math.max(W, H)), a = document.createElement('canvas'); a.width = Math.max(1, Math.round(W * z)); a.height = Math.max(1, Math.round(H * z));
  const c = a.getContext('2d', { willReadFrequently: true }); c.drawImage(im, 0, 0, a.width, a.height); const { data: d } = c.getImageData(0, 0, a.width, a.height), w = a.width, h = a.height;
  const solid = d[3] > 200, bg = [d[0], d[1], d[2]], blank = (i) => d[i + 3] < 24 || (solid && Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]) < 36);
  let x0 = w, y0 = h, x1 = -1, y1 = -1, n = 0, lum = 0; const bins = new Map();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; if (blank(i)) continue; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; const r = d[i], g = d[i + 1], b = d[i + 2], mx = Math.max(r, g, b), sat = mx ? (mx - Math.min(r, g, b)) / mx : 0; n++; lum += (r * 0.299 + g * 0.587 + b * 0.114) / 255; if (sat > 0.25 && mx > 50) { const k = (r >> 5) << 6 | (g >> 5) << 3 | b >> 5, q = bins.get(k) ?? [0, 0, 0, 0]; q[0]++; q[1] += r; q[2] += g; q[3] += b; bins.set(k, q); } }
  if (!n) throw new Error('La imagen está vacía. Prueba con otra.');
  const tw = x1 - x0 + 1, th = y1 - y0 + 1, s = Math.min(1, 420 / Math.max(tw, th)), o = document.createElement('canvas'); o.width = Math.max(1, Math.round(tw * s)); o.height = Math.max(1, Math.round(th * s)); o.getContext('2d').drawImage(a, x0, y0, tw, th, 0, 0, o.width, o.height);
  const hx = (r, g, b) => '#' + [r, g, b].map(v => Math.round(v).toString(16).padStart(2, '0')).join(''), top = [...bins.values()].sort((p, q) => q[0] - p[0])[0], flat = solid && Math.max(...bg) - Math.min(...bg) > 60;
  // a coloured background is the brand's colour; otherwise the most used vivid colour, or near-black for a plain logo
  return { logo: o.toDataURL('image/webp', 0.9), logoBg: !solid && lum / n > 0.8 ? '#16171c' : solid && !flat && Math.max(...bg) < 60 ? '#16171c' : '#ffffff', col: flat ? hx(...bg) : top && top[0] > n * 0.03 ? hx(top[1] / top[0], top[2] / top[0], top[3] / top[0]) : '#2a2c36' };
}
