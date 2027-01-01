import { representatives } from '@/features/sorting/representatives';
import { useLayoutEffect, useRef } from 'react';
import { destinations } from '@/components/workspace/settlement';
import { Sound } from '@/components/ui/Sound';
import { Logo } from '@/components/brand/Logo';
import { camera, duration, horizon, type Field } from '@/graphics/blackhole';
import { opening } from '@/animation/intro';
import { Photos, deliveries, type Target, type Wave } from '@/graphics/thumbnailField';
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
    let hiddenAt = 0,
      raf = 0,
      last = 0,
      clock = 0,
      phase = '',
      entered = 0,
      pull = 0,
      slow = 0,
      quality = 1;
    const params = new URLSearchParams(location.search);
    const pose = import.meta.env.DEV && params.has('pose') ? Number(params.get('pose')) : undefined;
    if (pose !== undefined) clock = pose;
    let field: Field | undefined,
      waveIndex = 0,
      waves: Wave[] = [],
      ids: string[] = [],
      captureTime = 0,
      compact = false;
    let disposed = false,
      lastDraw = 0,
      lastSize = 0;
    const request = () => {
      if (!disposed && !raf && !document.hidden) raf = requestAnimationFrame(frame);
    };
    const intro = opening(mark, request);
    const video = mark.querySelector('video')!;
    const replay = () => {
      if (useSession.getState().reducedMotion) return;
      history.replaceState(null, '', location.pathname + location.search);
      window.scrollTo({ top: 0, behavior: 'instant' });
      useSession.getState().setAnimate(true);
      clock = 0;
      intro.replay();
    };
    const hide = () => {
      if (document.hidden) {
        hiddenAt = performance.now();
        intro.suspend();
        sound.fade();
        cancelAnimationFrame(raf);
        raf = 0;
      } else {
        last = performance.now();
        entered += last - hiddenAt;
        request();
      }
    };
    const fallback = () => {
      sound.fade();
      if (workspaceHoleMode(useSession.getState().phase) === 'sorting') skipAnimation();
      renderer?.dispose();
      renderer = undefined;
      canvas.hidden = true;
      body.dataset.poster = 'true';
      useSession.getState().setSceneAvailable(false);
      request();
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
      // Use the presentation timestamp shared by all callbacks on this refresh.
      raf = 0;
      const state = useSession.getState();
      const { stage, photos, photoOrder, animate, reducedMotion } = state;
      const landing = stage === 'landing',
        mobile = innerWidth < 900;
      const mode = landing ? 'prepare' : workspaceHoleMode(state.phase);
      const still = reducedMotion || !animate;
      const bypass = !landing && state.skipMotion;
      const moving = !landing && mode === 'sorting' && !still && !bypass && state.sceneAvailable;
      const gap = now - last,
        dt = last ? Math.max(0, gap / 1000) : 0;
      if (!still && last && pose === undefined && gap > 37 && gap < 300 && ++slow > 18) {
        quality = Math.max(0.62, quality - 0.1);
        slow = 0;
      }
      last = now;

      if (phase !== stage + state.phase) {
        phase = stage + state.phase;
        entered = now;
        if (landing || state.phase === 'importing') destinations.clear();
        if (landing || mode !== 'sorting' || state.phase === 'orbiting') {
          cards.clear();
          waves = [];
          ids = [];
          captureTime = 0;
        }
        if (moving && !ids.length) {
          compact = mobile || state.lightweight;
          // Repeated shots should not crowd out the rest of a large trip.
          ids = state.flightIds.length
            ? state.flightIds
            : representatives(
                photoOrder.map((id) => photos[id]),
                compact,
              );
          state.setPerformance({ peakAnimated: ids.length });
        }
        if (state.phase === 'distributing') {
          destinations.clear();
          waves = deliveries(state.folders, state.compactWaves, state.flightIds);
          waveIndex = 0;
        }
      }
      if (!landing || still) intro.interrupt();
      const t = intro.tick(now);
      // Compile and rasterise the actual starting pose during the prelude.
      // Avoid competing with playback for GPU time while the film is visible.
      // The opaque film covers this already-painted canvas. Keeping it
      // composited avoids a blank handoff when ended precedes the next RAF.
      if (
        intro.active &&
        !intro.paused &&
        field &&
        lastSize > 0 &&
        lastSize === camera(field, innerWidth, innerHeight, t).d
      ) {
        request();
        return;
      }
      const el = document.querySelector<HTMLElement>('[data-field]');
      overlay.hidden = !moving;
      if (!el || mode === 'complete') {
        canvas.hidden = overlay.hidden = true;
        last = 0;
        return;
      }
      const rect = el.getBoundingClientRect(),
        w = innerWidth,
        h = innerHeight;
      if (t >= duration && (rect.bottom < 0 || rect.top > h)) {
        canvas.hidden = overlay.hidden = true;
        last = 0;
        if (moving) skipAnimation();
        return;
      }
      if (!still && pose === undefined && !intro.active) clock += dt;
      if (intro.active) clock = 0;
      const target = {
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2 + (landing ? 7 : 0),
        d: Math.min(
          w * (mobile ? (landing ? 0.372 : 0.337) : 0.356),
          Math.min(rect.width, rect.height) * (landing ? 0.93 : mode === 'prepare' ? 0.77 : 0.6),
        ),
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
        Math.min(devicePixelRatio || 1, state.lightweight ? 1 : 1.85, Math.sqrt(1750000 / (w * height))) * quality;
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
        if (active || now - lastDraw >= (moving ? 48 : 30) || pose !== undefined) {
          try {
            renderer.draw({ ...f, y: f.y - top }, clock, pull, dpr);
          } catch {
            fallback();
            return;
          }
          lastSize = f.d;
          lastDraw = now;
        }
      } else {
        canvas.hidden = true;
        el.style.setProperty('--diameter', target.d + 'px');
        el.classList.add('poster');
      }
      if (t < duration ? !intro.paused || video.readyState < 2 : !still && (renderer || moving) && pose === undefined)
        request();
      else last = 0;
      if (!moving || !ctx) return;
      const ratio = Math.min(devicePixelRatio, 1.5);
      if (overlay.width !== Math.round(w * ratio) || overlay.height !== Math.round(h * ratio)) {
        overlay.width = Math.round(w * ratio);
        overlay.height = Math.round(h * ratio);
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const elapsed = (now - entered) / 1000;

      if (state.phase === 'distributing') {
        const wave = waves[waveIndex];
        if (!wave) {
          notifyDistributed();
          return;
        }
        const targets = new Map<string, Target>();
        for (const item of document.querySelectorAll<HTMLElement>('[data-dest]')) {
          const box = item.getBoundingClientRect();
          destinations.set(item.dataset.dest!, item.parentElement!.getBoundingClientRect());
          targets.set(item.dataset.dest!, {
            size: box.width,
            x: box.left + box.width / 2,
            y: box.top + box.height / 2,
          });
        }
        cards.release(ctx, field, photos, wave, elapsed, clock, targets, (folder, id) => {
          if (!state.landedByFolder[folder]?.includes(id)) {
            state.recordLanding(folder, id);
            sound.paper();
          }
        });
        if (elapsed > wave.duration + 0.36) {
          if (++waveIndex >= waves.length) {
            notifyDistributed();
            return;
          }
          entered = now;
          useSession.setState({ waveIndex });
        }
      } else {
        const ready = state.phase === 'absorbing';
        captureTime += Math.min(dt, Math.max(0, (now - entered) / 1000));
        const captured = cards.capture(ctx, field, photos, ids, captureTime, compact, clock);
        if (ready && captured) notifyAbsorbed();
      }
    }
    if (!ctx) useSession.getState().setSceneAvailable(false);
    canvas.hidden = overlay.hidden = true;
    const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
    if (memory !== undefined && memory <= 2) useSession.getState().setLightweight(true);
    init();
    const observer = new ResizeObserver(request);
    observer.observe(body);
    const unsubscribe = useSession.subscribe((s, prev) => {
      if (
        s.stage !== prev.stage ||
        s.phase !== prev.phase ||
        s.animate !== prev.animate ||
        s.reducedMotion !== prev.reducedMotion ||
        s.skipMotion !== prev.skipMotion
      )
        request();
    });
    window.addEventListener('replay-intro', replay);
    window.addEventListener('resize', request);
    window.addEventListener('scroll', request);
    canvas.addEventListener('webglcontextlost', lost);
    document.addEventListener('visibilitychange', hide);
    void document.fonts.ready.then(request);
    return () => {
      disposed = true;

      cancelAnimationFrame(raf);
      delete body.dataset.intro;
      delete body.dataset.poster;
      renderer?.dispose();
      sound.dispose();
      cards.clear();
      observer.disconnect();
      unsubscribe();
      intro.destroy();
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
        <video muted playsInline preload="auto" aria-hidden="true" />
        <div aria-hidden="true">
          <Logo />
        </div>
        <Sound />
      </div>
    </>
  );
}
