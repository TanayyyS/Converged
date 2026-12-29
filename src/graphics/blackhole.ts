import * as THREE from 'three';
import { DISC_R, FUNNEL_D, GRID_INNER, GRID_R, funnelDepth } from './constants';

/** Deterministic PRNG (mulberry32) so the star field is identical every load. */
function seeded(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

const smoothstep = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Spacetime wireframe: concentric rings + radial spokes following the funnel
 * depth function. Alpha is baked per vertex: brightest at the horizon, fading
 * into the dark at the rim, exactly like a plotted gravity well.
 */
export function createGridGeometry(spokes = 36, rings = 16, segments = 128): THREE.BufferGeometry {
  const positions: number[] = [];
  const alphas: number[] = [];

  const radiusAt = (i: number) => GRID_INNER * Math.pow(GRID_R / GRID_INNER, i / (rings - 1));
  const ringAlpha = (r: number, i: number) => {
    const t = smoothstep(GRID_INNER, GRID_R, r);
    const base = 0.5 * Math.pow(1 - t, 1.25) + 0.05;
    return base * (i < 3 ? 1.25 : 1);
  };

  // Concentric rings (sampled in 3D so the funnel curve is smooth).
  for (let i = 0; i < rings; i++) {
    const r = radiusAt(i);
    const y = funnelDepth(r);
    const a = ringAlpha(r, i);
    for (let s = 0; s < segments; s++) {
      const t0 = (s / segments) * Math.PI * 2;
      const t1 = ((s + 1) / segments) * Math.PI * 2;
      if (i === 0 || i === rings - 1) {
        // outer and inner rings are slightly brighter
      }
      positions.push(Math.cos(t0) * r, y, Math.sin(t0) * r, Math.cos(t1) * r, y, Math.sin(t1) * r);
      alphas.push(a, a);
    }
  }

  // Radial spokes (geometric radial steps keep curvature near the funnel throat).
  const steps = 44;
  for (let k = 0; k < spokes; k++) {
    const theta = (k / spokes) * Math.PI * 2 + 0.04;
    for (let s = 0; s < steps; s++) {
      const r0 = radiusAt((s / steps) * (rings - 1));
      const r1 = radiusAt(((s + 1) / steps) * (rings - 1));
      const a0 = (0.42 * Math.pow(1 - smoothstep(GRID_INNER, GRID_R, r0), 1.2) + 0.035) * 0.9;
      const a1 = (0.42 * Math.pow(1 - smoothstep(GRID_INNER, GRID_R, r1), 1.2) + 0.035) * 0.9;
      positions.push(Math.cos(theta) * r0, funnelDepth(r0), Math.sin(theta) * r0);
      positions.push(Math.cos(theta) * r1, funnelDepth(r1), Math.sin(theta) * r1);
      alphas.push(a0, a1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('aAlpha', new THREE.Float32BufferAttribute(alphas, 1));
  void FUNNEL_D;
  return geo;
}

export type StarGeometryInfo = { geometry: THREE.BufferGeometry; count: number };

/** Procedural star field behind the black hole, with a few cross-shaped highlights. */
export function createStars(background = 360, crosses = 8): StarGeometryInfo {
  const rand = seeded(0x0b17);
  const positions: number[] = [];
  const sizes: number[] = [];
  const phases: number[] = [];
  const twinkles: number[] = [];
  const crossFlags: number[] = [];
  const colors: number[] = [];

  const palette = [
    [1.0, 0.953, 0.851], // warm ivory
    [0.909, 0.788, 0.557], // champagne
    [0.78, 0.8, 0.92], // cool blue-white
    [0.93, 0.91, 0.88],
  ];

  const push = (x: number, y: number, z: number, size: number, isCross: boolean, bright: number) => {
    positions.push(x, y, z);
    sizes.push(size);
    phases.push(rand() * Math.PI * 2);
    // twinkle angular frequency: period 3–9 s
    twinkles.push((Math.PI * 2) / (3 + rand() * 6));
    crossFlags.push(isCross ? 1 : 0);
    const c = palette[Math.floor(rand() * palette.length)];
    colors.push(c[0] * bright, c[1] * bright, c[2] * bright);
  };

  for (let i = 0; i < background; i++) {
    const x = (rand() * 2 - 1) * 8.5;
    const y = (rand() * 2 - 1) * 4.8;
    const z = -2.4 - rand() * 6.5;
    // Denser far away from the hole, sparse near the centre.
    const dist = Math.hypot(x, y);
    if (dist < 0.9 && rand() < 0.6) continue;
    const mag = Math.pow(rand(), 2.2);
    push(x, y, z, 1.1 + mag * 2.6, false, 0.35 + mag * 0.65);
  }
  for (let i = 0; i < crosses; i++) {
    const angle = rand() * Math.PI * 2;
    const radius = 1.4 + rand() * 1.7;
    const x = Math.cos(angle) * radius * 1.5;
    const y = Math.sin(angle) * radius * 0.8;
    push(x, y, -3.2 - rand() * 3, 9 + rand() * 8, true, 0.85);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('aSize', new THREE.Float32BufferAttribute(sizes, 1));
  geo.setAttribute('aPhase', new THREE.Float32BufferAttribute(phases, 1));
  geo.setAttribute('aTwinkle', new THREE.Float32BufferAttribute(twinkles, 1));
  geo.setAttribute('aCross', new THREE.Float32BufferAttribute(crossFlags, 1));
  geo.setAttribute('aColor', new THREE.Float32BufferAttribute(colors, 3));
  return { geometry: geo, count: sizes.length };
}

export { DISC_R, GRID_INNER, GRID_R };
