import * as THREE from 'three';
import { CAMERA, DISC_R, ILLUS_R, visibleHeightAtOrigin } from './constants';
import { createGridGeometry, createStars } from './blackhole';
import {
  GRID_FRAGMENT,
  GRID_VERTEX,
  HORIZON_FRAGMENT,
  HORIZON_VERTEX,
  STAR_FRAGMENT,
  STAR_VERTEX,
} from './shaders';
import { ThumbnailField, type ReleaseItem, type ThumbSource } from './thumbnailField';

export type ScenePerf = { fps: number; dpr: number };

/**
 * The procedural black hole + thumbnail field, rendered in one WebGL scene so
 * photographs that pass behind the singularity are occluded by its real depth.
 */
export class OrbitalScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private grid: THREE.LineSegments;
  private gridMat: THREE.ShaderMaterial;
  private stars: THREE.Points;
  private starMat: THREE.ShaderMaterial;
  private disc: THREE.Mesh;
  private horizon: THREE.Mesh;
  private horizonMat: THREE.ShaderMaterial;
  readonly field = new ThumbnailField();

  private raf = 0;
  private last = 0;
  private time = 0;
  private width = 1;
  private height = 1;
  private cssW = 1;
  private cssH = 1;
  private maxDpr = 2;

  private energy = 0;
  private energyTarget = 0;
  private pointerX = 0;
  private pointerY = 0;
  private targetPointerX = 0;
  private targetPointerY = 0;
  private pointerStrength = 1;
  private flash = 0;
  private ripples: THREE.Vector4[] = [new THREE.Vector4(-1, 0, 0, 0), new THREE.Vector4(-1, 0, 0, 0), new THREE.Vector4(-1, 0, 0, 0), new THREE.Vector4(-1, 0, 0, 0)];
  private rippleCursor = 0;

  private frameTimes: number[] = [];
  onPerf?: (perf: ScenePerf) => void;
  onRipple?: () => void;
  onAbsorbed?: () => void;
  onAllLanded?: () => void;
  onLand?: (id: string, folderId: string) => void;
  onUnavailable?: () => void;

  constructor(canvas: HTMLCanvasElement) {
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: true,
        premultipliedAlpha: true,
        powerPreference: 'high-performance',
      });
    } catch (err) {
      this.onUnavailable?.();
      throw err;
    }
    this.renderer = renderer;
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;

    this.camera = new THREE.PerspectiveCamera(CAMERA.fov, 1, 0.1, 60);
    this.camera.position.set(0, CAMERA.posY, CAMERA.posZ);
    this.camera.lookAt(0, CAMERA.lookY, 0);

    // --- Singularity: a billboarded perfect black disc ---------------------
    this.disc = new THREE.Mesh(
      new THREE.CircleGeometry(DISC_R, 96),
      new THREE.MeshBasicMaterial({ color: 0x000000, toneMapped: false }),
    );
    this.disc.renderOrder = 0;
    this.scene.add(this.disc);

    // --- Event horizon glow + ripples (billboarded plane) ------------------
    const half = DISC_R * 3.9;
    this.horizonMat = new THREE.ShaderMaterial({
      vertexShader: HORIZON_VERTEX,
      fragmentShader: HORIZON_FRAGMENT,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uEnergy: { value: 0 },
        uDiscR: { value: DISC_R },
        uHalf: { value: half },
        uFlash: { value: 0 },
        uRipples: { value: this.ripples },
      },
    });
    this.horizon = new THREE.Mesh(new THREE.PlaneGeometry(half * 2, half * 2), this.horizonMat);
    this.horizon.renderOrder = 2;
    this.horizon.frustumCulled = false;
    this.scene.add(this.horizon);

    // --- Spacetime wireframe ----------------------------------------------
    const mobile = typeof window !== 'undefined' && window.innerWidth < 768;
    const geo = createGridGeometry(mobile ? 28 : 38, mobile ? 15 : 18, mobile ? 96 : 144);
    this.gridMat = new THREE.ShaderMaterial({
      vertexShader: GRID_VERTEX,
      fragmentShader: GRID_FRAGMENT,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uColor: { value: new THREE.Color('#b99b6b') },
        uInnerColor: { value: new THREE.Color('#fff0d2') },
        uTime: { value: 0 },
        uEnergy: { value: 0 },
        uOpacity: { value: 0.95 },
      },
    });
    this.grid = new THREE.LineSegments(geo, this.gridMat);
    this.grid.renderOrder = 1;
    this.grid.frustumCulled = false;
    this.scene.add(this.grid);

    // --- Stars -------------------------------------------------------------
    const stars = createStars(mobile ? 220 : 380, mobile ? 5 : 8);
    this.starMat = new THREE.ShaderMaterial({
      vertexShader: STAR_VERTEX,
      fragmentShader: STAR_FRAGMENT,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: 1 },
        uOpacity: { value: 0.95 },
      },
    });
    this.stars = new THREE.Points(stars.geometry, this.starMat);
    this.stars.renderOrder = -10;
    this.stars.frustumCulled = false;
    this.scene.add(this.stars);

    // --- Thumbnails --------------------------------------------------------
    this.scene.add(this.field.mesh);
    this.field.setCallbacks({
      onRipple: () => {
        this.addRipple();
        this.onRipple?.();
      },
      onLand: (id, folderId) => this.onLand?.(id, folderId),
      onAbsorbed: () => this.onAbsorbed?.(),
      onAllLanded: () => this.onAllLanded?.(),
    });

    this.last = performance.now();
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
  }

  /** CSS-pixel dimensions of the gravitational illustration (for SVG overlay alignment). */
  getIllustrationDiameterPx(): number {
    return this.targetDiameter;
  }

  /** Target layout in CSS pixels: illustration centre and full illustration diameter. */
  setLayout(cx: number, cy: number, diameter: number): void {
    this.targetX = cx;
    this.targetY = cy;
    this.targetDiameter = Math.max(40, diameter);
    if (!this.layoutInit) {
      this.layoutInit = true;
      this.centerX = this.targetX;
      this.centerY = this.targetY;
      this.targetZoom = this.targetDiameter / this.naturalDiameter();
      this.zoom = this.targetZoom;
      // The constructor's resize() seeded a placeholder camera before any layout
      // existed — apply the real zoom + view offset immediately.
      this.applySize();
    }
  }

  /** Current layout (world origin screen position + illustration diameter). */
  getOverlayRect(): { cx: number; cy: number; diameter: number } {
    return {
      cx: this.centerX,
      cy: this.centerY,
      diameter: (this.naturalDiameter() * this.zoom),
    };
  }

  get zoomLevel(): number {
    return this.zoom;
  }

  private naturalDiameter(): number {
    return (2 * ILLUS_R * this.cssH) / visibleHeightAtOrigin();
  }

  private targetX = 0;
  private targetY = 0;
  private centerX = 0;
  private centerY = 0;
  private targetDiameter = 1;
  private zoom = 1;
  private targetZoom = 1;
  private layoutInit = false;
  private still = false;

  /** Freezes ambient motion (reduced-motion preference). */
  setStill(still: boolean): void {
    this.still = still;
  }

  resize(cssW: number, cssH: number, deviceDpr: number): void {
    this.cssW = Math.max(1, cssW);
    this.cssH = Math.max(1, cssH);
    this.maxDpr = Math.min(2, Math.max(1, deviceDpr));
    this.dpr = Math.min(this.maxDpr, 1.75);
    if (!this.layoutInit) {
      this.centerX = this.cssW / 2;
      this.centerY = this.cssH * 0.55;
      this.targetZoom = this.targetDiameter / Math.max(1, this.naturalDiameter());
      this.zoom = this.targetZoom;
    }
    this.applySize();
  }

  private dpr = 1;

  private applySize(): void {
    this.width = Math.round(this.cssW * this.dpr);
    this.height = Math.round(this.cssH * this.dpr);
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(this.width, this.height, false);
    this.camera.aspect = this.cssW / this.cssH;
    // Zoom + view offset place the illustration exactly where the layout asks.
    const safeZoom = Math.max(0.2, this.zoom);
    this.camera.zoom = safeZoom;
    this.camera.setViewOffset(this.cssW, this.cssH, this.cssW / 2 - this.centerX, this.cssH / 2 - this.centerY, this.cssW, this.cssH);
    this.camera.updateProjectionMatrix();
    this.starMat.uniforms.uPixelRatio.value = this.dpr;
    this.field.resize(this.cssH * safeZoom);
  }

  /** 0 = calm idle, 1 = absorbing / high energy. */
  setEnergy(level: number): void {
    this.energyTarget = Math.max(0, Math.min(1.3, level));
  }

  setPointer(nx: number, ny: number, active: boolean): void {
    this.targetPointerX = active ? nx : 0;
    this.targetPointerY = active ? ny : 0;
    this.pointerStrength = active ? 1 : 0;
  }

  addRipple(): void {
    const r = this.ripples[this.rippleCursor % this.ripples.length];
    r.x = 0;
    this.rippleCursor++;
    this.flash = Math.min(0.9, this.flash + 0.1);
  }

  loadThumbnails(items: ThumbSource[]): void {
    this.field.setItems(items, this.cssH);
  }

  startArrival(): void {
    this.field.beginArrival();
  }

  startAbsorb(durationMs: number): void {
    this.field.beginAbsorb(durationMs, this.time);
  }

  startRelease(items: ReleaseItem[]): void {
    this.field.release(items, (x, y) => this.toWorld(x, y));
  }

  fadeOutThumbnails(): void {
    this.field.fadeOut();
  }

  clearThumbnails(): void {
    this.field.clear();
  }

  /** Projects a canvas-relative CSS pixel onto the z = 0 world plane. */
  toWorld(xPx: number, yPx: number): { x: number; y: number; z: number } {
    const ndc = new THREE.Vector3((xPx / this.cssW) * 2 - 1, -(yPx / this.cssH) * 2 + 1, 0.5);
    ndc.unproject(this.camera);
    const dir = ndc.sub(this.camera.position).normalize();
    const t = -this.camera.position.z / dir.z;
    return {
      x: this.camera.position.x + dir.x * t,
      y: this.camera.position.y + dir.y * t,
      z: 0,
    };
  }

  private loop(now: number): void {
    if (this.renderer.getContext().isContextLost()) {
      this.raf = requestAnimationFrame(this.loop);
      return;
    }
    const rawDt = (now - this.last) / 1000;
    this.last = now;
    const dt = this.still ? 0 : Math.min(0.05, Math.max(0, rawDt));
    this.time += dt;

    // Animate the illustration between layout targets (landing → workspace).
    // Exponential damping is frame-rate independent and never overshoots.
    const layoutK = this.still ? 1 : 1 - Math.exp(-dt * 5.2);
    this.centerX += (this.targetX - this.centerX) * layoutK;
    this.centerY += (this.targetY - this.centerY) * layoutK;
    const natural = Math.max(1, this.naturalDiameter());
    this.targetZoom = this.targetDiameter / natural;
    const prevZoom = this.zoom;
    const prevCenterX = this.centerX;
    const prevCenterY = this.centerY;
    this.zoom += (this.targetZoom - this.zoom) * layoutK;
    if (Math.abs(this.centerX - this.targetX) < 0.05) this.centerX = this.targetX;
    if (Math.abs(this.centerY - this.targetY) < 0.05) this.centerY = this.targetY;
    if (Math.abs(this.zoom - this.targetZoom) < 0.0005) this.zoom = this.targetZoom;
    // The view offset depends on the centre as well as the zoom, so re-apply the
    // camera projection whenever any part of the layout moved.
    if (this.zoom !== prevZoom || this.centerX !== prevCenterX || this.centerY !== prevCenterY) this.applySize();

    // Energy easing
    this.energy += (this.energyTarget - this.energy) * Math.min(1, dt * 3.2);

    // Pointer parallax (damped)
    const px = this.still ? 0 : this.pointerX;
    const py = this.still ? 0 : this.pointerY;
    this.pointerX += (this.targetPointerX * this.pointerStrength - this.pointerX) * Math.min(1, dt * 3.4 || 1);
    this.pointerY += (this.targetPointerY * this.pointerStrength - this.pointerY) * Math.min(1, dt * 3.4 || 1);
    // Max camera tilt ≈ 2.4°
    this.camera.position.x = px * 0.14;
    this.camera.position.y = CAMERA.posY + py * 0.09;
    this.camera.position.z = CAMERA.posZ;
    this.camera.lookAt(px * 0.035, CAMERA.lookY, 0);
    this.camera.updateMatrixWorld();

    // Billboard the singularity and its glow so the disc is a perfect circle.
    this.disc.quaternion.copy(this.camera.quaternion);
    this.horizon.quaternion.copy(this.camera.quaternion);
    void this.width;
    void this.height;

    this.flash *= Math.exp(-dt * 4.5);
    for (const r of this.ripples) {
      if (r.x >= 0) {
        r.x += dt;
        if (r.x > 1.75) r.x = -1;
      }
    }

    this.gridMat.uniforms.uTime.value = this.time;
    this.gridMat.uniforms.uEnergy.value = this.energy;
    this.horizonMat.uniforms.uTime.value = this.time;
    this.horizonMat.uniforms.uEnergy.value = this.energy;
    this.horizonMat.uniforms.uFlash.value = this.flash;
    this.starMat.uniforms.uTime.value = this.time;

    this.field.update(dt, this.time);

    this.renderer.render(this.scene, this.camera);

    // Adaptive resolution: sample frame time while something is animating.
    if (rawDt > 0 && rawDt < 0.25) {
      this.frameTimes.push(rawDt);
      if (this.frameTimes.length >= 75) {
        const avg = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length;
        this.frameTimes = [];
        this.onPerf?.({ fps: 1 / avg, dpr: this.dpr });
        if (avg > 0.026 && this.dpr > 1.05) {
          this.dpr = Math.max(1, this.dpr - 0.3);
          this.applySize();
        } else if (avg < 0.0145 && this.dpr < this.maxDpr - 0.05) {
          this.dpr = Math.min(this.maxDpr, this.dpr + 0.25);
          this.applySize();
        }
      }
    }

    this.raf = requestAnimationFrame(this.loop);
  }

  dispose(): void {
    cancelAnimationFrame(this.raf);
    this.field.dispose();
    this.grid.geometry.dispose();
    this.gridMat.dispose();
    this.stars.geometry.dispose();
    this.starMat.dispose();
    this.disc.geometry.dispose();
    (this.disc.material as THREE.Material).dispose();
    this.horizon.geometry.dispose();
    this.horizonMat.dispose();
    this.renderer.dispose();
  }
}
