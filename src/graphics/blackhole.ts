// All dimensions are in CSS pixels. The same throat anchors the orbiting photos.
export type Field = { x: number; y: number; d: number };
type Context = CanvasRenderingContext2D;
const tau = 2 * Math.PI;
const ivory = '255,237,209';
const ink = (a: number) => 'rgba(' + ivory + ',' + a + ')';

function circle(c: Context, x: number, y: number, r: number, fill: string | CanvasGradient, stroke?: string) {
  c.beginPath();
  c.arc(x, y, r, 0, tau);
  c.fillStyle = fill;
  c.fill();
  if (stroke) {
    c.strokeStyle = stroke;
    c.stroke();
  }
}
function halo(c: Context, x: number, y: number, r: number, strength: number) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, ink(strength));
  g.addColorStop(0.24, ink(0.31 * strength));
  g.addColorStop(1, ink(0));
  circle(c, x, y, r, g);
}
function flare(c: Context, x: number, y: number, r: number) {
  halo(c, x, y, r * 1.7, 0.36);
  c.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * tau) / 8,
      l = i % 2 ? r * 0.105 : r;
    c.lineTo(x + l * Math.cos(a), y + l * Math.sin(a));
  }
  c.closePath();
  c.fillStyle = ink(0.95);
  c.fill();
}

// Seed once so the sky stays fixed across resizes and transitions.
let seed = 714;
function random() {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
}
const stars = Array.from({ length: 1400 }, () => [random(), random(), random(), random()]);

export function sky(c: Context, w: number, h: number) {
  for (const [u, v, s, b] of stars.slice(0, Math.round((w * h) / 1400))) {
    const r = 0.25 + s ** 5 * 0.96;
    circle(c, u * w, v * h, r, ink(0.19 + b * 0.55));
    if (s > 0.98 && b > 0.46) halo(c, u * w, v * h, 6, 0.14);
  }
}

export function drawField(c: Context, { x, y, d }: Field, t: number, tilt: number, pull: number) {
  c.save();
  c.translate(x, y);
  const r = d * 0.45;
  c.lineWidth = Math.max(1.05, d * 0.0022);
  for (let i = 0; i < 4; i++) {
    const a = (i * tau) / 4;
    c.beginPath();
    c.arc(0, 0, r, a + 0.062, a + tau / 4 - 0.062);
    c.strokeStyle = ink(0.83);
    c.stroke();
    circle(
      c,
      r * Math.cos(a),
      r * Math.sin(a),
      d * (i % 2 ? 0.012 : 0.009),
      i % 2 ? 'black' : ink(0.98),
      i % 2 ? ink(0.9) : undefined,
    );
  }
  c.setLineDash([1.5, 4]);
  c.lineWidth = 0.8;
  c.strokeStyle = ink(0.35);
  c.beginPath();
  c.arc(0, 0, d * 0.42, 0, tau);
  c.stroke();
  c.setLineDash([]);
  for (const [u, v, s, b] of stars.slice(0, 300)) {
    if (Math.hypot(u - 0.5, v - 0.5) > 0.41) continue;
    circle(c, (u - 0.5) * d, (v - 0.5) * d, 0.28 + s ** 4 * 0.78, ink(0.36 + 0.25 * Math.sin(t * 0.85 + b * tau)));
  }
  flare(c, d * 0.184, -d * 0.302, d * 0.014);
  flare(c, -d * 0.277, d * 0.267, d * 0.012);
  flare(c, d * 0.324, d * 0.068, d * 0.008);
  // Two inclined, slowly precessing arcs.
  for (let i = 0; i < 2; i++) {
    c.save();
    c.rotate((i ? Math.PI : 0) + 0.11 * Math.sin(0.084 * t + i));
    const a = 0.4 + 0.105 * Math.sin(0.13 * t + i),
      b = 0.46;
    const point = (u: number) => [d * (-0.32 + u * 0.7), d * (-0.285 + 0.035 * (u - 0.22) + 0.22 * (u - 0.22) ** 2)];
    const start = i ? 0.06 : a - 0.27,
      end = i ? 0.73 : b + 0.27;
    c.beginPath();
    for (let j = 0; j <= 60; j++) {
      const [px, py] = point(start + ((end - start) * j) / 60);
      c.lineTo(px, py);
    }
    c.strokeStyle = ink(i ? 0.58 : 0.8);
    c.stroke();
    const [sx, sy] = point(start),
      [ex, ey] = point(end);
    halo(c, sx, sy, d * 0.033, 0.46);
    circle(c, sx, sy, d * (i ? 0.006 : 0.009), ink(1));
    c.lineWidth = 1.2;
    circle(c, ex, ey, d * 0.01, '#030304', ink(0.9));
    c.restore();
  }
  // Project annuli of decreasing elevation. Nonlinear spacing concentrates
  // the mesh at the cusp, where its tangent folds back towards the viewer.
  const incline = 0.508 + tilt * 0.021 + Math.sin(t * 0.16) * 0.008;
  const depth = (q: number) => d * (0.119 * Math.exp(-((q * 3.04) ** 1.55)) - 0.004);
  const radius = (q: number) => d * (0.086 + 0.343 * q ** 1.13);
  const shade = c.createRadialGradient(0, 0.075 * d, 0.06 * d, 0, 0.075 * d, 0.441 * d);
  shade.addColorStop(0, ink(0.96));
  shade.addColorStop(0.24, ink(0.81));
  shade.addColorStop(0.61, ink(0.46));
  shade.addColorStop(1, ink(0));
  c.strokeStyle = shade;
  c.lineWidth = Math.max(0.82, d * 0.00162);
  for (let j = 0; j < 17; j++) {
    const q = j / 16,
      rad = radius(q);
    c.globalAlpha = (1 - q ** 4) * 0.99;
    c.beginPath();
    c.ellipse(0, depth(q), rad, rad * incline, 0, 0, tau);
    c.stroke();
  }
  c.globalAlpha = 0.9;
  for (let i = 0; i < 52; i++) {
    c.globalAlpha = 0.9;
    const a = t * 0.031 + (i * tau) / 52;
    const dx = Math.cos(a),
      dy = incline * Math.sin(a);
    c.beginPath();
    for (let j = 0; j <= 48; j++) {
      if (j === 34 || j === 40 || j === 44) {
        c.stroke();
        c.globalAlpha = j === 34 ? 0.56 : j === 40 ? 0.29 : 0.1;
        c.beginPath();
        c.moveTo(radius((j - 1) / 48) * dx, depth((j - 1) / 48) + radius((j - 1) / 48) * dy);
      }
      const q = j / 48,
        rad = radius(q);
      c.lineTo(rad * dx, depth(q) + rad * dy);
    }
    c.stroke();
  }
  c.globalAlpha = 1;
  c.translate(0, d * 0.056);
  const size = d * 0.096;
  const aura = c.createRadialGradient(0, 0, size * 0.95, 0, 0, size * 1.82);
  const light = 0.35 + 0.05 * Math.sin(t * 1.04) + pull * 0.32;
  aura.addColorStop(0, ink(light));
  aura.addColorStop(0.18, 'rgba(255,208,139,' + light * 0.44 + ')');
  aura.addColorStop(0.6, ink(0.028 + pull * 0.035));
  aura.addColorStop(1, ink(0));
  c.fillStyle = aura;
  c.fillRect(-size * 2, -size * 2, size * 4, size * 4);
  c.save();
  c.translate(0, size * 0.98);
  c.scale(1, 0.14);
  halo(c, 0, 0, size * 2.12, 0.61 + pull * 0.31);
  c.restore();
  c.lineWidth = Math.max(1.35, d * 0.003);
  circle(c, 0, 0, size, 'black', '#fff3da');
  c.restore();
}
