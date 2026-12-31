import fragment from './horizon.frag?raw';
import { streams } from './streams';

export type Field = { x: number; y: number; d: number };
export const duration = 3.65;
const smooth = (n: number) => {
  const t = Math.max(0, Math.min(1, n));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

// Frame the left junction first. Logarithmic zoom keeps the perceived
// withdrawal continuous over the large difference in magnification.
export function camera(field: Field, w: number, h: number, t: number) {
  const reveal = smooth((t - 3.05) / 0.35);
  const withdraw = smooth((t - 1.78) / 1.4);
  const pose = Math.max(field.d, Math.min(w * 0.376, h * 0.681), Math.min(w * 0.8, h * 0.54));
  const zoom = Math.exp(mix(Math.log(Math.min(Math.max(w * 1.55, h * 1.2), h * 2.8)), Math.log(pose), withdraw));
  const pan = smooth((t - 2.25) / 0.92);
  return {
    x: mix(w * 0.5 + zoom * (0.538 * (1 - pan) + 0.018 * pan), field.x, reveal),
    y: mix(h * 0.51 + zoom * (0.103 * (1 - pan) + 0.026 * pan), field.y, reveal),
    d: mix(zoom, field.d, reveal),
  };
}

export function horizon(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    powerPreference: 'low-power',
  });
  if (!gl) return;
  const program = gl.createProgram()!;
  for (const [kind, source] of [
    [
      gl.VERTEX_SHADER,
      `#version 300 es
 void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}`,
    ],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(kind)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    if (import.meta.env.DEV) console.warn(gl.getProgramInfoLog(program));
    gl.deleteProgram(program);
    return;
  }
  gl.useProgram(program);
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, streams());
  gl.generateMipmap(gl.TEXTURE_2D);
  const location = (name: string) => gl.getUniformLocation(program, name);
  const centre = location('centre'),
    size = location('size'),
    clock = location('clockTime'),
    scale = location('scale'),
    intro = location('intro'),
    energy = location('pull'),
    pitch = location('pitch');
  return {
    draw(f: Field, time: number, t: number, pull: number, dpr: number) {
      const { width, height } = canvas;
      gl.viewport(0, 0, width, height);
      gl.uniform2f(size, width, height);
      gl.uniform2f(centre, f.x * dpr, f.y * dpr);
      gl.uniform1f(scale, (f.d * dpr) / 710);
      gl.uniform1f(clock, time);
      gl.uniform1f(intro, t);
      gl.uniform1f(energy, pull);
      gl.uniform1f(pitch, Math.max(3.6, Math.min(5.5, f.d * 0.00775)) * dpr);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      gl.deleteTexture(tex);
      gl.deleteProgram(program);
    },
  };
}
