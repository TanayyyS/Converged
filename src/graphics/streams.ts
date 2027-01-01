// World units are shadow diameters. Looking down the disc normal, positive
// azimuth runs from the right limb towards the observer.
export const tau = Math.PI * 2;
export const period = 32;
export const orbitRadius = 0.85;
export function viewpoint(seconds: number) {
  const yaw = (seconds * tau) / period;
  const elevation = 0.184 + 0.103 * Math.sin(yaw);
  return {
    yaw,
    sin: Math.sin(elevation),
    cos: Math.cos(elevation),
    bank: 0.112 + 0.069 * Math.sin(yaw * 2),
    right: Math.cos(yaw),
    forward: Math.sin(yaw),
  };
}
export type View = ReturnType<typeof viewpoint>;
export type Polar = { angle: number; radius: number; dip?: number };

// The same camera and bent rays serve the material mesh and the photographs.
// Each world-space streamline has a different eccentricity and vertical warp.
export function project({ angle, radius, dip = 0 }: Polar, view: View, secondary = false) {
  const a = angle + view.yaw;
  const outer = Math.max(0, radius - 0.45);
  const warp = Math.sin(2 * a + 0.3 + outer * 2);
  const r = radius * (1 + outer * (0.146 * warp + 0.076 * Math.cos(a)));
  const wx = r * Math.cos(a),
    wz = r * Math.sin(a);
  const right = wx * view.right + wz * view.forward;
  const depth = wz * view.right - wx * view.forward;
  const height = r * (0.018 * Math.sin(a) + 0.022 * Math.sin(2 * a) + outer * 0.057 * Math.cos(3 * a + 0.3)) - dip;
  const z = depth * view.cos + height * view.sin;
  const perspective = 4.9 / (4.9 - z);
  const x = right * perspective;
  const near = Math.sin(angle);
  const strength = Math.min(1, radius / 0.45);
  const y = ((depth * view.sin - height * view.cos) * perspective) / (1 + outer * 0.83) + (x * view.bank) / (1 + outer);
  // A grazing ray sees the back surface lifted over the shadow. Its
  // secondary image wraps underneath, attenuated at the turning points.
  const far = Math.max(0, -near);
  const bend = far ** 1.04 * strength * (0.429 + 0.128 * outer + y * 0.78);
  const offset = strength * (0.043 - 0.052 * outer);
  if (secondary)
    return { x: x * 1.065, y: y * 0.34 + Math.pow(far, 0.94) * strength * (0.551 + outer * 0.88) - offset * 0.4, z };
  // Foreshorten the receding wing as it folds over the far limb.
  const lensedX = x * (1 - (0.79 * outer * far) / Math.sqrt(0.19 + 0.81 * far));
  return { x: lensedX, y: y - offset - bend, z };
}

// The feeding stream ends at the outer orbit with continuous radial and
// angular velocity. It is drawn as a separate ridge by the same mesh builder.
export function feed(t: number, speed: number): Polar {
  const h = 0.18 / 0.6;
  const endRate = -orbitRadius * 1.08 * 0.35 * h;
  const v = 1 - t;
  return {
    radius: orbitRadius + 0.31 * v * v * (1 + 0.56 * t) - endRate * t * t * v,
    angle: Math.PI - 0.36 + 0.36 * v * v * (1 + 2 * t) + speed * h * t * t * v,
  };
}

export const radialBands = [
  // [orbital radius, half width, peak density]
  [0.465, 0.015, 0.66],
  [0.48, 0.034, 0.8],
  [0.506, 0.009, 0.56],
  [0.524, 0.027, 0.35],
  [0.582, 0.006, 0.57],
  [0.599, 0.017, 0.57],
  [0.632, 0.012, 0.22],
  [0.68, 0.05, 0.24],
  [0.756, 0.015, 0.22],
  [0.803, 0.038, 0.33],
  [0.856, 0.01, 0.21],
  [0.96, 0.052, 0.13],
  [1.08, 0.017, 0.13],
  [1.15, 0.12, 0.08],
];
const steps = 960;
const speeds = Array.from({ length: steps + 1 }, (_, i) => {
  const s = i / steps;
  return Math.min(3.2, Math.exp(1.62 * (0.35 * s + 0.65 * s * s)));
});
const angles = [0];
for (let i = 1; i <= steps; i++) angles.push(angles[i - 1] + (speeds[i - 1] + speeds[i]) / (2 * steps));
const rate = (tau * 1.25) / angles[steps];
export const launchRate = rate;
function orbit(s: number): Polar {
  const f = s * steps,
    i = Math.min(steps - 1, Math.floor(f));
  const integral = angles[i] + (angles[i + 1] - angles[i]) * (f - i);
  return { angle: Math.PI - 0.36 - rate * integral, radius: orbitRadius * Math.exp(-1.08 * (0.35 * s + 0.65 * s * s)) };
}
const end = orbit(1);
export function localFlight(u: number): Polar {
  if (u < 0.18) return feed(u / 0.18, rate);
  if (u < 0.78) return orbit((u - 0.18) / 0.6);
  // Hermite continuation of the polar velocity. The radius reaches zero
  // exactly as the print crosses the centre, with no angular discontinuity.
  const t = (u - 0.78) / 0.22,
    k = 0.22 / 0.6;
  return {
    radius: end.radius * (1 - t) * (1 + t * (1 - 1.08 * 1.65 * k)),
    angle: end.angle - (rate * speeds[steps] * k * t) / (1 + 2.1 * t),
    dip: 0.044 * Math.sin(Math.PI * t) ** 2,
  };
}
