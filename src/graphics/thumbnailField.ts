import * as THREE from 'three';
import { DISC_R, ORBIT_R_MIN, funnelDepth, visibleHeightAtOrigin } from './constants';
import { THUMB_FRAGMENT, THUMB_VERTEX } from './shaders';

/**
 * Gravitational thumbnail field.
 *
 * Every animated photograph is one instance of a single instanced quad whose
 * texture lives in a shared 128 px tile atlas. That keeps the whole sort to one
 * draw call regardless of how many thumbnails are on screen.
 *
 * A particle's journey is a small state machine:
 *   arriving → orbiting → absorbing → absorbed → emerge → flying → landed
 * Each frame only reads/writes typed arrays and integrates angular motion, so
 * it stays cheap at 144 simultaneous photographs.
 */

export type ThumbSource = { id: string; bitmap: ImageBitmap };

type Mode = 'hidden' | 'arriving' | 'orbiting' | 'absorbing' | 'absorbed' | 'emerge' | 'flying' | 'landed';

export type ReleaseItem = { id: string; folderId: string; x: number; y: number; delay?: number };
type XYZ = { x: number; y: number; z: number };

type Particle = {
  id: string;
  atlas: number;
  mode: Mode;
  t: number;
  /** arrival */
  delay: number;
  aDur: number;
  aStartR: number;
  aStartTheta: number;
  aSpin: number;
  aRot: number;
  /** orbital parameters (varied per photograph) */
  theta: number;
  rStart: number;
  dur: number;
  omegaK: number;
  maxOmega: number;
  minOmega: number;
  ecc: number;
  eccPhase: number;
  incl: number;
  yOff: number;
  sizePx: number;
  rot0: number;
  rotSpeed: number;
  /** instantaneous state */
  r: number;
  x: number;
  y: number;
  z: number;
  scalePx: number;
  rot: number;
  opacity: number;
  absorbMix: number;
  blur: number;
  highlight: number;
  rippleFired: boolean;
  /** release */
  relDelay: number;
  relTheta: number;
  relEmerged: boolean;
  relP0: XYZ;
  relC1: XYZ;
  relC2: XYZ;
  relP3: XYZ;
  relFlyDur: number;
  relEmergeDur: number;
  relTargetPx: number;
  folderId: string | null;
};

export type FieldCallbacks = {
  onRipple?: () => void;
  onLand?: (id: string, folderId: string) => void;
  onAbsorbed?: () => void;
  onAllLanded?: () => void;
};

const TILE = 128;
const COLS = 12;
const ROWS = 12;
/** Maximum simultaneously animated photographs (atlas capacity). */
export const ATLAS_CAPACITY = COLS * ROWS;

export class ThumbnailField {
  readonly mesh: THREE.Mesh;
  private geometry: THREE.InstancedBufferGeometry;
  private material: THREE.ShaderMaterial;
  private atlasTexture: THREE.CanvasTexture | null = null;
  private particles: Particle[] = [];
  private byId = new Map<string, Particle>();
  private offsetAttr: THREE.InstancedBufferAttribute | null = null;
  private paramsAttr: THREE.InstancedBufferAttribute | null = null;
  private fxAttr: THREE.InstancedBufferAttribute | null = null;

  private absorbEndAt = 0;
  private absorbing = false;
  private releasing = false;
  private landedCount = 0;
  private releaseCount = 0;
  private callbacks: FieldCallbacks = {};
  private lastRippleAt = 0;
  private worldPerPx = 0.004;
  private rand: () => number = makeRand(0x7c3a1);
  private tmp: XYZ = { x: 0, y: 0, z: 0 };

  constructor() {
    this.geometry = new THREE.InstancedBufferGeometry();
    this.geometry.instanceCount = 0;
    this.material = new THREE.ShaderMaterial({
      vertexShader: THUMB_VERTEX,
      fragmentShader: THUMB_FRAGMENT,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      uniforms: {
        uAtlas: { value: null },
        uAtlasGrid: { value: new THREE.Vector2(COLS, ROWS) },
        uTime: { value: 0 },
      },
    });
    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.mesh.visible = false;
  }

  get count(): number {
    return this.particles.length;
  }

  setCallbacks(callbacks: FieldCallbacks): void {
    this.callbacks = callbacks;
  }

  /** Builds the atlas and particles from real thumbnails (call before arrival). */
  setItems(items: ThumbSource[], canvasHeight: number): void {
    this.clear();
    this.worldPerPx = visibleHeightAtOrigin() / Math.max(1, canvasHeight);

    const used = items.slice(0, ATLAS_CAPACITY);
    if (used.length === 0) return;

    const canvas = document.createElement('canvas');
    canvas.width = COLS * TILE;
    canvas.height = ROWS * TILE;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#0b0b0e';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    used.forEach((item, i) => {
      const col = i % COLS;
      const row = Math.floor(i / COLS);
      const sx = col * TILE;
      const sy = row * TILE;
      const bmp = item.bitmap;
      const scale = Math.max(TILE / bmp.width, TILE / bmp.height);
      const dw = bmp.width * scale;
      const dh = bmp.height * scale;
      ctx.save();
      ctx.beginPath();
      ctx.rect(sx, sy, TILE, TILE);
      ctx.clip();
      ctx.drawImage(bmp, sx + (TILE - dw) / 2, sy + (TILE - dh) / 2, dw, dh);
      ctx.restore();
    });

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.generateMipmaps = false;
    texture.needsUpdate = true;
    this.atlasTexture = texture;
    this.material.uniforms.uAtlas.value = texture;

    const n = used.length;
    const offsets = new Float32Array(n * 3);
    const params = new Float32Array(n * 4);
    const fx = new Float32Array(n * 4);
    const mobile = typeof window !== 'undefined' && window.innerWidth < 768;
    const order = shuffled(n, this.rand);

    this.particles = used.map((item, i) => {
      const sizePx = mobile ? 24 + this.rand() * 14 : 30 + this.rand() * 28;
      const rStart = 0.86 + this.rand() * 0.42;
      const p: Particle = {
        id: item.id,
        atlas: i,
        mode: 'hidden',
        t: 0,
        delay: 0,
        aDur: 0.8 + this.rand() * 0.35,
        aStartR: 2.5 + this.rand() * 1.1,
        aStartTheta: this.rand() * Math.PI * 2,
        aSpin: 0.55 + this.rand() * 0.9,
        aRot: (this.rand() * 2 - 1) * 1.6,
        theta: 0,
        rStart,
        dur: 2.2 + this.rand() * 1.2,
        omegaK: 0.62 + this.rand() * 0.22,
        maxOmega: 3.4 + this.rand() * 0.9,
        minOmega: 0.32,
        ecc: this.rand() * 0.12,
        eccPhase: this.rand() * Math.PI * 2,
        incl: (this.rand() * 2 - 1) * 0.22,
        yOff: (this.rand() * 2 - 1) * 0.07,
        sizePx,
        rot0: (this.rand() * 2 - 1) * 0.5,
        rotSpeed: (this.rand() * 2 - 1) * 0.35,
        r: rStart,
        x: 0,
        y: 0,
        z: 0,
        scalePx: sizePx,
        rot: 0,
        opacity: 0,
        absorbMix: 0,
        blur: 0,
        highlight: 0,
        rippleFired: false,
        relDelay: 0,
        relTheta: 0,
        relEmerged: false,
        relP0: { x: 0, y: 0, z: 0 },
        relC1: { x: 0, y: 0, z: 0 },
        relC2: { x: 0, y: 0, z: 0 },
        relP3: { x: 0, y: 0, z: 0 },
        relFlyDur: 1.0,
        relEmergeDur: 0.5,
        relTargetPx: 28,
        folderId: null,
      };
      p.delay = (order[i] / Math.max(1, n)) * 0.85 + this.rand() * 0.22;
      return p;
    });
    this.byId = new Map(this.particles.map((p) => [p.id, p]));

    const geo = new THREE.InstancedBufferGeometry();
    const base = new THREE.PlaneGeometry(1, 1);
    geo.index = base.index;
    geo.setAttribute('position', base.getAttribute('position'));
    geo.setAttribute('uv', base.getAttribute('uv'));
    this.offsetAttr = new THREE.InstancedBufferAttribute(offsets, 3).setUsage(THREE.DynamicDrawUsage);
    this.paramsAttr = new THREE.InstancedBufferAttribute(params, 4).setUsage(THREE.DynamicDrawUsage);
    this.fxAttr = new THREE.InstancedBufferAttribute(fx, 4).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aOffset', this.offsetAttr);
    geo.setAttribute('aParams', this.paramsAttr);
    geo.setAttribute('aFx', this.fxAttr);
    geo.instanceCount = n;
    this.mesh.geometry = geo;
    this.geometry = geo;
    this.mesh.visible = true;
    base.dispose();
    this.flush();
  }

  resize(canvasHeight: number): void {
    this.worldPerPx = visibleHeightAtOrigin() / Math.max(1, canvasHeight);
  }

  /** Phase 02/03: thumbnails arrive from the frame edges and fall into orbit. */
  beginArrival(): void {
    this.releasing = false;
    this.absorbing = false;
    for (const p of this.particles) {
      p.mode = 'arriving';
      p.t = 0;
      p.theta = p.aStartTheta + 0.6 + this.rand() * 1.2;
      p.r = p.aStartR;
      p.opacity = 0;
      p.absorbMix = 0;
      p.blur = 0;
      p.highlight = 0;
      p.rippleFired = false;
      p.rot = p.rot0 + p.aRot;
      p.scalePx = p.sizePx;
      p.relEmerged = false;
    }
  }

  /** Phase 04: every visible thumbnail finishes its spiral into the horizon. */
  beginAbsorb(durationMs: number, now: number): void {
    this.absorbing = true;
    this.absorbEndAt = now + durationMs / 1000;
    for (const p of this.particles) {
      if (p.mode === 'arriving' || p.mode === 'orbiting') {
        p.mode = 'absorbing';
        p.t = 0;
      }
    }
  }

  /** Phase 06: photographs re-emerge and are delivered to real folders. */
  release(items: ReleaseItem[], toWorld: (xPx: number, yPx: number) => XYZ): void {
    this.absorbing = false;
    this.releasing = true;
    this.landedCount = 0;

    // Round-robin across folders so destinations are interleaved, not bulked.
    const byFolder = new Map<string, ReleaseItem[]>();
    for (const it of items) {
      const list = byFolder.get(it.folderId);
      if (list) list.push(it);
      else byFolder.set(it.folderId, [it]);
    }
    const queues = [...byFolder.values()];
    const ordered: ReleaseItem[] = [];
    let qi = 0;
    while (ordered.length < items.length) {
      const q = queues[qi % queues.length];
      const next = q.shift();
      if (next) ordered.push(next);
      qi++;
      if (queues.every((x) => x.length === 0)) break;
    }

    const n = ordered.length;
    this.releaseCount = n;
    const step = n > 0 ? Math.min(0.028, 1.75 / n) : 0;
    const flyBase = n > 90 ? 0.8 : 0.98;
    const mobile = typeof window !== 'undefined' && window.innerWidth < 768;

    ordered.forEach((item, idx) => {
      const p = this.byId.get(item.id);
      if (!p) return;
      const flyDur = flyBase + this.rand() * 0.22;
      const emergeDur = 0.44 + this.rand() * 0.1;
      p.folderId = item.folderId;
      p.relDelay = item.delay !== undefined ? item.delay : idx * step + this.rand() * 0.025;
      p.relEmergeDur = emergeDur;
      p.relFlyDur = flyDur;
      p.relTheta = p.theta;
      p.relEmerged = false;
      p.relP0 = { x: 0, y: 0, z: 0 };
      p.relP3 = toWorld(item.x, item.y);
      p.relTargetPx = mobile ? 22 : 28;
      p.t = -p.relDelay; // negative time = waiting its turn
      p.mode = 'emerge';
      p.opacity = 0;
      p.highlight = 0;
      p.blur = 0;
      p.rippleFired = false;
      p.r = DISC_R * 1.04;
      p.rStart = p.r;
    });
  }

  /** Cancels everything gracefully (used by cancel / new session). */
  fadeOut(): void {
    this.absorbing = false;
    this.releasing = false;
    for (const p of this.particles) {
      if (p.mode !== 'landed' && p.mode !== 'hidden' && p.mode !== 'absorbed') {
        p.mode = 'absorbing';
        p.t = 0.5;
        p.rippleFired = true;
      }
    }
  }

  clear(): void {
    this.particles = [];
    this.byId.clear();
    this.mesh.visible = false;
    this.geometry.instanceCount = 0;
    if (this.atlasTexture) {
      this.atlasTexture.dispose();
      this.atlasTexture = null;
    }
    this.material.uniforms.uAtlas.value = null;
    this.releasing = false;
    this.absorbing = false;
  }

  private orbitPosition(p: Particle, r: number, theta: number, out: XYZ): void {
    const rr = r * (1 + p.ecc * Math.cos(theta - p.eccPhase));
    out.x = Math.cos(theta) * rr;
    out.z = Math.sin(theta) * rr * Math.cos(p.incl);
    out.y = funnelDepth(Math.max(rr, 0.2)) + p.yOff + rr * Math.sin(theta) * Math.sin(p.incl) * 0.35;
  }

  update(dt: number, time: number): void {
    this.material.uniforms.uTime.value = time;
    if (this.particles.length === 0) return;

    const step = Math.min(dt, 0.05);
    let ripplesFired = 0;

    for (const p of this.particles) {
      switch (p.mode) {
        case 'hidden':
        case 'absorbed':
        case 'landed':
          continue;

        case 'arriving': {
          p.t += step;
          if (p.t < p.delay) {
            p.opacity = 0;
            continue;
          }
          const u = Math.min(1, (p.t - p.delay) / p.aDur);
          const ease = 1 - Math.pow(1 - u, 3);
          const r = p.aStartR + (p.rStart - p.aStartR) * ease;
          const theta = p.aStartTheta + p.aSpin * ease * 1.4;
          this.orbitPosition(p, r, theta, this.tmp);
          p.x = this.tmp.x;
          p.y = this.tmp.y + (1 - ease) * 0.55;
          p.z = this.tmp.z;
          p.r = r;
          p.theta = theta;
          p.opacity = Math.min(1, u * 4.5);
          p.rot = p.rot0 + p.aRot * (1 - ease);
          p.scalePx = p.sizePx * (0.72 + 0.28 * ease);
          p.absorbMix = 0;
          p.blur = Math.min(0.5, (1 - ease) * 0.45);
          if (u >= 1) {
            p.mode = 'orbiting';
            p.t = 0;
            p.blur = 0;
          }
          break;
        }

        case 'orbiting': {
          p.t += step;
          const u = Math.min(1, p.t / p.dur);
          const r = ORBIT_R_MIN + (p.rStart - ORBIT_R_MIN) * Math.pow(1 - u, 2.3);
          // Gravitational angular velocity: ω ∝ k / (r + ε)^1.5, clamped.
          const omega = Math.min(p.maxOmega, Math.max(p.minOmega, p.omegaK / Math.pow(r + 0.05, 1.5)));
          p.theta += omega * step;
          this.orbitPosition(p, r, p.theta, this.tmp);
          p.x = this.tmp.x;
          p.y = this.tmp.y;
          p.z = this.tmp.z;
          p.r = r;
          p.opacity = 1;
          p.rot = p.rot0 + p.rotSpeed * time + Math.sin(p.theta) * 0.28;
          p.scalePx = p.sizePx * (1 - 0.18 * u);
          p.absorbMix = 0;
          p.blur = 0;
          p.highlight = 0;
          break;
        }

        case 'absorbing': {
          p.t += step;
          const u = Math.min(1, p.t / 0.72);
          const r = Math.max(0.08, ORBIT_R_MIN * (1 - 0.55 * u));
          const omega = Math.min(p.maxOmega * 1.4, p.omegaK / Math.pow(r + 0.05, 1.5)) * 1.45;
          p.theta += omega * step;
          this.orbitPosition(p, r, p.theta, this.tmp);
          const pull = u * u;
          p.x = this.tmp.x * (1 - pull);
          p.y = this.tmp.y * (1 - pull) - 0.02 * pull;
          p.z = this.tmp.z * (1 - pull);
          p.r = r;
          p.opacity = 1 - smooth(0.42, 1, u);
          p.scalePx = p.sizePx * (0.82 * (1 - 0.72 * pull));
          p.rot = p.rot0 + p.rotSpeed * time + u * 2.6;
          p.absorbMix = smooth(0, 0.85, u);
          p.blur = smooth(0.2, 0.95, u) * 0.95;
          p.highlight = smooth(0.72, 0.9, u) * (1 - smooth(0.9, 1, u));
          if (u >= 0.8 && !p.rippleFired) {
            p.rippleFired = true;
            if (ripplesFired < 2 && time - this.lastRippleAt > 0.07) {
              ripplesFired++;
              this.lastRippleAt = time;
              this.callbacks.onRipple?.();
            }
          }
          if (u >= 1) {
            p.mode = 'absorbed';
            p.opacity = 0;
          }
          break;
        }

        case 'emerge':
        case 'flying': {
          p.t += step;
          if (p.t < 0) {
            p.opacity = 0;
            continue;
          }
          if (!p.relEmerged) {
            // Outward spiral: reverse angular direction, radius grows.
            const e = Math.min(1, p.t / p.relEmergeDur);
            const ease = 1 - Math.pow(1 - e, 2.6);
            const r = p.rStart + (0.92 - p.rStart) * ease;
            const theta = p.relTheta - 1.25 * ease;
            this.orbitPosition(p, r, theta, this.tmp);
            p.x = this.tmp.x;
            p.y = this.tmp.y + (1 - ease) * 0.12;
            p.z = this.tmp.z;
            p.opacity = smooth(0, 0.25, e);
            p.scalePx = p.relTargetPx * (0.42 + 0.78 * ease);
            p.rot = p.rot0 + p.aRot * (1 - ease) - 0.6 * (1 - ease);
            p.absorbMix = (1 - ease) * 0.75;
            p.blur = (1 - ease) * 0.35;
            p.highlight = 0;
            if (e >= 1) {
              // Hand over to a cubic Bézier that inherits the orbital tangent.
              const tangentX = -Math.sin(theta) * r;
              const tangentZ = Math.cos(theta) * r * Math.cos(p.incl);
              const tl = Math.hypot(tangentX, tangentZ) || 1;
              const nx = tangentX / tl;
              const nz = tangentZ / tl;
              const dx = p.relP3.x - this.tmp.x;
              const dy = p.relP3.y - this.tmp.y;
              const dz = p.relP3.z - this.tmp.z;
              const dist = Math.hypot(dx, dy, dz) || 0.001;
              p.relP0 = { x: this.tmp.x, y: this.tmp.y, z: this.tmp.z };
              p.relC1 = {
                x: this.tmp.x + nx * dist * 0.36,
                y: this.tmp.y + 0.1 * dist,
                z: this.tmp.z + nz * dist * 0.36,
              };
              p.relC2 = {
                x: p.relP3.x - dx * 0.24 + nx * dist * 0.05,
                y: p.relP3.y + 0.12 * dist,
                z: p.relP3.z + 0.35,
              };
              p.relEmerged = true;
              p.t = 0;
              p.mode = 'flying';
              p.x = p.relP0.x;
              p.y = p.relP0.y;
              p.z = p.relP0.z;
              p.opacity = 1;
              p.rot = p.rot0 * 0.5;
              p.absorbMix = 0;
              p.blur = 0.15;
            }
          } else {
            const v = Math.min(1, p.t / p.relFlyDur);
            const e = v < 0.5 ? 4 * v * v * v : 1 - Math.pow(-2 * v + 2, 3) / 2;
            const mt = 1 - e;
            p.x =
              mt * mt * mt * p.relP0.x + 3 * mt * mt * e * p.relC1.x + 3 * mt * e * e * p.relC2.x + e * e * e * p.relP3.x;
            p.y =
              mt * mt * mt * p.relP0.y + 3 * mt * mt * e * p.relC1.y + 3 * mt * e * e * p.relC2.y + e * e * e * p.relP3.y;
            p.z =
              mt * mt * mt * p.relP0.z + 3 * mt * mt * e * p.relC1.z + 3 * mt * e * e * p.relC2.z + e * e * e * p.relP3.z;
            p.opacity = 1 - smooth(0.86, 1, v);
            p.scalePx = p.relTargetPx * (1.0 - 0.35 * smooth(0.55, 1, v));
            p.rot = p.rot0 * 0.35 * (1 - e);
            p.absorbMix = 0;
            p.blur = (1 - e) * 0.18;
            p.highlight = smooth(0.55, 0.92, v) * 0.9;
            if (v >= 1) {
              p.mode = 'landed';
              p.opacity = 0;
              this.landedCount++;
              if (p.folderId) this.callbacks.onLand?.(p.id, p.folderId);
              if (this.releasing && this.landedCount >= this.releaseCount) {
                this.releasing = false;
                this.callbacks.onAllLanded?.();
              }
            }
          }
          break;
        }
      }
    }

    if (this.absorbing && time >= this.absorbEndAt) {
      this.absorbing = false;
      for (const p of this.particles) {
        if (p.mode !== 'landed' && p.mode !== 'hidden' && p.mode !== 'absorbed') {
          p.mode = 'absorbed';
          p.opacity = 0;
        }
      }
      this.callbacks.onAbsorbed?.();
    }

    this.flush();
  }

  private flush(): void {
    const n = this.particles.length;
    if (!this.offsetAttr || !this.paramsAttr || !this.fxAttr || n === 0) return;
    const off = this.offsetAttr.array as Float32Array;
    const par = this.paramsAttr.array as Float32Array;
    const fx = this.fxAttr.array as Float32Array;
    for (let i = 0; i < n; i++) {
      const p = this.particles[i];
      const visible = p.mode !== 'hidden' && p.mode !== 'absorbed' && p.mode !== 'landed' && p.opacity > 0.002;
      off[i * 3] = p.x;
      off[i * 3 + 1] = p.y;
      off[i * 3 + 2] = p.z;
      par[i * 4] = p.scalePx * this.worldPerPx;
      par[i * 4 + 1] = p.rot;
      par[i * 4 + 2] = visible ? p.opacity : 0;
      par[i * 4 + 3] = p.atlas;
      fx[i * 4] = p.absorbMix;
      fx[i * 4 + 1] = p.blur;
      fx[i * 4 + 2] = p.highlight;
      fx[i * 4 + 3] = 0;
    }
    this.offsetAttr.needsUpdate = true;
    this.paramsAttr.needsUpdate = true;
    this.fxAttr.needsUpdate = true;
  }

  dispose(): void {
    this.clear();
    this.geometry.dispose();
    this.material.dispose();
  }
}

function smooth(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function makeRand(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled(n: number, rand: () => number): number[] {
  const arr = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
