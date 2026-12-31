import { useLayoutEffect, useRef } from 'react';
import { destinations } from '@/components/workspace/settlement';
import { Logo } from '@/components/brand/Logo';
import { camera, duration, horizon, type Field } from '@/graphics/blackhole';
import { firstVisit, inspectTime } from '@/animation/intro';
import { Photos, deliveries, type Wave } from '@/graphics/thumbnailField';
import { notifyAbsorbed, notifyDistributed, skipAnimation } from '@/features/sorting/sessionController';
import { sound } from '@/audio/soundEngine';
import { useSession } from '@/store/session';
import { workspaceHoleMode } from '@/graphics/layout';

export function OrbitalStage() {
  const surface = useRef<HTMLCanvasElement>(null),
    photosLayer = useRef<HTMLCanvasElement>(null),
    introMark = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const canvas = surface.current!,
      overlay = photosLayer.current!,
      mark = introMark.current!;
    const ctx = overlay.getContext('2d');
    const body = document.body;
    const cards = new Photos();
    let renderer: ReturnType<typeof horizon>;
    let started = 0,
      wait = 0,
      raf = 0,
      last = 0,
      clock = 0,
      phase = '',
      entered = 0,
      pull = 0,
      slow = 0,
      quality = 1;
    let frozen = inspectTime(),
      t = frozen ?? (firstVisit() ? 0 : duration);
    let field: Field | undefined,
      waveIndex = 0,
      waves: Wave[] = [],
      ids: string[] = [],
      source: unknown;
    let disposed = false,
      silent = false,
      lastDraw = 0,
      lastSize = 0;
    const request = () => {
      if (!disposed && !raf && !document.hidden) raf = requestAnimationFrame(frame);
    };
    const settle = () => {
      frozen = undefined;
      t = duration;
      clearTimeout(wait);
      delete body.dataset.intro;
      if (mark.contains(document.activeElement)) document.querySelector('main')?.focus({ preventScroll: true });
      mark.hidden = true;
      request();
    };
    const begin = () => {
      body.dataset.intro = 'opening';
      mark.hidden = false;
      clearTimeout(wait);
      started = performance.now();
      silent = false;
      if (frozen === undefined) wait = window.setTimeout(settle, 4250);
      request();
    };
    const replay = () => {
      window.scrollTo({ top: 0, behavior: 'instant' });
      if (!renderer || useSession.getState().reducedMotion) return;
      useSession.getState().setAnimate(true);
      frozen = undefined;
      t = 0;
      begin();
      mark.querySelector('button')?.focus({ preventScroll: true });
    };
    const interrupt = () => {
      if (t < duration) settle();
    };
    const hide = () => {
      if (document.hidden) {
        interrupt();
        if (workspaceHoleMode(useSession.getState().phase) === 'sorting') skipAnimation();
        cancelAnimationFrame(raf);
        raf = 0;
      } else request();
    };
    const fallback = () => {
      renderer?.dispose();
      renderer = undefined;
      canvas.hidden = true;
      body.dataset.poster = 'true';
      settle();
    };
    const lost = (e: Event) => {
      e.preventDefault();
      fallback();
    };
    function init() {
      try {
        renderer = horizon(canvas);
      } catch {
        renderer = undefined;
      }
      if (!renderer) fallback();
      request();
    }
    function frame(now: number) {
      raf = 0;
      const state = useSession.getState();
      const { stage, photos, photoOrder, animate, reducedMotion } = state;
      const landing = stage === 'landing',
        mobile = innerWidth < 900;
      const mode = workspaceHoleMode(state.phase);
      const still = reducedMotion || !animate || (!landing && state.skipMotion);
      const moving = !landing && (mode === 'sorting' || state.phase === 'importing') && !still;
      const gap = now - last,
        dt = Math.min(0.055, Math.max(0, gap / 1000));
      if (!still && frozen === undefined && gap > 32 && gap < 180 && ++slow > 18) {
        quality = Math.max(0.7, quality - 0.1);
        slow = 0;
      }
      last = now;
      if (!still && frozen === undefined) clock += dt;
      if (phase !== stage + state.phase) {
        phase = stage + state.phase;
        entered = now;
        if (landing || state.phase === 'importing') destinations.clear();
        if (landing || mode === 'complete' || state.phase === 'idle') {
          cards.clear();
          waves = [];
          ids = [];
          source = undefined;
        }
        if (state.phase === 'distributing') {
          destinations.clear();
          waves = deliveries(state.folders, state.compactWaves);
          waveIndex = 0;
        }
      }
      if (!landing || still) interrupt();
      if (t < duration) {
        t = frozen ?? Math.max(0, (now - started) / 1000);
        if (t > 1.28 && !silent) {
          sound.converge();
          silent = true;
        }
        mark.style.setProperty('--brand-opacity', String(Math.min(1, t / 0.16, Math.max(0, (0.76 - t) / 0.32))));
        if (t >= 3.2 && body.dataset.intro !== 'reveal') body.dataset.intro = 'reveal';
        if (t >= duration) settle();
      }
      const el = document.querySelector<HTMLElement>('[data-field]');
      overlay.hidden = !moving;
      if (!el || mode === 'complete') {
        canvas.hidden = overlay.hidden = true;
        return;
      }
      const rect = el.getBoundingClientRect(),
        w = innerWidth,
        h = innerHeight;
      if (rect.bottom < 0 || rect.top > h) {
        canvas.hidden = overlay.hidden = true;
        if (moving) skipAnimation();
        return;
      }
      const target = {
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
        d: Math.min(rect.width, rect.height) * (landing ? 1 : mode === 'prepare' ? 0.77 : 0.6),
      };
      const blend = still || landing || !renderer ? 1 : 1 - Math.exp(-dt * 8);
      pull += (Number(body.hasAttribute('data-drag') || state.phase === 'absorbing') - pull) * blend;
      if (!field) field = target;
      else for (const k of ['x', 'y', 'd'] as const) field[k] += (target[k] - field[k]) * blend;
      const f = t < duration ? camera(field, w, h, t) : field;
      // Restrict the steady-state drawing buffer to the luminous region.
      const full = t < duration;
      const height = full ? h : Math.ceil(f.d * 1.5),
        top = full ? 0 : f.y - height / 2;
      const dpr =
        Math.min(devicePixelRatio || 1, state.lightweight ? 1 : 1.85, Math.sqrt(1800000 / (w * height))) * quality;
      canvas.hidden = false;
      canvas.style.height = height + 'px';
      canvas.style.top = top + scrollY + 'px';
      if (renderer) {
        const width = Math.round(w * dpr),
          rows = Math.round(height * dpr);
        if (canvas.width !== width || canvas.height !== rows) {
          canvas.width = width;
          canvas.height = rows;
          lastDraw = -Infinity;
        }
        // Move photos every animation frame but avoid re-shading the entire
        // disk at that rate while the classifier is using the CPU.
        const active = t < duration || Math.abs(lastSize - f.d) > 0.3 || still || state.phase === 'absorbing';
        if (active || now - lastDraw >= (moving ? 48 : 30) || frozen !== undefined) {
          renderer.draw({ ...f, y: f.y - top }, clock, t, pull, dpr);
          lastSize = f.d;
          lastDraw = now;
        }
      } else {
        canvas.hidden = true;
        el.style.setProperty('--diameter', target.d + 'px');
        el.classList.add('poster');
      }
      if (!still && (renderer || moving) && frozen === undefined) request();
      if (!moving || !ctx) return;
      const ratio = Math.min(devicePixelRatio, 1.5);
      if (overlay.width !== Math.round(w * ratio) || overlay.height !== Math.round(h * ratio)) {
        overlay.width = Math.round(w * ratio);
        overlay.height = Math.round(h * ratio);
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const elapsed = (now - entered) / 1000;
      const orbit = { ...field, d: field.d / 0.6 };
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
        cards.release(ctx, orbit, photos, wave, elapsed, targets, (folder, id) => {
          if (!state.landedByFolder[folder]?.includes(id)) state.recordLanding(folder, id);
        });
        if (elapsed > wave.duration + 0.12) {
          if (++waveIndex >= waves.length) {
            notifyDistributed();
            return;
          }
          entered = now;
          useSession.setState({ waveIndex });
        }
      } else if (mode === 'sorting' || state.phase === 'importing') {
        const key = state.phase === 'importing' ? photos : photoOrder;
        if (source !== key) {
          ids = photoOrder.filter((id) => photos[id].thumbUrl);
          source = key;
        }
        const absorbing = state.phase === 'absorbing';
        const count = cards.orbit(
          ctx,
          orbit,
          photos,
          ids,
          dt,
          elapsed,
          absorbing,
          mobile || state.lightweight || quality < 0.8,
          !mobile,
          state.phase === 'orbiting',
        );
        if (state.performance.peakAnimated < count) state.setPerformance({ peakAnimated: count });
        if (absorbing && elapsed > 1.32) notifyAbsorbed();
      }
    }
    if (!ctx) useSession.getState().setSceneAvailable(false);
    canvas.hidden = overlay.hidden = true;
    const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
    if (memory !== undefined && memory <= 2 && frozen === undefined) fallback();
    else init();
    if (t < duration) begin();
    const observer = new ResizeObserver(request);
    observer.observe(body);
    const unsubscribe = useSession.subscribe(request);
    const events = ['wheel', 'touchmove', 'keydown', 'dragenter', 'dragover', 'hashchange', 'skip-intro'];
    events.forEach((e) => window.addEventListener(e, interrupt, { passive: true }));
    window.addEventListener('replay-intro', replay);
    window.addEventListener('resize', request);
    window.addEventListener('scroll', request);
    canvas.addEventListener('webglcontextlost', lost);
    document.addEventListener('visibilitychange', hide);
    void document.fonts.ready.then(request);
    return () => {
      disposed = true;
      clearTimeout(wait);
      cancelAnimationFrame(raf);
      delete body.dataset.intro;
      delete body.dataset.poster;
      renderer?.dispose();
      cards.clear();
      observer.disconnect();
      unsubscribe();
      events.forEach((e) => window.removeEventListener(e, interrupt));
      window.removeEventListener('replay-intro', replay);
      window.removeEventListener('resize', request);
      window.removeEventListener('scroll', request);
      document.removeEventListener('visibilitychange', hide);
      canvas.removeEventListener('webglcontextlost', lost);
    };
  }, []);
  return (
    <>
      <canvas className="cosmos" ref={surface} aria-hidden="true" />
      <canvas className="photo-layer" ref={photosLayer} aria-hidden="true" />
      <div className="intro" ref={introMark} hidden>
        <div aria-hidden="true">
          <Logo />
        </div>
        <button onClick={() => window.dispatchEvent(new Event('skip-intro'))}>Skip intro</button>
      </div>
    </>
  );
}
