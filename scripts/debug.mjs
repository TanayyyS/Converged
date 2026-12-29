import { chromium } from 'playwright';

const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto('http://localhost:4173', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
const info = await page.evaluate(() => {
  const s = window.__converged?.scene;
  if (!s) return { noScene: true, keys: Object.keys(window.__converged ?? {}) };
  const cam = s.camera;
  const canvas = document.querySelector('.orbital-canvas');
  const r = canvas.getBoundingClientRect();
  const v = new (window.__THREE?.Vector3 ?? Object)();
  return {
    keys: Object.keys(s),
    zoom: s.zoom,
    targetZoom: s.targetZoom,
    targetDiameter: s.targetDiameter,
    centerX: s.centerX,
    centerY: s.centerY,
    targetX: s.targetX,
    targetY: s.targetY,
    layoutInit: s.layoutInit,
    cssW: s.cssW,
    cssH: s.cssH,
    dpr: s.dpr,
    width: s.width,
    height: s.height,
    camZoom: cam.zoom,
    camAspect: cam.aspect,
    camFov: cam.fov,
    camPos: cam.position.toArray(),
    camQuat: cam.quaternion.toArray(),
    camView: cam.view,
    proj: Array.from(cam.projectionMatrix.elements),
    overlay: s.getOverlayRect(),
    canvas: { attrW: canvas.width, attrH: canvas.height, cssW: r.width, cssH: r.height, left: r.left, top: r.top },
    pixelRatio: s.renderer.getPixelRatio(),
    glViewport: Array.from(s.renderer.getContext().getParameter(s.renderer.getContext().VIEWPORT)),
  };
});
console.log(JSON.stringify(info, null, 1));
await browser.close();
