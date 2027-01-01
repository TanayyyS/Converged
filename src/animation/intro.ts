import { duration, prelude, revealAt, smooth } from '@/graphics/blackhole';
import { sound } from '@/audio/soundEngine';

const key = 'converged.intro';
export const replayIntro = () => window.dispatchEvent(new Event('replay-intro'));
export function frameIndex(seconds: number) {
  return seconds >= 11 ? null : Math.max(0, Math.floor(seconds * 30));
}
function firstVisit() {
  if (location.hash || matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  try {
    const seen = sessionStorage.getItem(key);
    sessionStorage.setItem(key, 'seen');
    return !seen;
  } catch {
    return true;
  }
}

export function opening(mark: HTMLElement, request: () => void) {
  const video = mark.querySelector('video')!;
  const body = document.body;
  const params = new URLSearchParams(location.search);
  const freeze = import.meta.env.DEV && params.has('frame') ? Number(params.get('frame')) : undefined;
  let t = duration,
    generation = 0,
    callback = 0,
    playing = false,
    paused = false;
  let origin = 0,
    lastPTS = -1;
  let waitingSince = 0,
    lastTime = -1,
    previous = 0;
  let frozen = freeze !== undefined && Number.isFinite(freeze);
  const stop = () => {
    generation++;
    if (callback) video.cancelVideoFrameCallback?.(callback);
    callback = 0;
    video.pause();
    playing = false;
    sound.fade();
  };
  const finish = (reveal = false) => {
    if (t >= duration && !body.dataset.intro) return;
    stop();
    frozen = false;
    t = reveal ? revealAt : duration;
    paused = false;
    if (reveal) body.dataset.intro = 'reveal';
    else delete body.dataset.intro;
    if (mark.contains(document.activeElement)) document.querySelector('main')?.focus({ preventScroll: true });
    mark.hidden = true;
    request();
  };
  const failure = () => {
    if (t < revealAt) finish();
  };
  const ended = () => {
    if (playing && video.ended) request();
  };
  function play(now: number) {
    origin = now - video.currentTime * 1000;
    lastPTS = -1;
    const token = generation;
    playing = true;
    lastTime = -1;
    if (video.requestVideoFrameCallback) {
      const inspect: VideoFrameRequestCallback = (_, frame) => {
        if (token !== generation || !playing) return;
        lastPTS = frame.mediaTime;
        callback = video.requestVideoFrameCallback(inspect);
      };
      callback = video.requestVideoFrameCallback(inspect);
    }
    video.playbackRate = 1;
    void video.play().catch(() => {
      if (token === generation) failure();
    });
  }
  function begin() {
    stop();
    t = 0;
    paused = false;
    previous = 0;
    waitingSince = 0;
    body.dataset.intro = 'opening';
    mark.hidden = false;
    mark.style.setProperty('--brand-opacity', '0');
    video.style.visibility = 'hidden';
    video.muted = true;
    if (!video.src || video.error) video.src = '/bend.mp4';
    else video.currentTime = 0;
    request();
  }
  function tick(now: number) {
    if (t >= duration || paused) return t;
    const delta = previous ? Math.max(0, (now - previous) / 1000) : 0;
    if (!previous && !t && !frozen) sound.mark();
    previous = now;
    if (t >= revealAt) {
      t = Math.min(duration, t + delta);
      if (t >= duration) delete body.dataset.intro;
      return t;
    }
    if (t < prelude) {
      t = frozen ? prelude : Math.min(prelude, t + delta);
      mark.style.setProperty('--name', String(smooth((t - 0.5) / 0.22)));
      mark.style.setProperty('--brand-opacity', String(smooth(t / 0.145) * (1 - smooth((t - 0.99) / 0.2))));
      if (t < prelude) return t;
    }
    // A loaded first picture is held offscreen through the prelude. The
    // element's own PTS clock stops on stalls and background suspension.
    if (playing && video.ended) {
      finish(true);
      return t;
    }
    if (video.readyState >= (playing || frozen ? 2 : 3) && !video.seeking) {
      if (frozen) {
        if (freeze! >= 11) {
          finish(true);
          return t;
        }
        if (Math.abs(video.currentTime - freeze!) > 0.001) {
          video.currentTime = freeze!;
          return t;
        }
      } else if (!playing) play(now);
      const elapsed = video.currentTime;
      // Sample the active presentation clock as well as the media clock.
      // Some engines queue ended a refresh after the final display slot.
      // Quantise the refresh clock to milliseconds so a nominal 11 s refresh
      // (e.g. 10999.56 ms) doesn't hold the last picture for an extra tick.
      if (!frozen && (lastPTS >= 329 / 30 || elapsed >= 329 / 30) && Math.round(now - origin) >= 11000) {
        finish(true);
        return t;
      }
      if (!frozen && now - origin - elapsed * 1000 > 90) origin = now - elapsed * 1000;
      const frame = frameIndex(elapsed);
      if (frame === null || video.ended) {
        finish(true);
        return t;
      }
      if (elapsed !== lastTime) {
        waitingSince = now;
        lastTime = elapsed;
      }
      t = prelude + elapsed;
      video.style.visibility = 'visible';
      video.style.setProperty('--fit', String(smooth((elapsed - 7.4) / 3.25)));
      if (!frozen && video.readyState >= 3) sound.opening(elapsed);
    }
    if (!waitingSince) waitingSince = now;
    if (!frozen && now - waitingSince > 8000) failure();
    return t;
  }
  function suspend() {
    previous = waitingSince = 0;
    if (t < revealAt) stop();
  }
  function keydown(e: KeyboardEvent) {
    if (t >= revealAt) return;
    if (e.key === 'Escape') {
      finish();
      return;
    }
    if (e.code === 'Space' && !mark.contains(e.target as Node)) {
      e.preventDefault();
      if (!e.repeat) {
        paused = !paused;
        suspend();
        request();
      }
    }
  }
  const interrupt = () => {
    if (t < duration) finish();
  };
  const stalled = () => {
    if (playing && video.currentTime > 0) {
      sound.fade();
    }
  };
  video.addEventListener('seeked', request);
  video.addEventListener('error', failure);
  video.addEventListener('ended', ended);
  video.addEventListener('waiting', stalled);
  window.addEventListener('keydown', keydown);
  const events = ['wheel', 'touchmove', 'hashchange', 'dragenter', 'pagehide'];
  events.forEach((e) => window.addEventListener(e, interrupt, { passive: true }));
  if (frozen || firstVisit()) begin();
  return {
    tick,
    interrupt,
    suspend,
    get active() {
      return t < revealAt;
    },
    get paused() {
      return paused || frozen;
    },
    replay() {
      frozen = false;
      begin();
    },
    destroy() {
      stop();
      delete body.dataset.intro;
      video.removeEventListener('seeked', request);
      video.removeEventListener('error', failure);
      video.removeEventListener('ended', ended);
      video.removeEventListener('waiting', stalled);
      window.removeEventListener('keydown', keydown);
      events.forEach((e) => window.removeEventListener(e, interrupt));
      video.removeAttribute('src');
      video.load();
    },
  };
}
