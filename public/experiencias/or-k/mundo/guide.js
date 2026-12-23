// Walking guide: a round minimap of the pavilion, where you are now and how many stands you have visited.
import { ISLANDS, HALL } from './terrain.js';

const SIZE = 148, R = SIZE / 2 - 8;
const visited = new Set();
const css = (n) => '#' + n.toString(16).padStart(6, '0');
let ctx = null, colors = {}, names = {}, last = 0, onVisit = () => {}, whereText = '';

export function initGuide({ districts, onVisit: cb }) {
  const cv = document.querySelector('#guideMap'), k = Math.min(devicePixelRatio, 2);
  cv.width = cv.height = SIZE * k; ctx = cv.getContext('2d'); ctx.scale(k, k);
  for (const isl of ISLANDS) { colors[isl.id] = css(districts[isl.id].color); names[isl.id] = districts[isl.id].name; }
  onVisit = cb; renderCount();
}
function renderCount() { document.querySelector('#guideCount').textContent = visited.size; }
export const guideSnapshot = () => [...visited];
export function guideRestore(ids) { for (const id of ids ?? []) if (names[id]) visited.add(id); renderCount(); }

// the map turns with the camera, so "up" is always straight ahead
export function updateGuide(pos, yaw, t) {
  if (!ctx || t - last < 0.05) return; last = t;
  const s = R / HALL.R, c = SIZE / 2, cos = Math.cos(yaw), sin = Math.sin(yaw);
  const map = (x, z) => [c + (x * cos - z * sin) * s, c + (x * sin + z * cos) * s];
  ctx.clearRect(0, 0, SIZE, SIZE);
  ctx.beginPath(); ctx.arc(c, c, R, 0, 7); ctx.fillStyle = 'rgba(255,255,255,.05)'; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.28)'; ctx.lineWidth = 1; ctx.stroke();
  ctx.beginPath(); ctx.arc(c, c, 6.3 * s, 0, 7); ctx.fillStyle = 'rgba(255,255,255,.2)'; ctx.fill();
  const [ex, ez] = map(Math.cos(HALL.entrance) * HALL.R, Math.sin(HALL.entrance) * HALL.R);
  ctx.beginPath(); ctx.arc(ex, ez, 3, 0, 7); ctx.fillStyle = '#f2f1ee'; ctx.fill();
  let here = null;
  for (const isl of ISLANDS) {
    const d = Math.hypot(pos.x - isl.c.x, pos.z - isl.c.z), inside = d < isl.R * 0.93, [x, y] = map(isl.c.x, isl.c.z);
    if (inside) here = isl.id;
    ctx.beginPath(); ctx.arc(x, y, isl.R * s * 0.62, 0, 7);
    ctx.globalAlpha = visited.has(isl.id) ? 0.95 : 0.3; ctx.fillStyle = colors[isl.id]; ctx.fill();
    ctx.globalAlpha = 1; ctx.strokeStyle = inside ? '#fff' : colors[isl.id]; ctx.lineWidth = inside ? 2 : 1.2; ctx.stroke();
  }
  const [px, py] = map(pos.x, pos.z), k = Math.min(1, (R + 4) / (Math.hypot(px - c, py - c) || 1)), x = c + (px - c) * k, y = c + (py - c) * k;
  ctx.beginPath(); ctx.moveTo(x, y - 6); ctx.lineTo(x + 4.5, y + 5); ctx.lineTo(x, y + 2.5); ctx.lineTo(x - 4.5, y + 5); ctx.closePath();
  ctx.fillStyle = '#fff'; ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.lineWidth = 2; ctx.stroke(); ctx.fill();
  const r = Math.hypot(pos.x, pos.z), txt = here ? names[here] : r > HALL.R ? 'Plaza de entrada' : r < 14 ? 'Lobby O R-K' : 'Pabellón';
  if (txt !== whereText) { whereText = txt; document.querySelector('#guideWhere').textContent = txt; }
  if (here && !visited.has(here)) { visited.add(here); renderCount(); onVisit(names[here], visited.size); }
}
