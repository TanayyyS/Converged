import { destinations } from '@/components/workspace/settlement';
import { useEffect, useRef } from 'react';
import { drawField, sky, type Field } from '@/graphics/blackhole';
import { Photos, deliveries, type Wave } from '@/graphics/thumbnailField';
import { notifyAbsorbed, notifyDistributed } from '@/features/sorting/sessionController';
import { sound } from '@/audio/soundEngine';
import { useSession } from '@/store/session';
import { workspaceHoleMode } from '@/graphics/layout';

export function OrbitalStage() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      useSession.getState().setSceneAvailable(false);
      return;
    }
    const c = ctx;
    const stars = document.createElement('canvas');
    const cards = new Photos();
    let raf = 0,
      last = 0,
      time = 0,
      entered = 0,
      phase = '',
      waveIndex = 0,
      slow = 0,
      light = false;
    let waves: Wave[] = [];
    const landed = new Set<string>();
    let field: Field | undefined;
    let tilt = 0,
      dx = 0,
      dy = 0,
      px = 0,
      pull = 0;
    let ids: string[] = [];
    let lastPhotos: unknown;
    let dirty = true;
    const request = () => {
      if (!raf && !document.hidden) raf = requestAnimationFrame(frame);
    };
    const invalidate = () => {
      dirty = true;
      request();
    };
    const pointer = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      dx = e.clientX / innerWidth - 0.5;
      dy = e.clientY / innerHeight - 0.5;
    };
    function frame(now: number) {
      raf = 0;
      const state = useSession.getState();
      const { stage, photos, photoOrder, reducedMotion, animate } = state;
      const mode = workspaceHoleMode(state.phase);
      const landing = stage === 'landing';
      const still = reducedMotion || (!landing && (!animate || state.skipMotion));
      const mobile = innerWidth < 900;
      const before = last;
      const gap = now - before;
      const dt = Math.min(0.06, gap / 1000);
      if (!dirty && gap < (light || state.lightweight || landing ? 31 : 14)) {
        request();
        return;
      }
      last = now;
      time += dt;
      const changed = phase !== stage + state.phase;
      if (changed) {
        phase = stage + state.phase;
        entered = now;
        if (landing || state.phase === 'importing') destinations.clear();
        if (landing || mode === 'complete' || still) {
          cards.clear();
          field = undefined;
          waves = [];
          ids = [];
          lastPhotos = undefined;
        }
        if (state.phase === 'distributing') {
          destinations.clear();
          waves = deliveries(state.folders, mobile);
          waveIndex = 0;
          landed.clear();
        }
      }
      if (!dirty && !landing && gap > 35 && gap < 200 && ++slow > 25) light = true;
      const w = innerWidth,
        h = innerHeight;
      const dpr = Math.min(light || state.lightweight ? 1.1 : 2, devicePixelRatio || 1);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr) || dirty) {
        if (
          canvas.width !== Math.round(w * dpr) ||
          canvas.height !== Math.round(h * dpr) ||
          !stars.width ||
          stars.width !== w ||
          stars.height !== h
        ) {
          canvas.width = Math.round(w * dpr);
          canvas.height = Math.round(h * dpr);
          stars.width = w;
          stars.height = h;
          sky(stars.getContext('2d')!, w, h);
        }
        dirty = false;
      }
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, w, h);
      c.drawImage(stars, 0, 0, w, h);
      const el = document.querySelector<HTMLElement>('[data-field]');
      if (!el || mode === 'complete') return;
      const rect = el.getBoundingClientRect();
      if ((rect.bottom < 0 || rect.top > h) && mode !== 'sorting') return;
      const blend = still || landing ? 1 : 1 - Math.exp(-dt * 6.7);
      const drag = document.body.hasAttribute('data-drag');
      pull += (Number(drag || state.phase === 'absorbing') - pull) * blend;
      px += ((still ? 0 : dx) - px) * dt * 3;
      tilt += ((still ? 0 : dy) - tilt) * dt * 3;
      const target = {
        x: rect.left + rect.width / 2 + px * 8,
        y: rect.top + rect.height / 2 + tilt * 5,
        d: Math.min(rect.width, rect.height),
      };
      if (!field) field = target;
      else for (const k of ['x', 'y', 'd'] as const) field[k] += (target[k] - field[k]) * blend;
      drawField(c, field, still ? 0 : time, tilt, pull);
      if (still) return;
      if (!landing) {
        const elapsed = ((now - entered) / 1000) * (state.phase === 'distributing' && waves.length > 2 ? 1.22 : 1);
        if (state.phase === 'distributing') {
          const wave = waves[waveIndex];
          if (!wave) {
            notifyDistributed();
            return;
          }
          const targets = new Map<string, { x: number; y: number }>();
          for (const item of document.querySelectorAll<HTMLElement>('[data-dest]')) {
            const box = item.getBoundingClientRect();
            destinations.set(item.dataset.dest!, item.parentElement!.getBoundingClientRect());
            targets.set(item.dataset.dest!, { x: box.left + box.width / 2, y: box.top + box.height / 2 });
          }
          cards.release(c, field, photos, wave, elapsed, targets, (folder, id) => {
            if (landed.has(id)) return;
            landed.add(id);
            state.recordLanding(folder, id);
            sound.land(waveIndex);
          });
          if (elapsed > wave.duration + 0.2) {
            if (++waveIndex >= waves.length) {
              notifyDistributed();
              return;
            }
            entered = now;
            useSession.setState({ waveIndex });
          }
        } else {
          if (lastPhotos !== (state.phase === 'importing' ? photos : photoOrder)) {
            ids = photoOrder.filter((id) => photos[id].thumbUrl);
            lastPhotos = state.phase === 'importing' ? photos : photoOrder;
          }
          const absorbing = state.phase === 'absorbing';
          const count = cards.orbit(
            c,
            field,
            photos,
            ids,
            dt,
            elapsed,
            absorbing,
            mobile || state.lightweight || light,
            !mobile,
            state.phase === 'orbiting',
          );
          if (state.performance.peakAnimated < count) state.setPerformance({ peakAnimated: count });
          if (absorbing && elapsed > 1.32) {
            sound.absorb();
            notifyAbsorbed();
          }
        }
      }
      request();
    }
    const unsubscribe = useSession.subscribe(request);
    window.addEventListener('resize', invalidate);
    window.addEventListener('scroll', invalidate);
    window.addEventListener('pointermove', pointer);
    document.addEventListener('visibilitychange', invalidate);
    const observer = new ResizeObserver(invalidate);
    observer.observe(document.body);
    void document.fonts.ready.then(invalidate);
    request();
    return () => {
      cancelAnimationFrame(raf);
      cards.clear();
      observer.disconnect();
      unsubscribe();
      window.removeEventListener('resize', invalidate);
      window.removeEventListener('scroll', invalidate);
      window.removeEventListener('pointermove', pointer);
      document.removeEventListener('visibilitychange', invalidate);
    };
  }, []);
  return <canvas className="cosmos" ref={ref} aria-hidden="true" />;
}
