// Optical density map in a 2200 × 1060 plate. The origin is the centre of
// the shadow. Each contour follows the back rim, cusp and near edge in turn.
export function streams() {
  const plate = document.createElement('canvas');
  plate.width = 3300;
  plate.height = 1590;
  const ctx = plate.getContext('2d', { alpha: false })!;
  ctx.scale(1.5, 1.5);
  ctx.translate(1100, 530);
  ctx.globalCompositeOperation = 'lighter';
  let seed = 537;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  function ribbon(path: Path2D, width: number, power: number, lower = false) {
    const tint = ctx.createLinearGradient(-1100, 0, 1100, 0);
    for (const [x, v] of [
      [-1100, 0],
      [-760, 0.09],
      [-540, 0.47],
      [-398, 0.97],
      [-346, 1],
      [-250, 0.86],
      [-65, 0.68],
      [82, 0.53],
      [275, 0.34],
      [350, 0.41],
      [550, 0.23],
      [790, 0.08],
      [1100, 0],
    ]) {
      const value = Math.min(255, Math.round(255 * power * v * (lower && x > 0 ? 0.75 : 1)));
      tint.addColorStop((x + 1100) / 2200, 'rgb(' + value + ',' + value + ',' + value + ')');
    }
    ctx.strokeStyle = tint;
    ctx.lineWidth = width;
    ctx.stroke(path);
  }
  // Lensing progressively flattens the wider, more distant streams.
  function disk(t: number, offset = 0) {
    const path = new Path2D();
    const b = Math.max(t, 0);
    const h = 352 + 98 * b + offset;
    const w = 329 + 590 * b + offset;
    const wing = b;
    const near = 41 + 118 * b + offset * 0.42;
    path.moveTo(0, -h);
    path.bezierCurveTo(-207 - b * 78, -h - 3, -280 - b * 85, -192 - b * 98, -309 - b * 211, -140 - b * 37);
    path.bezierCurveTo(-338 - b * 337, -88 + b * 24, -w, -101 - b * 34, -w, -71 - b * 16);
    path.bezierCurveTo(-w, -13 + b * 30, -149 - b * 270, near - 15, 47, near);
    path.bezierCurveTo(224 + b * 240, near + 12, w + 4, near + 7, w, 1 + 85 * b);
    path.bezierCurveTo(w - 3, -55 + 70 * b, 317 + b * 350, -122 - b * 8, 275 + 181 * wing, -194 - b * 10);
    path.bezierCurveTo(219 + b * 56, -280, 127 + b * 76, -h + 2, 0, -h);
    return path;
  }
  // A dim secondary image below the equatorial disk.
  function arc(o: number) {
    const p = new Path2D();
    p.moveTo(-347 - o, -53);
    p.bezierCurveTo(-373 - o, 138, -226 - o, 343 + o, 0, 356 + o);
    p.bezierCurveTo(198, 368 + o, 331 + o, 221, 357 + o, 21);
    return p;
  }
  for (let i = 0; i < 75; i++) ribbon(arc(random() ** 2 * 62), 1 + random() * 6, 0.01 + random() * 0.023, true);
  for (const [off, width, gain] of [
    [3, 20, 0.08],
    [0, 9, 0.32],
    [-3, 2, 0.18],
    [15, 3, 0.16],
    [32, 7, 0.13],
    [38, 2, 0.13],
  ]) {
    ribbon(arc(off), width, gain, true);
  }
  for (let i = 0; i < 125; i++) {
    const layer = random() ** 1.6 * 1.35;
    ribbon(disk(layer, random() * 13), random() * 18 + 4, 0.005 + random() * 0.011);
  }
  for (const [layer, width, gain] of [
    [1.04, 9, 0.12],
    [0.89, 38, 0.15],
    [0.66, 12, 0.17],
    [0.58, 31, 0.24],
    [0.48, 7, 0.16],
    [0.31, 12, 0.16],
    [0.246, 8, 0.5],
    [0.218, 2, 0.43],
    [0.16, 32, 0.12],
    [0.09, 5, 0.21],
    [0.062, 29, 0.37],
    [0.026, 20, 0.26],
    [0.012, 8, 0.31],
    [0.004, 2, 0.36],
  ]) {
    const drift = Math.min(width, 9);
    for (let j = 0; j < 8; j++)
      ribbon(
        disk(layer + ((random() - 0.5) * width) / 440, (random() - 0.5) * drift),
        width * (0.18 + random() * 0.43),
        gain * (layer > 0.4 ? 0.15 : 0.21),
      );
  }
  // Dust funnels into the pinch from both sides, leaving the shadow untouched.
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    for (let j = 0; j < 90; j++) {
      const t = random();
      const p = new Path2D();
      p.moveTo(1150, (t - 0.5) * 530 + side * 140);
      p.bezierCurveTo(
        600,
        (t - 0.5) * 310 + side * 68,
        518,
        -6 + side * 44,
        348 + Math.abs(t - 0.5) * 105,
        side * 47 - 24 + (t - 0.5) * 118,
      );
      ribbon(p, random() * 19 + 1, 0.007 + random() * 0.01);
    }
    ctx.restore();
  }
  return plate;
}
