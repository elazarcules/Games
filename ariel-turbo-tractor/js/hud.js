// =====================================================================================
// hud.js : the "Pro" race display. Pure drawing: the game passes plain numbers, nothing here changes the race.
//   dial: analogue + digital speed, fuel arc, engine temperature arc    order: live standings with time gaps
//   clock: total and sector time with the best to beat                  damage: four zones of the tractor
// =====================================================================================
const $ = id => document.getElementById(id), A0 = Math.PI * .8, A1 = Math.PI * 2.2, MAXV = 70;
export const clockText = t => `${t / 60 | 0}:${(t % 60).toFixed(1).padStart(4, '0')}`;
const heat = d => d < .08 ? '#7fd063' : d < .35 ? '#ffc526' : d < .7 ? '#ff8a1c' : '#ff3b2a';
export class ProHud {
  constructor() { this.c = $('dial').getContext('2d'); this.v = 0; this.face = this.buildFace(); this.rows = []; this.key = ''; }
  buildFace() { // the static part is drawn once
    const f = document.createElement('canvas'); f.width = f.height = 420; const c = f.getContext('2d'); c.translate(210, 210); const g = c.createRadialGradient(0, -40, 30, 0, 0, 205); g.addColorStop(0, 'rgba(44,54,72,.92)'); g.addColorStop(1, 'rgba(8,11,17,.94)'); c.fillStyle = g; c.beginPath(); c.arc(0, 0, 204, 0, 7); c.fill(); { const e = c.createLinearGradient(0, -204, 0, 204); e.addColorStop(0, '#ffffff'); e.addColorStop(.5, '#7d8796'); e.addColorStop(1, '#d9dee6'); c.lineWidth = 6; c.strokeStyle = e; c.stroke(); }
    c.lineWidth = 15; c.strokeStyle = 'rgba(255,255,255,.12)'; c.beginPath(); c.arc(0, 0, 176, A0, A1); c.stroke(); c.strokeStyle = 'rgba(216,40,26,.75)'; c.beginPath(); c.arc(0, 0, 176, A0 + (A1 - A0) * 55 / MAXV, A1); c.stroke();
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '600 27px Fredoka, Arial'; c.fillStyle = '#fff6e2'; for (let v = 0; v <= MAXV; v += 5) { const a = A0 + (A1 - A0) * v / MAXV, big = v % 10 === 0; c.save(); c.rotate(a); c.fillRect(big ? 146 : 156, big ? -2.5 : -1.5, big ? 24 : 14, big ? 5 : 3); c.restore(); if (big) c.fillText(v, Math.cos(a) * 124, Math.sin(a) * 124); } return f;
  }
  dial(d, dt) {
    const c = this.c; this.v += (d.kmh - this.v) * Math.min(1, dt * 12); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, 420, 420); c.drawImage(this.face, 0, 0); c.translate(210, 210); const a = A0 + (A1 - A0) * Math.min(1, Math.max(0, this.v / MAXV));
    c.lineCap = 'round'; c.lineWidth = 15; c.strokeStyle = d.boost ? '#fff0a8' : '#ffc526'; c.beginPath(); c.arc(0, 0, 176, A0, Math.max(A0 + .001, a)); c.stroke();
    const arc = (r0, r1, k, col, txt) => { c.lineWidth = 11; c.strokeStyle = 'rgba(255,255,255,.16)'; c.beginPath(); c.arc(0, 0, 88, r0, r1, r1 < r0); c.stroke(); c.strokeStyle = col; c.beginPath(); c.arc(0, 0, 88, r0, r0 + (r1 - r0) * Math.max(.02, k), r1 < r0); c.stroke(); c.font = '600 21px Fredoka, Arial'; c.fillStyle = col; c.fillText(txt, r1 < r0 ? 42 : -42, 88); };
    c.textAlign = 'center'; c.textBaseline = 'middle'; const blink = Math.sin(performance.now() / 130) > 0; arc(Math.PI * .72, Math.PI * 1.36, d.fuel, d.fuel < .18 && blink ? '#ff3b2a' : '#8fd6ff', d.electric ? 'סוללה' : 'דלק'); arc(Math.PI * .28, -Math.PI * .36, d.temp, d.temp > .85 ? (blink ? '#ff3b2a' : '#ffc526') : '#7fd063', 'חום');
    c.save(); c.rotate(a); c.fillStyle = '#ff5a3c'; c.beginPath(); c.moveTo(100, -5); c.lineTo(166, 0); c.lineTo(100, 5); c.closePath(); c.fill(); c.restore();
    c.fillStyle = '#fff'; c.font = '700 86px Fredoka, Arial'; c.fillText(Math.round(Math.abs(this.v)), 0, -4); c.font = '600 23px Fredoka, Arial'; c.fillStyle = '#ffd98a'; c.fillText('קמ"ש', 0, 52); c.fillStyle = '#fff'; c.font = '700 40px Fredoka, Arial'; c.fillText(d.gear, 0, 158);
  }
  // rows: [{name, color, me, gap}] already in race order
  order(rows) { const key = rows.map(r => r.name + r.gap).join(); if (key === this.key) return; this.key = key; const box = $('ord'); while (box.children.length < rows.length) { const d = document.createElement('div'); d.innerHTML = '<b></b><i></i><span></span><em></em>'; box.append(d); } [...box.children].forEach((d, i) => { const r = rows[i]; d.hidden = !r; if (!r) return; d.className = r.me ? 'me' : ''; d.children[0].textContent = i + 1; d.children[1].style.background = r.color; d.children[2].textContent = r.name; d.children[3].textContent = r.gap; }); }
  clock(t) { $('tTot').textContent = clockText(t.total); $('tSec').textContent = clockText(t.sector); $('tSn').textContent = `מקטע ${t.n}/3`; const b = $('tBest'); b.textContent = t.best ? 'שיא ' + clockText(t.best) : 'אין עדיין שיא'; b.className = t.best && t.sector > t.best ? 'late' : ''; }
  damage(z) { for (const k of ['f', 'l', 'r', 'b']) { const e = $('dz' + k); if (e) e.style.fill = heat(z[k]); } const m = Math.max(z.f, z.l, z.r, z.b); $('dTxt').textContent = m < .08 ? 'תקין' : m < .35 ? 'שריטות' : m < .7 ? 'פגוע' : 'דורש מוסך'; }
}
