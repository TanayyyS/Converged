import fragment from './horizon.frag?raw';
import { feed, launchRate, project, radialBands, tau, viewpoint } from './streams';

export type Field = { x: number; y: number; d: number };
export const prelude = 1.2;
export const revealAt = prelude + 11;
export const duration = revealAt + 0.72;
export function smooth(t: number) {
  const s = Math.min(1, Math.max(0, t));
  return s * s * (3 - 2 * s);
}
export function camera(field: Field, w: number, h: number, t: number) {
  const k = 1 - (1 - smooth((t - revealAt) / (duration - revealAt))) ** 3;
  const width = Math.min(w, (h * 1918) / 1052);
  const x = w * 0.5 + width * 0.064,
    y = h * 0.5 + width * 0.025;
  return { x: x + (field.x - x) * k, y: y + (field.y - y) * k, d: width * 0.37 + (field.d - width * 0.37) * k };
}

const vertex = `#version 300 es
layout(location=0) in vec2 point;
layout(location=1) in vec3 material;
uniform vec2 centre;
uniform vec2 scale;
out vec3 coords;
void main(){
 gl_Position=vec4(centre+point*scale,0.,1.);
 coords=material;
}`;

export function horizon(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    depth: false,
    antialias: false,
    powerPreference: 'low-power',
  });
  if (!gl) return;
  const program = gl.createProgram()!;
  for (const [kind, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const s = gl.createShader(kind)!;
    gl.shaderSource(s, source);
    gl.compileShader(s);
    gl.attachShader(program, s);
    gl.deleteShader(s);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn(gl.getProgramInfoLog(program));
    gl.deleteProgram(program);
    return;
  }
  gl.useProgram(program);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE);
  gl.clearColor(16 / 255, 16 / 255, 16 / 255, 1);
  const mesh = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, mesh);
  const data = new Float32Array(2 * 5 * 260);
  gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 20, 0);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 20, 8);
  const [centre, scale, pitch, clock, energy, flow] = ['centre', 'scale', 'pitch', 'clockTime', 'pull', 'flow'].map(
    (name) => gl.getUniformLocation(program, name),
  );
  const quiet = import.meta.env.DEV && new URLSearchParams(location.search).has('geometry');
  gl.uniform1f(flow, quiet ? 0 : 1);
  return {
    draw(f: Field, time: number, pull: number, dpr: number) {
      const { width, height } = canvas;
      gl.viewport(0, 0, width, height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(centre, (2 * f.x * dpr) / width - 1, 1 - (2 * f.y * dpr) / height);
      gl.uniform2f(scale, (2 * f.d * dpr) / width, (-2 * f.d * dpr) / height);
      gl.uniform1f(pitch, Math.max(2.2, Math.min(5.6, f.d * 0.009) * dpr));
      gl.uniform1f(energy, pull);
      const view = viewpoint(time);
      const steps = f.d * dpr < 300 ? 104 : 224;
      // Separate meshes for the primary and lensed secondary images. Never
      // close a strip across the shadow. Gas velocity is independent of yaw.
      for (const [radius, half, power, kind = 0] of bands) {
        const n = kind === 2 ? 40 : kind === 1 ? steps / 2 : steps;
        let prevX = 0,
          prevY = 0;
        for (let i = 0; i <= n + 1; i++) {
          const s = i / n;
          const p = kind === 2 ? feed(s, launchRate) : { radius, angle: kind === 1 ? Math.PI * (1 + s) : tau * s };
          const { x, y } = project(p, view, kind === 1);
          if (i) {
            const j = (i - 1) * 10;
            const dx = x - (i === 1 ? prevX : (data[j - 10] + data[j - 5]) * 0.5);
            const dy = y - (i === 1 ? prevY : (data[j - 9] + data[j - 4]) * 0.5);
            const a = kind === 2 ? feed((i - 1) / n, launchRate).angle : p.angle - (kind === 1 ? Math.PI : tau) / n;
            const left = (1 - Math.cos(a + 0.36 * Math.sin(view.yaw))) * 0.5;
            const beam = 0.475 + 0.14 * left + 0.62 * left ** 6;
            const end =
              kind === 1
                ? smooth(Math.min(s, 1 - s) * 6)
                : kind === 2
                  ? smooth(s * 8) * (1 - smooth((s - 0.77) * 4.3))
                  : 1;
            const roll = Math.sin(3 * (a + view.yaw) + radius * 3);
            const spread =
              ((half * (1 + 0.19 * roll) + 0.0006) *
                (kind === 2 ? 1 : 0.075 + 0.925 * smooth(Math.abs(Math.sin(a)) * 3.4))) /
              Math.max(0.00001, Math.hypot(dx, dy));
            for (let k = 0; k < 2; k++) {
              const index = j + 5 * k,
                sign = k * 2 - 1;
              data[index] = prevX - dy * spread * sign;
              data[index + 1] = prevY + dx * spread * sign;
              data[index + 2] = a + view.yaw;
              data[index + 3] = sign;
              const light = kind === 0 ? 0.85 - 0.15 * Math.tanh(10 * Math.sin(a)) : 1;
              data[index + 4] = beam * power * end * (1 + 0.12 * roll) * light;
            }
          }
          prevX = x;
          prevY = y;
        }
        gl.uniform1f(clock, time * (0.47 / radius) ** 1.5);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, (n + 1) * 10);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, (n + 1) * 2);
      }
    },
    dispose() {
      gl.deleteBuffer(mesh);
      gl.deleteProgram(program);
    },
  };
}

const bands = [
  [0.47, 0.065, 0.18, 1],
  [0.468, 0.015, 0.82, 1],
  [0.486, 0.005, 0.51, 1],
  [0.505, 0.011, 0.4, 1],
  [0.47, 0.084, 0.12],
  [0.57, 0.115, 0.12],
  [0.78, 0.099, 0.106],
  [1, 0.128, 0.057],
  ...radialBands,
  [0.85, 0.052, 0.095, 2],
  [0.85, 0.008, 0.48, 2],
];
