/** GLSL sources for the procedural black hole scene. */

export const GRID_VERTEX = /* glsl */ `
  attribute float aAlpha;
  uniform float uTime;
  varying float vAlpha;
  varying float vRadius;
  void main() {
    vec3 p = position;
    float r = length(p.xz);
    vRadius = r;
    // Almost imperceptible spacetime breathing, stronger nearer the horizon.
    float breath = smoothstep(0.95, 0.24, r);
    p.y += sin(r * 9.0 - uTime * 0.5) * 0.0028 * breath;
    vAlpha = aAlpha;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

export const GRID_FRAGMENT = /* glsl */ `
  precision highp float;
  uniform vec3 uColor;
  uniform vec3 uInnerColor;
  uniform float uTime;
  uniform float uEnergy;
  uniform float uOpacity;

  varying float vAlpha;
  varying float vRadius;

  void main() {
    float nearHorizon = smoothstep(0.78, 0.26, vRadius);
    vec3 col = mix(uColor, uInnerColor, nearHorizon * 0.85);
    float energy = 1.0 + uEnergy * 1.05;
    float pulse = 0.5 + 0.5 * sin(uTime * 1.15 - vRadius * 6.0);
    float a = vAlpha * uOpacity * energy * (0.92 + 0.10 * pulse);
    gl_FragColor = vec4(col * (0.95 + uEnergy * 0.55), a);
  }
`;

export const HORIZON_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const HORIZON_FRAGMENT = /* glsl */ `
  precision highp float;
  uniform float uTime;
  uniform float uEnergy;
  uniform float uDiscR;
  uniform float uHalf;
  uniform float uFlash;
  uniform vec4 uRipples[4];

  varying vec2 vUv;

  const vec3 GOLD = vec3(0.909, 0.788, 0.557);
  const vec3 IVORY = vec3(1.0, 0.953, 0.851);

  void main() {
    vec2 p = (vUv - 0.5) * 2.0 * uHalf;
    float r = length(p);
    float d = r - uDiscR;

    // Gentle breathing (period ~6.4 s) + phase energy.
    float breath = 0.88 + 0.12 * sin(uTime * 0.9817);
    float energy = 1.0 + uEnergy * 0.75;

    // Thin luminous event horizon.
    float core = exp(-pow(d / 0.0042, 2.0));
    // Soft exterior glow, restrained.
    float soft = exp(-max(d, 0.0) / 0.024) * step(0.0, d) * 0.30;
    float outer = exp(-max(d, 0.0) / 0.19) * step(0.0, d) * 0.055;
    // Warm ivory highlight just inside the ring, without lighting the centre.
    float inner = exp(-pow((d + 0.0045) / 0.0036, 2.0)) * 0.22;

    // Slightly brighter lower arc, as in an accretion ring lit from behind.
    float crescent = 0.78 + 0.34 * smoothstep(0.25, -0.95, p.y / max(r, 1e-4));

    vec3 col = IVORY * (core + inner * 0.9) + GOLD * (soft + outer) * (0.75 + 0.5 * crescent);
    float a = core * 1.0 + soft + outer + inner * 0.7;

    // Expanding golden ripples from absorbed photographs.
    for (int i = 0; i < 4; i++) {
      float age = uRipples[i].x;
      if (age >= 0.0) {
        float rr = uDiscR + 0.012 + age * 0.44;
        float life = exp(-age * 3.1);
        float ring = exp(-pow((r - rr) / 0.011, 2.0)) * life;
        col += GOLD * ring * 1.15;
        a += ring * 0.9;
      }
    }

    a += uFlash * 0.35 * exp(-abs(d) / 0.05);
    col += IVORY * uFlash * 0.25 * exp(-abs(d) / 0.03);

    // Fade before the billboard plane's edge so it never shows a seam.
    float edgeFade = 1.0 - smoothstep(uHalf * 0.7, uHalf, r);
    gl_FragColor = vec4(col, clamp(a * breath * energy * crescent, 0.0, 1.6) * edgeFade);
  }
`;

export const STAR_VERTEX = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  attribute float aTwinkle;
  attribute float aCross;
  attribute vec3 aColor;
  uniform float uTime;
  uniform float uPixelRatio;
  varying float vAlpha;
  varying float vCross;
  varying vec3 vColor;

  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = aSize * uPixelRatio;
    // Twinkle: each star breathes on its own period (3–9 s).
    vAlpha = 0.55 + 0.45 * sin(uTime * aTwinkle + aPhase);
    vCross = aCross;
    vColor = aColor;
  }
`;

export const STAR_FRAGMENT = /* glsl */ `
  precision highp float;
  uniform float uOpacity;
  varying float vAlpha;
  varying float vCross;
  varying vec3 vColor;

  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float d = length(p) * 2.0;
    float glow = pow(smoothstep(1.0, 0.0, d), 2.6);
    // Four-point sparkle for the few highlighted stars.
    vec2 ap = abs(p) * 2.0;
    float spikeX = smoothstep(0.07, 0.0, ap.y) * pow(smoothstep(1.0, 0.0, ap.x), 2.2);
    float spikeY = smoothstep(0.07, 0.0, ap.x) * pow(smoothstep(1.0, 0.0, ap.y), 2.2);
    float cross = max(spikeX, spikeY);
    float shape = mix(glow, max(glow * 0.55, cross), vCross);
    float a = shape * (0.45 + 0.55 * vAlpha) * uOpacity;
    gl_FragColor = vec4(vColor, a);
  }
`;

export const THUMB_VERTEX = /* glsl */ `
  attribute vec3 aOffset;
  attribute vec4 aParams; // scale, rotation, opacity, atlasIndex
  attribute vec4 aFx;     // absorb, blur, highlight, unused

  varying vec2 vUv;
  varying float vOpacity;
  varying float vAtlas;
  varying vec4 vFx;

  void main() {
    float s = aParams.x;
    float rot = aParams.y;
    float c = cos(rot);
    float sn = sin(rot);
    vec2 q = position.xy * s;
    q = vec2(q.x * c - q.y * sn, q.x * sn + q.y * c);

    // Camera-facing billboard in world space.
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    vec3 world = aOffset + right * q.x + up * q.y;

    vUv = uv;
    vOpacity = aParams.z;
    vAtlas = aParams.w;
    vFx = aFx;

    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }
`;

export const THUMB_FRAGMENT = /* glsl */ `
  precision highp float;
  uniform sampler2D uAtlas;
  uniform vec2 uAtlasGrid;
  uniform float uTime;

  varying vec2 vUv;
  varying float vOpacity;
  varying float vAtlas;
  varying vec4 vFx;

  float sdRoundBox(vec2 p, vec2 b, float r) {
    vec2 q = abs(p) - b + r;
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
  }

  void main() {
    float index = floor(vAtlas + 0.5);
    float col = mod(index, uAtlasGrid.x);
    // CanvasTexture flips Y, so row 0 (top of the atlas canvas) is at v = 1.
    float row = (uAtlasGrid.y - 1.0) - floor(index / uAtlasGrid.x);
    vec2 cell = vec2(1.0) / uAtlasGrid;

    float absorb = vFx.x;
    float blur = vFx.y;

    // Gravitational pinch + gentle wave distortion as a photo crosses the horizon.
    vec2 uv = vUv;
    float pinch = 1.0 - absorb * 0.26;
    uv = (uv - 0.5) / pinch + 0.5;
    uv.x += absorb * 0.055 * sin((uv.y - 0.5) * 7.5 + uTime * 10.0);
    uv.y += absorb * 0.03 * cos((uv.x - 0.5) * 5.0 - uTime * 7.0);

    float inset = 2.0 / 128.0;
    vec2 safeUv = clamp(uv, inset, 1.0 - inset);
    vec2 base = vec2(col, row);

    vec3 tex;
    if (blur > 0.01) {
      float o = blur * 0.05;
      vec3 t1 = texture2D(uAtlas, (base + clamp(safeUv + vec2(o, 0.0), inset, 1.0 - inset)) * cell).rgb;
      vec3 t2 = texture2D(uAtlas, (base + safeUv) * cell).rgb;
      vec3 t3 = texture2D(uAtlas, (base + clamp(safeUv - vec2(o, 0.0), inset, 1.0 - inset)) * cell).rgb;
      tex = t1 * 0.3 + t2 * 0.4 + t3 * 0.3;
    } else {
      tex = texture2D(uAtlas, (base + safeUv) * cell).rgb;
    }

    // Rounded card mask.
    vec2 p = vUv - 0.5;
    float aa = 0.016;
    float rr = sdRoundBox(p, vec2(0.5) - 0.01, 0.11);
    float mask = 1.0 - smoothstep(-aa, aa, rr);

    // Thin warm translucent border.
    float borderRing = smoothstep(-0.075, -0.055, rr) * (1.0 - smoothstep(-0.012, 0.004, rr));
    float edgeLine = exp(-pow((rr + 0.03) / 0.012, 2.0));
    vec3 gold = vec3(0.96, 0.87, 0.70);
    vec3 col3 = tex;
    col3 = mix(col3, gold, borderRing * 0.16);
    col3 += gold * edgeLine * (0.22 + vFx.z * 0.55);

    // Restrained inner vignette keeps small thumbnails legible.
    col3 *= 1.0 - 0.12 * smoothstep(0.22, 0.72, length(p));
    col3 += gold * vFx.z * 0.22;

    float a = mask * vOpacity;
    // Soft dark halo outside the card (reads as a shadow on the dark scene).
    float halo = (1.0 - smoothstep(0.0, 0.085, rr)) * (1.0 - mask) * 0.38 * vOpacity;
    float outA = clamp(a + halo, 0.0, 1.0);
    vec3 outC = col3 * (a / max(outA, 1e-4));

    gl_FragColor = vec4(outC, outA);
    #include <colorspace_fragment>
  }
`;
