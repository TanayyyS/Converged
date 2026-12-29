/**
 * World-space constants shared by the black hole, the orbit overlay and the
 * thumbnail field. Units are arbitrary "world units"; the camera turns them
 * into pixels.
 */
export const CAMERA = {
  fov: 36,
  posY: 1.32,
  posZ: 5.75,
  lookY: 0,
};

/** Radius of the outer orbital illustration (broken perimeter circle). */
export const ILLUS_R = 1.06;
/** Outer radius of the spacetime wireframe funnel. */
export const GRID_R = 0.95;
/** Inner radius of the wireframe (just outside the singularity). */
export const GRID_INNER = 0.236;
/** Singularity radius: diameter ≈ 21% of the full illustration diameter. */
export const DISC_R = 0.222;
/** Depth of the gravitational funnel at the centre. */
export const FUNNEL_D = 0.4;
/** Thumbnail orbital floor — closest approach to the horizon. */
export const ORBIT_R_MIN = 0.262;

/** Smooth, bounded radial depth function for the funnel surface. */
export function funnelDepth(r: number): number {
  const t = Math.min(1, Math.max(0, r / GRID_R));
  const k = 1 - t * t;
  return -FUNNEL_D * k * k;
}

/** Camera distance to the world origin. */
export const CAMERA_DIST = Math.hypot(CAMERA.posY, CAMERA.posZ);

/** Visible world height at the z = 0 plane for a given viewport aspect. */
export function visibleHeightAtOrigin(): number {
  return 2 * CAMERA_DIST * Math.tan((CAMERA.fov * Math.PI) / 360);
}

/** On-screen diameter of the full illustration in pixels for a canvas height. */
export function illustrationDiameterPx(canvasHeight: number): number {
  return ((2 * ILLUS_R) / visibleHeightAtOrigin()) * canvasHeight;
}
