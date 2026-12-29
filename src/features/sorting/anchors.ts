/** DOM registry of folder drop targets, measured by the animation director. */

const anchors = new Map<string, HTMLElement>();

export function registerFolderAnchor(id: string, el: HTMLElement | null): () => void {
  if (!el) return () => {};
  anchors.set(id, el);
  return () => {
    if (anchors.get(id) === el) anchors.delete(id);
  };
}

export type AnchorPoint = { x: number; y: number; visible: boolean };

/** Viewport-relative CSS pixel point for a folder's drop target. */
export function folderAnchorPoint(id: string): AnchorPoint | null {
  const el = anchors.get(id);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return null;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const x = Math.min(vw - 12, Math.max(12, r.left + r.width / 2));
  const y = Math.min(vh - 12, Math.max(12, r.top + r.height / 2));
  const visible = r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw;
  return { x, y, visible };
}

/** Fallback targets laid out evenly when a folder card is scrolled off-screen. */
export function fallbackAnchorPoint(index: number, total: number): AnchorPoint {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const mobile = vw < 1024;
  if (mobile) {
    const cols = 2;
    const idx = index % Math.max(1, cols * 2);
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    return { x: vw * (col === 0 ? 0.28 : 0.72), y: vh * 0.7 + row * 46, visible: false };
  }
  const left = index % 2 === 0;
  const n = Math.ceil(total / 2);
  const slot = Math.floor(index / 2);
  return {
    x: left ? vw * 0.2 : vw * 0.8,
    y: vh * (n <= 1 ? 0.5 : 0.28 + (slot / Math.max(1, n - 1)) * 0.46),
    visible: false,
  };
}

export function clearFolderAnchors(): void {
  anchors.clear();
}
