import { evenlyPick } from '@/features/sorting/representatives';
import { clamp } from '@/utilities/format';
import type { Folder, PhotoMeta } from '@/types/photo';
import type { Field } from './blackhole';
import { localFlight, project, viewpoint } from './streams';
import { sound } from '@/audio/soundEngine';

const tau = 2 * Math.PI;
const unit = (n: number) => clamp(n, 0, 1);
type Point = { x: number; y: number };
type Sprite = Point & { image: HTMLImageElement; behind: boolean; size: number; turn: number; opacity: number };
export type Target = Point & { size: number };
export type Wave = ReturnType<typeof wave>;
const releaseSeconds = 1.58;
const captureSeconds = 3.45;

function wave(folders: Folder[], representatives?: Set<string>) {
  const shots = folders
    .flatMap((f) => {
      const cover = f.coverId ?? f.photoIds[0];
      const others = representatives ? f.photoIds.filter((id) => id !== cover && representatives.has(id)) : [];
      return [...others, cover].map((id) => ({ folderId: f.id, id }));
    })
    .map((s, i) => ({ ...s, delay: i * 0.178 }));
  return { folders, shots, duration: releaseSeconds + (shots.at(-1)?.delay ?? 0) };
}

export function deliveries(folders: Folder[], mobile: boolean, ids?: string[]) {
  const sampled = ids?.length ? new Set(ids) : undefined;
  const columns = mobile ? 3 : 6;
  const subset = evenlyPick(
    folders.filter((f) => f.photoIds.length && (!sampled || f.photoIds.some((id) => sampled.has(id)))),
    mobile ? 9 : 12,
  );
  const result = [];
  for (let i = 0; i < subset.length; i += columns) result.push(wave(subset.slice(i, i + columns), sampled));
  return result;
}

function bezier(a: number, b: number, c: number, d: number, t: number) {
  const v = 1 - t;
  return v * v * v * a + 3 * v * v * t * b + 3 * v * t * t * c + t * t * t * d;
}

export function flight(u: number, time = 0) {
  const view = viewpoint(time);
  const local = localFlight(u);
  const p = project(local, view);
  const tangent = project(localFlight(Math.min(1, u + 0.0001)), view);
  const bank = (tangent.y - p.y) / Math.max(0.000001, Math.hypot(tangent.y - p.y, tangent.x - p.x));
  return {
    ...p,
    behind: p.z < -0.018 && u < 0.78,
    turn: bank * 0.122,
    size: Math.max(0, 1 - u ** 1.52),
    opacity: unit((1 - u) * 52),
  };
}
export const tip = flight(0);

export class Photos {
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
    this.images.clear();
  }

  capture(
    c: CanvasRenderingContext2D,
    field: Field,
    photos: Record<string, PhotoMeta>,
    ids: string[],
    elapsed: number,
    compact: boolean,
    clock: number,
  ) {
    const step = compact ? 0.26 : 0.217;
    const lead = flight(unit(elapsed / captureSeconds), clock);
    sound.motion(lead.x, lead.z, elapsed, captureSeconds + step * (ids.length - 1));
    const startSize = compact ? Math.min(58, innerWidth * 0.147) : Math.min(92, Math.max(72, field.d * 0.25));
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i],
        image = this.image(id, photos[id]);
      const u = (elapsed - i * step) / captureSeconds;
      if (!image || u < 0 || u >= 1) continue;
      const p = flight(u, clock);
      this.draw(c, field, {
        ...p,
        image,
        x: field.x + p.x * field.d,
        y: field.y + p.y * field.d,
        size: p.size * startSize,
      });
    }
    return elapsed >= captureSeconds + step * (ids.length - 1);
  }

  release(
    c: CanvasRenderingContext2D,
    field: Field,
    photos: Record<string, PhotoMeta>,
    wave: Wave,
    elapsed: number,
    clock: number,
    targets: Map<string, Target>,
    land: (folder: string, id: string) => void,
  ) {
    for (const shot of wave.shots) {
      const t = (elapsed - shot.delay) / releaseSeconds;
      const image = this.image(shot.id, photos[shot.id]);
      const dest = targets.get(shot.folderId);
      if (!dest || !image || t < 0) continue;
      if (t >= 1) {
        land(shot.folderId, shot.id);
        continue;
      }
      const split = 0.59;
      const exit = 0.39;
      const u = 1 - (1 - exit) * Math.min(t / split, 1);
      const v = unit((t - split) / (1 - split));
      const p = flight(u, clock);
      const prior = flight(u + 0.001, clock);
      const handle = ((1 - exit) * (1 - split)) / split / 3 / 0.001;
      const path = (a: number, b: number, c: number, to: number) => {
        const start = c + a * field.d;
        return bezier(start, start + (a - b) * handle * field.d, to, to, v);
      };
      const peak = Math.min(77, field.d * 0.32);
      this.draw(c, field, {
        image,
        behind: p.behind && v === 0,
        opacity: p.opacity,
        turn: p.turn * (1 - v),
        x: path(p.x, prior.x, field.x, dest.x),
        y: path(p.y, prior.y, field.y, dest.y),
        size: peak * p.size + (dest.size - peak * p.size) * v * v * (3 - 2 * v),
      });
    }
  }
  private draw(c: CanvasRenderingContext2D, { x, y, d }: Field, p: Sprite) {
    const img = p.image;
    if (!img.complete || !img.naturalWidth || p.size < 0.3) return;
    const ratio = img.naturalWidth / img.naturalHeight;
    const w = p.size * Math.min(1, ratio),
      h = p.size * Math.min(1, 1 / ratio);
    c.save();
    if (p.behind) {
      // Only the inner edge disappears behind the lensed rim.
      const distance = Math.hypot(p.x - x, p.y - y);
      const radius = Math.min(d * 0.47, distance + p.size * 0.02);
      c.beginPath();
      c.rect(0, 0, innerWidth, innerHeight);
      c.moveTo(x + radius, y);
      c.arc(x, y, radius, 0, tau);
      c.clip('evenodd');
    }
    c.translate(p.x, p.y);
    c.rotate(p.turn);
    c.globalAlpha = p.opacity;
    c.beginPath();
    c.roundRect(-w / 2, -h / 2, w, h, p.size * 0.085);
    c.strokeStyle = 'rgba(255,245,224,.84)';
    c.lineWidth = Math.min(2.5, p.size * 0.048);
    c.stroke();
    c.clip();
    c.drawImage(img, -w / 2, -h / 2, w, h);
    c.restore();
  }
}
