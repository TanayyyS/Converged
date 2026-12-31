import { buildReleaseSchedule } from '@/animation/releaseSchedule';
import { clamp } from '@/utilities/format';
import type { Folder, PhotoMeta } from '@/types/photo';
import type { Field } from './blackhole';

const tau = 2 * Math.PI;
const unit = (n: number) => clamp(n, 0, 1);
const ease = (n: number) => n * n * (3 - 2 * n);
type Sprite = { image: HTMLImageElement; x: number; y: number; z: number; size: number; turn: number; opacity: number };
type Point = { x: number; y: number };
type Node = { id: string; angle: number; radius: number; age: number; index: number; spin: number; capture: number };
export type Wave = ReturnType<typeof wave>;

function wave(folders: Folder[], cap: number) {
  const selected = folders.map((f) => ({ ...f, photoIds: f.photoIds.slice(0, cap) }));
  const shots = buildReleaseSchedule(selected, { windowMs: 600, maxStepMs: 135 }).slice(0, cap);
  return { folders, shots, duration: 0.84 + (shots.at(-1)?.delayMs ?? 0) / 1000 };
}
export function deliveries(folders: Folder[], mobile: boolean) {
  const columns = mobile ? 3 : 6;
  const subset = folders.filter((f) => f.photoIds.length).slice(0, columns * (mobile ? 5 : 3));
  const result = [];
  for (let i = 0; i < subset.length; i += columns) result.push(wave(subset.slice(i, i + columns), mobile ? 8 : 16));
  return result;
}

function bezier(a: number, b: number, c: number, d: number, t: number) {
  const v = 1 - t;
  return v * v * v * a + 3 * v * v * t * b + 3 * v * t * t * c + t * t * t * d;
}

export class Photos {
  private nodes: Node[] = [];
  private queue: string[] = [];
  private source: string[] = [];
  private next = 0;
  private delay = 0;
  private images = new Map<string, HTMLImageElement>();
  private image(id: string, photo: PhotoMeta) {
    if (!this.images.has(id) && photo?.thumbUrl) {
      const img = new Image();
      img.decoding = 'async';
      img.src = photo.thumbUrl;
      this.images.set(id, img);
    }
    return this.images.get(id);
  }
  clear() {
    this.next = 0;
    this.delay = 0;
    this.images.clear();
    this.nodes = [];
    this.queue = [];
    this.source = [];
  }

  orbit(
    c: CanvasRenderingContext2D,
    field: Field,
    photos: Record<string, PhotoMeta>,
    ids: string[],
    dt: number,
    elapsed: number,
    absorbing: boolean,
    compact: boolean,
    wide: boolean,
    processing: boolean,
  ) {
    const count = compact ? 8 : wide ? 14 : 10;
    const slots = Math.min(count, ids.length);
    if ((!absorbing || !this.nodes.length) && (this.source !== ids || slots !== this.nodes.length)) {
      this.source = ids;
      const available = new Set(ids);
      this.nodes = this.nodes.filter((node) => available.has(node.id)).slice(0, slots);
      for (const node of this.nodes) available.delete(node.id);
      this.queue = [...available];
      const start = this.nodes[0]?.angle ?? -0.36;
      for (let i = 0; i < slots; i++) {
        const angle = start + (tau * i) / slots;
        if (!this.nodes[i])
          this.nodes.push({
            id: this.queue.shift()!,
            index: i,
            angle,
            radius: 0.49 + (i % 2) * 0.085,
            age: -i * 0.052,
            spin: 0,
            capture: 0,
          });
        else this.nodes[i].angle = angle;
      }
      const visible = new Set(this.nodes.map((n) => n.id));
      for (const key of this.images.keys()) if (!visible.has(key)) this.images.delete(key);
    }
    // During a long recognition pass, absorb one slot at a time and bring
    // a fresh thumbnail into the same lane without moving the other slots.
    this.delay -= dt;
    if (
      processing &&
      !absorbing &&
      this.queue.length > this.nodes.filter((n) => n.capture > 0).length &&
      this.delay <= 0 &&
      slots
    ) {
      const slot = this.nodes[this.next % slots];
      if (slot.age > 1.65) {
        slot.capture = 0.001;
        this.next++;
        this.delay = 0.4;
      }
    }
    const sprites: Sprite[] = [];
    const { x, y, d } = field;
    for (const node of this.nodes) {
      const { id, index: i } = node;
      const img = this.image(id, photos[id]);
      node.age += dt;
      const arrival = unit(node.age / 0.73);
      if (node.capture) node.capture += dt;
      const pull = unit(Math.max(node.capture, absorbing ? elapsed - ((i * 7) % 17) * 0.029 : 0) / 0.84);
      if (pull === 1 && !absorbing && this.queue.length) {
        this.images.delete(id);
        Object.assign(node, { id: this.queue.shift(), age: 0, spin: 0, capture: 0 });
        continue;
      }
      const original = node.radius;
      const r = original * (1 - pull ** 1.45) + 0.24 * (1 - arrival) ** 2;
      // Limit the angular speed near the singularity. Keep neighbouring slots
      // phase-locked on the long, slow orbit so they never bunch up while loading.
      node.angle += dt * 0.52;
      const omega = Math.min(9, 0.76 * ((original / (0.025 + r)) ** 2 - 1));
      if (pull > 0) node.spin += dt * Math.max(0, omega);
      if (!img || arrival <= 0 || pull === 1) continue;
      const a = node.angle + node.spin + 0.05 * Math.sin(node.age * 0.63 + i);
      const z = Math.sin(a) * r;
      const perspective = 1 / (1 - 0.32 * z);
      const inclination = (wide ? 0.43 : 0.54) + 0.048 * Math.sin(i * 2.3);
      const dx = Math.cos(a) * r * (wide ? 1.16 : 0.72);
      const dy = z * inclination + dx * 0.116 - 0.075 * r;
      sprites.push({
        image: img,
        x: x + d * dx * perspective,
        y: y + d * (0.056 + dy * perspective),
        z,
        size:
          Math.min(104, d * (wide ? (compact ? 0.155 : 0.139) : 0.174)) *
          perspective *
          (1 + z * 0.29) *
          (1 - 0.81 * pull ** 2),
        turn: Math.cos(a) * 0.27 + Math.sin(i * 18) * 0.18 + pull * 0.44,
        opacity: unit(arrival * 3) * (0.88 + z * 0.2),
      });
    }
    this.draw(c, field, sprites);
    return this.nodes.length;
  }

  release(
    c: CanvasRenderingContext2D,
    field: Field,
    photos: Record<string, PhotoMeta>,
    wave: Wave,
    elapsed: number,
    targets: Map<string, Point>,
    land: (folder: string, id: string) => void,
  ) {
    const { x, y, d } = field;
    const cy = y + d * 0.056;
    const sprites: Sprite[] = [];
    for (const [i, shot] of wave.shots.entries()) {
      const t = (elapsed - shot.delayMs / 1000) / 0.84;
      const img = this.image(shot.id, photos[shot.id]);
      const dest = targets.get(shot.folderId);
      if (t >= 1) {
        land(shot.folderId, shot.id);
        continue;
      }
      if (!dest || !img || t < 0) continue;
      const u = unit(t / 0.43),
        v = unit((t - 0.43) / 0.57);
      const angle = Math.atan2(dest.y - cy, dest.x - x) + 0.65 * Math.sin(i * 4) - 0.55;
      const a = angle - 2.8 * (1 - u) ** 2;
      const r = d * (0.065 + (0.27 + 0.055 * (i % 2)) * u);
      const dx = Math.cos(a) * r,
        dy = Math.sin(a) * r * 0.85;
      const tx = dest.x - x,
        ty = dest.y - cy;
      const s = ease(v);
      sprites.push({
        image: img,
        z: t,
        opacity: 1,
        x: x + bezier(dx, dx * 1.36 - dy * 0.64, tx * 0.87 - ty * 0.1, tx, s),
        y: cy + bezier(dy, dy * 1.36 + dx * 0.64, ty * 0.87 + tx * 0.1, ty, s),
        turn: (a - angle + 0.25) * (1 - v),
        size: Math.min(78, d * 0.139) * (0.35 + 0.65 * u) * (1 - 0.52 * s),
      });
    }
    this.draw(c, field, sprites);
  }
  private draw(c: CanvasRenderingContext2D, { x, y, d }: Field, sprites: Sprite[]) {
    c.save();
    c.beginPath();
    c.rect(0, 0, innerWidth, innerHeight);
    c.moveTo(x + d * 0.129, y);
    c.arc(x, y, d * 0.129, 0, tau);
    c.clip('evenodd');
    for (const p of sprites.sort((a, b) => a.z - b.z)) {
      const img = p.image;
      if (!img.complete || !img.naturalWidth) continue;
      const ratio = img.naturalWidth / img.naturalHeight;
      const w = p.size * Math.min(1, ratio),
        h = p.size * Math.min(1, 1 / ratio);
      c.save();
      if (p.z < 0) {
        c.beginPath();
        c.rect(0, 0, innerWidth, innerHeight);
        c.moveTo(x + d * 0.302, y);
        c.arc(x, y, d * 0.302, 0, tau);
        c.clip('evenodd');
      }
      c.translate(p.x, p.y);
      c.rotate(p.turn);
      c.globalAlpha = unit(p.opacity);
      c.beginPath();
      c.roundRect(-w / 2, -h / 2, w, h, p.size * 0.09);
      c.strokeStyle = 'rgba(255,245,224,.84)';
      c.lineWidth = Math.min(3, p.size * 0.052);
      c.stroke();
      c.clip();
      c.drawImage(img, -w / 2, -h / 2, w, h);
      c.restore();
    }
    c.restore();
  }
}
