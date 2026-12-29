import { useCallback, useEffect, useRef, useState } from 'react';
import { buildReleaseSchedule, RELEASE_DEFAULTS, type ReleaseSlot } from '@/animation/releaseSchedule';
import { sound } from '@/audio/soundEngine';
import { evenlyPick } from '@/features/sorting/representatives';
import { fallbackAnchorPoint, folderAnchorPoint } from '@/features/sorting/anchors';
import {
  isActivePhase,
  notifyAbsorbed,
  notifyDistributed,
} from '@/features/sorting/sessionController';
import type { HoleLayout } from '@/graphics/layout';
import { OrbitalScene, type ScenePerf } from '@/graphics/orbitalScene';
import type { ReleaseItem, ThumbSource } from '@/graphics/thumbnailField';
import { useSession } from '@/store/session';
import type { Phase } from '@/types/photo';

type ReleaseSession = {
  startedAt: number;
  folderIndex: Map<string, number>;
  /** Animated ids that must land before the release is finished. */
  animatedPending: Set<string>;
  animatedDone: boolean;
  plainSlots: ReleaseSlot[];
  nextPlain: number;
  plainDone: boolean;
  raf: number;
  forceTimer: number;
  done: boolean;
};

type Props = {
  layout: HoleLayout | null;
  /** True when ambient motion should be frozen (OS reduced-motion). */
  still: boolean;
};

type ConvergedDebug = {
  scene?: OrbitalScene;
  overlayRect?: () => { cx: number; cy: number; diameter: number } | null;
  animatedAtlasCount?: () => number;
  /** Read-only store accessor used by the end-to-end tests. */
  getState?: () => ReturnType<typeof useSession.getState>;
};
declare global {
  interface Window {
    __converged?: ConvergedDebug;
  }
}

/* ---------------------------------------------------------- SVG overlay art */

function OrbitArt() {
  return (
    <>
      <g className="orbit-outer">
        <circle
          r="398"
          pathLength="100"
          className="orbit-stroke orbit-perimeter"
          strokeDasharray="20 5 22 5 18 5 20 5"
          transform="rotate(-28)"
        />
        <circle r="318" className="orbit-stroke orbit-dotted" strokeDasharray="0.1 9" strokeLinecap="round" />
        <path d="M -392 -68 A 398 398 0 0 1 -300 -262" className="orbit-arc" />
        <path d="M 392 68 A 398 398 0 0 1 300 262" className="orbit-arc" />
      </g>
      <g className="orbit-path-lines">
        <ellipse rx="352" ry="118" transform="rotate(-17)" className="orbit-stroke orbit-ellipse" />
        <ellipse rx="300" ry="86" transform="rotate(23)" className="orbit-stroke orbit-ellipse" />
        <ellipse rx="376" ry="150" transform="rotate(7)" className="orbit-stroke orbit-ellipse orbit-ellipse--faint" />
      </g>
      <g className="orbit-spinners">
        <g transform="rotate(-17) scale(1 0.335)">
          <g className="orbit-spin" style={{ animationDuration: '58s' }}>
            <circle cx="352" cy="0" r="4.6" className="orbit-node" />
            <circle cx="286" cy="0" r="3" className="orbit-node orbit-node--muted" />
          </g>
        </g>
        <g transform="rotate(23) scale(1 0.287)">
          <g className="orbit-spin orbit-spin--reverse" style={{ animationDuration: '74s' }}>
            <circle cx="300" cy="0" r="4" className="orbit-node orbit-node--hollow" />
          </g>
        </g>
        <g transform="rotate(7) scale(1 0.4)">
          <g className="orbit-spin" style={{ animationDuration: '90s' }}>
            <circle cx="374" cy="0" r="3.4" className="orbit-node" />
          </g>
        </g>
      </g>
      <g className="orbit-static">
        <circle cx="-281" cy="-281" r="6.5" className="orbit-marker" />
        <circle cx="318" cy="0" r="5" className="orbit-marker orbit-marker--hollow" />
        <circle cx="-52" cy="-312" r="4" className="orbit-marker orbit-marker--hollow" />
        <circle cx="0" cy="398" r="2.6" className="orbit-node orbit-node--muted" />
        <path d="M 252 -254 h 13 M 258.5 -260.5 v 13" className="orbit-spark" />
        <path d="M -336 148 h 11 M -330.5 142.5 v 11" className="orbit-spark" />
        <path d="M 74 296 h 9 M 78.5 291.5 v 9" className="orbit-spark orbit-spark--dim" />
        <path d="M -160 -150 h 8 M -156 -154 v 8" className="orbit-spark orbit-spark--dim" />
      </g>
    </>
  );
}

/* --------------------------------------------------------------- component */

export function OrbitalStage({ layout, still }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<SVGGElement>(null);
  const sceneRef = useRef<OrbitalScene | null>(null);
  const layoutRef = useRef<HoleLayout | null>(layout);
  const stillRef = useRef(still);
  const [sceneTick, setSceneTick] = useState(0);
  const sceneAvailable = useSession((s) => s.sceneAvailable);

  const releaseRef = useRef<ReleaseSession | null>(null);
  const fieldPromiseRef = useRef<Promise<void>>(Promise.resolve());
  const fieldSeqRef = useRef(0);
  const animatedIdsRef = useRef<Set<string>>(new Set());
  const arrivalStartedRef = useRef(false);
  const fadeTimerRef = useRef(0);
  const absorbedHandlerRef = useRef<() => void>(() => {});
  const allLandedHandlerRef = useRef<() => void>(() => {});

  layoutRef.current = layout;
  stillRef.current = still;

  /* --------------------------------------------------------- release helpers */

  const stopRelease = useCallback(() => {
    const rel = releaseRef.current;
    if (rel) {
      rel.done = true;
      cancelAnimationFrame(rel.raf);
      window.clearTimeout(rel.forceTimer);
    }
    releaseRef.current = null;
  }, []);

  const checkReleaseDone = useCallback(() => {
    const rel = releaseRef.current;
    if (!rel || rel.done) return;
    if (rel.animatedDone && rel.plainDone) {
      rel.done = true;
      cancelAnimationFrame(rel.raf);
      window.clearTimeout(rel.forceTimer);
      releaseRef.current = null;
      notifyDistributed();
    }
  }, []);

  const landAllNow = useCallback(() => {
    const s = useSession.getState();
    for (const f of s.folders) for (const id of f.photoIds) s.recordLanding(f.id, id);
  }, []);

  const forceFinishRelease = useCallback(() => {
    const rel = releaseRef.current;
    if (!rel || rel.done) return;
    landAllNow();
    rel.done = true;
    cancelAnimationFrame(rel.raf);
    window.clearTimeout(rel.forceTimer);
    releaseRef.current = null;
    notifyDistributed();
  }, [landAllNow]);

  const startDistribution = useCallback(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    stopRelease();
    const s = useSession.getState();
    const folders = s.folders;
    const schedule = buildReleaseSchedule(
      folders.map((f) => ({ id: f.id, photoIds: f.photoIds })),
      RELEASE_DEFAULTS,
    );
    const folderIndex = new Map(folders.map((f, i) => [f.id, i] as const));
    const animatedIds = animatedIdsRef.current;
    const animatedSlots = schedule.filter((slot) => animatedIds.has(slot.id));
    const plainSlots = schedule.filter((slot) => !animatedIds.has(slot.id));

    const rel: ReleaseSession = {
      startedAt: performance.now(),
      folderIndex,
      animatedPending: new Set(animatedSlots.map((sl) => sl.id)),
      animatedDone: animatedSlots.length === 0,
      plainSlots,
      nextPlain: 0,
      plainDone: plainSlots.length === 0,
      raf: 0,
      forceTimer: 0,
      done: false,
    };
    releaseRef.current = rel;

    const animatedItems: ReleaseItem[] = [];
    for (const slot of animatedSlots) {
      const idx = folderIndex.get(slot.folderId) ?? 0;
      const anchor = folderAnchorPoint(slot.folderId) ?? fallbackAnchorPoint(idx, folders.length);
      animatedItems.push({
        id: slot.id,
        folderId: slot.folderId,
        x: anchor.x,
        y: anchor.y,
        delay: slot.delayMs / 1000,
      });
    }
    if (animatedItems.length > 0) scene.startRelease(animatedItems);

    // Non-representative photographs land on their scheduled beat so even very
    // large collections show truthful, progressive folder counts.
    const tick = () => {
      const cur = releaseRef.current;
      if (!cur || cur !== rel || cur.done) return;
      const elapsed = performance.now() - rel.startedAt;
      while (rel.nextPlain < rel.plainSlots.length) {
        const slot = rel.plainSlots[rel.nextPlain];
        if (elapsed < slot.delayMs + 1250) break;
        rel.nextPlain++;
        useSession.getState().recordLanding(slot.folderId, slot.id);
        sound.land(folderIndex.get(slot.folderId) ?? 0);
      }
      if (rel.nextPlain >= rel.plainSlots.length) rel.plainDone = true;
      checkReleaseDone();
      if (releaseRef.current === rel && !rel.done) rel.raf = requestAnimationFrame(tick);
    };
    if (!rel.plainDone) rel.raf = requestAnimationFrame(tick);
    checkReleaseDone();

    // Hard safety net: never leave the controller waiting on a missed callback.
    rel.forceTimer = window.setTimeout(() => {
      if (releaseRef.current === rel) forceFinishRelease();
    }, 6500);
  }, [checkReleaseDone, forceFinishRelease, stopRelease]);

  absorbedHandlerRef.current = () => notifyAbsorbed();
  allLandedHandlerRef.current = () => {
    const rel = releaseRef.current;
    if (!rel || rel.done) return;
    rel.animatedPending.clear();
    rel.animatedDone = true;
    checkReleaseDone();
  };

  /* ----------------------------------------------------------- field prepare */

  const prepareField = useCallback(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    const seq = ++fieldSeqRef.current;
    arrivalStartedRef.current = false;
    const s = useSession.getState();
    const ready = s.photoOrder
      .map((id) => s.photos[id])
      .filter((p) => p && p.thumbBlob && (p.status === 'ready' || p.status === 'analysed'));
    const mobile = window.innerWidth < 768;
    const cap = s.lightweight ? 48 : mobile ? 54 : 120;
    const picked = evenlyPick(ready, Math.min(cap, ready.length));
    s.setPerformance({ peakAnimated: picked.length, animatedCount: picked.length });

    fieldPromiseRef.current = (async () => {
      const bitmaps = await Promise.all(
        picked.map(async (p) => {
          try {
            return { id: p.id, bitmap: await createImageBitmap(p.thumbBlob!) };
          } catch {
            return null;
          }
        }),
      );
      const items = bitmaps.filter((b): b is ThumbSource => b !== null);
      if (seq !== fieldSeqRef.current || !sceneRef.current) {
        for (const it of items) it.bitmap.close();
        return;
      }
      sceneRef.current.loadThumbnails(items);
      for (const it of items) it.bitmap.close();
      animatedIdsRef.current = new Set(items.map((it) => it.id));
    })().catch(() => {
      animatedIdsRef.current = new Set();
    });
  }, []);

  /* ------------------------------------------------------------ phase router */

  const handlePhase = useCallback(
    (next: Phase, prev: Phase) => {
      const scene = sceneRef.current;
      if (!scene) return;
      const s = useSession.getState();
      const rendering = s.animate && !s.reducedMotion && s.sceneAvailable;
      window.clearTimeout(fadeTimerRef.current);

      switch (next) {
        case 'preparing': {
          scene.setLayout(layoutRef.current?.cx ?? window.innerWidth / 2, layoutRef.current?.cy ?? window.innerHeight / 2, layoutRef.current?.diameter ?? 400);
          scene.setEnergy(0.55);
          scene.clearThumbnails();
          prepareField();
          break;
        }
        case 'orbiting': {
          if (!rendering) return;
          scene.setEnergy(0.5);
          const mySeq = fieldSeqRef.current;
          void fieldPromiseRef.current.then(() => {
            const cur = useSession.getState();
            if (!sceneRef.current || mySeq !== fieldSeqRef.current) return;
            if (!(cur.animate && !cur.reducedMotion && cur.sceneAvailable)) return;
            if (cur.phase !== 'orbiting' && cur.phase !== 'absorbing') return;
            sceneRef.current.startArrival();
            arrivalStartedRef.current = true;
          });
          break;
        }
        case 'absorbing': {
          if (!rendering) {
            scene.clearThumbnails();
            notifyAbsorbed();
            return;
          }
          scene.setEnergy(1);
          if (!arrivalStartedRef.current) {
            scene.startArrival();
            arrivalStartedRef.current = true;
          }
          scene.startAbsorb(1100);
          break;
        }
        case 'distributing': {
          if (!rendering) {
            landAllNow();
            notifyDistributed();
            return;
          }
          scene.setEnergy(0.72);
          startDistribution();
          break;
        }
        case 'complete': {
          stopRelease();
          fieldSeqRef.current++;
          scene.setEnergy(0.22);
          scene.clearThumbnails();
          break;
        }
        case 'idle':
        case 'cancelled':
        case 'error': {
          stopRelease();
          fieldSeqRef.current++;
          scene.setEnergy(0.16);
          if (isActivePhase(prev) || prev === 'absorbing' || prev === 'distributing') {
            scene.fadeOutThumbnails();
            fadeTimerRef.current = window.setTimeout(() => {
              const cur = useSession.getState().phase;
              if (cur === 'idle' || cur === 'cancelled' || cur === 'error') sceneRef.current?.clearThumbnails();
            }, 1100);
          } else {
            scene.clearThumbnails();
          }
          break;
        }
        default:
          break;
      }
    },
    [landAllNow, prepareField, startDistribution, stopRelease],
  );

  const handleDynamicDisable = useCallback(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    const cur = useSession.getState();
    if (!isActivePhase(cur.phase)) {
      if (cur.phase === 'complete') scene.clearThumbnails();
      return;
    }
    stopRelease();
    fieldSeqRef.current++;
    scene.fadeOutThumbnails();
    if (cur.phase === 'absorbing') {
      scene.clearThumbnails();
      notifyAbsorbed();
    } else if (cur.phase === 'distributing') {
      landAllNow();
      notifyDistributed();
    }
  }, [landAllNow, stopRelease]);

  /* --------------------------------------------------------------- scene init */

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let scene: OrbitalScene;
    try {
      scene = new OrbitalScene(canvas);
    } catch {
      useSession.getState().setSceneAvailable(false);
      useSession.getState().pushToast({
        tone: 'info',
        title: '3D view unavailable on this device',
        detail: 'Sorting still works normally — the orbital illustration is shown as a flat drawing.',
      });
      // Keep read-only state access for the end-to-end tests even without WebGL.
      window.__converged = {
        ...(window.__converged ?? {}),
        getState: () => useSession.getState(),
      };
      return;
    }
    sceneRef.current = scene;
    useSession.getState().setSceneAvailable(true);

    const dpr = () => Math.min(2, window.devicePixelRatio || 1);
    const onResize = () => scene.resize(window.innerWidth, window.innerHeight, dpr());
    scene.resize(window.innerWidth, window.innerHeight, dpr());
    if (layoutRef.current) scene.setLayout(layoutRef.current.cx, layoutRef.current.cy, layoutRef.current.diameter);
    scene.setStill(stillRef.current);

    scene.onPerf = (perf: ScenePerf) => {
      useSession.getState().setPerformance({ sampledFps: Math.round(perf.fps) });
    };
    scene.onRipple = () => sound.absorb();
    scene.onAbsorbed = () => absorbedHandlerRef.current();
    scene.onAllLanded = () => allLandedHandlerRef.current();
    scene.onLand = (id, folderId) => {
      const s = useSession.getState();
      s.recordLanding(folderId, id);
      const rel = releaseRef.current;
      const idx = rel?.folderIndex.get(folderId) ?? s.folders.findIndex((f) => f.id === folderId);
      sound.land(Math.max(0, idx));
      if (rel && rel.animatedPending.delete(id)) {
        if (rel.animatedPending.size === 0) rel.animatedDone = true;
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      scene.setPointer((e.clientX / window.innerWidth) * 2 - 1, -((e.clientY / window.innerHeight) * 2 - 1), true);
    };
    const onPointerLeave = () => scene.setPointer(0, 0, false);
    window.addEventListener('resize', onResize);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('pointerleave', onPointerLeave);

    window.__converged = {
      ...(window.__converged ?? {}),
      scene,
      overlayRect: () => sceneRef.current?.getOverlayRect() ?? null,
      animatedAtlasCount: () => sceneRef.current?.field.count ?? 0,
      getState: () => useSession.getState(),
    };
    setSceneTick((t) => t + 1);

    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('pointerleave', onPointerLeave);
      window.clearTimeout(fadeTimerRef.current);
      stopRelease();
      scene.dispose();
      sceneRef.current = null;
      delete window.__converged?.scene;
    };
  }, [stopRelease]);

  /* ------------------------------------------------------------- layout sync */

  useEffect(() => {
    if (!layout) return;
    sceneRef.current?.setLayout(layout.cx, layout.cy, layout.diameter);
  }, [layout, sceneTick]);

  useEffect(() => {
    sceneRef.current?.setStill(still);
  }, [still, sceneTick]);

  /* ---------------------------------------------------------- phase subscribe */

  useEffect(() => {
    if (!sceneTick) return;
    const unsub = useSession.subscribe((state, prev) => {
      if (state.phase !== prev.phase) handlePhase(state.phase, prev.phase);
    });
    const cur = useSession.getState();
    const rendering = cur.animate && !cur.reducedMotion && cur.sceneAvailable;
    if (!rendering && isActivePhase(cur.phase)) handleDynamicDisable();
    return () => {
      unsub();
    };
  }, [sceneTick, handlePhase, handleDynamicDisable]);

  // Turning the cinematic animation off mid-sort (or enabling reduced motion)
  // must never stall processing: dismiss the visuals and let the controller finish.
  const animateOn = useSession((s) => s.animate);
  const reducedMotion = useSession((s) => s.reducedMotion);
  useEffect(() => {
    if (!sceneTick || (animateOn && !reducedMotion)) return;
    const cur = useSession.getState();
    if (isActivePhase(cur.phase)) handleDynamicDisable();
  }, [animateOn, reducedMotion, sceneTick, handleDynamicDisable]);

  useEffect(() => () => stopRelease(), [stopRelease]);

  /* ---------------------------------------------------------- overlay tracker */

  useEffect(() => {
    let raf = 0;
    const apply = (cx: number, cy: number, diameter: number) => {
      overlayRef.current?.setAttribute(
        'transform',
        `translate(${cx.toFixed(2)} ${cy.toFixed(2)}) scale(${(diameter / 860).toFixed(5)})`,
      );
    };
    if (!sceneTick || !sceneAvailable) {
      if (layoutRef.current) apply(layoutRef.current.cx, layoutRef.current.cy, layoutRef.current.diameter);
      return;
    }
    const tick = () => {
      const scene = sceneRef.current;
      if (scene) {
        const r = scene.getOverlayRect();
        apply(r.cx, r.cy, r.diameter);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [sceneTick, sceneAvailable, layout]);

  const showOverlay = Boolean(layout?.overlay) && sceneAvailable;
  const showFallback = Boolean(layout?.overlay) && !sceneAvailable;

  return (
    <>
      <canvas ref={canvasRef} className="orbital-canvas" aria-hidden="true" tabIndex={-1} />
      {showOverlay && (
        <svg
          className={`orbit-overlay${still ? ' is-still' : ''}`}
          aria-hidden="true"
          focusable="false"
        >
          <g ref={overlayRef} transform="translate(720 520) scale(0.5)">
            <OrbitArt />
          </g>
        </svg>
      )}
      {showFallback && layout && (
        <div
          className={`orbit-fallback${still ? ' is-still' : ''}`}
          style={{ left: layout.cx - layout.diameter / 2, top: layout.cy - layout.diameter / 2, width: layout.diameter, height: layout.diameter }}
          aria-hidden="true"
        >
          <div className="orbit-fallback__well" />
          <svg viewBox="-430 -430 860 860" className="orbit-fallback__svg">
            <OrbitArt />
          </svg>
        </div>
      )}
    </>
  );
}
