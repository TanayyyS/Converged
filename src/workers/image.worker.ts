/// <reference lib="webworker" />
/**
 * Per-image analysis worker.
 * Everything here is local: SHA-256 of the original bytes, EXIF metadata,
 * a 192 px thumbnail, a 64-bit difference hash and colour/structure statistics
 * used by duplicate detection and the interpretable screenshot/document signals.
 * The original File is never modified; the full-resolution bitmap is released
 * as soon as the downscaled copies are drawn.
 */
import exifr from 'exifr';
import type { ColorStats } from '@/types/photo';

type AnalyseRequest = { id: string; file: File };

type AnalyseOk = {
  id: string;
  ok: true;
  sha256: string;
  dhash: string;
  width: number;
  height: number;
  thumbBlob: Blob;
  previewBlob: Blob;
  thumbBitmap: ImageBitmap;
  stats: ColorStats;
  sharpness: number;
  dateTaken: number | null;
  gps: { lat: number; lon: number } | null;
  camera?: string;
};

type AnalyseErr = {
  id: string;
  ok: false;
  code: 'unsupported' | 'corrupt' | 'too_large' | 'unreadable';
  message: string;
};

type AnalyseResponse = AnalyseOk | AnalyseErr;

const ctx = self as unknown as DedicatedWorkerGlobalScope;

const SUPPORTED_MIME = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/avif']);
const EXT_MIME: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  jfif: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  avif: 'image/avif',
  heic: 'image/heic',
  heif: 'image/heif',
  gif: 'image/gif',
  bmp: 'image/bmp',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  svg: 'image/svg+xml',
};

const MAX_PIXELS = 180_000_000;

function sniff(bytes: Uint8Array): string | null {
  if (bytes.length < 12) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
  const ascii = (o: number, n: number) => String.fromCharCode(...bytes.subarray(o, o + n));
  if (ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') return 'image/webp';
  if (ascii(4, 4) === 'ftyp') {
    const brand = ascii(8, 4).toLowerCase();
    const compatible = ascii(16, Math.min(32, bytes.length - 16)).toLowerCase();
    if (brand.startsWith('avif') || brand.startsWith('avis') || compatible.includes('avif')) return 'image/avif';
    if (/heic|heix|hevc|hevx|mif1|msf1/.test(brand + compatible)) return 'image/heic';
    if (brand.startsWith('mif1') || brand.startsWith('msf1')) return 'image/heif';
  }
  if (ascii(0, 3) === 'GIF') return 'image/gif';
  if (ascii(0, 2) === 'BM') return 'image/bmp';
  if (bytes[0] === 0x49 && bytes[1] === 0x49) return 'image/tiff';
  if (bytes[0] === 0x4d && bytes[1] === 0x4d) return 'image/tiff';
  return null;
}

function resolveType(file: File, bytes: Uint8Array): string {
  const ext = file.name.toLowerCase().split('.').pop() ?? '';
  const byExt = EXT_MIME[ext];
  const byName = file.type?.toLowerCase();
  if (byName && SUPPORTED_MIME.has(byName)) return byName === 'image/jpg' ? 'image/jpeg' : byName;
  if (byExt && SUPPORTED_MIME.has(byExt)) return byExt;
  // Trust magic bytes over a missing or misleading type/extension.
  const sniffed = sniff(bytes);
  if (sniffed && SUPPORTED_MIME.has(sniffed)) return sniffed;
  return sniffed ?? byExt ?? byName ?? 'application/octet-stream';
}

function unsupportedMessage(type: string): string {
  if (type === 'image/heic' || type === 'image/heif') {
    return 'HEIC/HEIF photos are not decoded by this browser. Export them as JPEG first.';
  }
  if (type === 'image/gif') return 'Animated GIFs are not supported yet — only still photos.';
  if (type === 'image/svg+xml') return 'SVG graphics are not photographs and are skipped.';
  if (type.startsWith('image/'))
    return `${type.replace('image/', '').toUpperCase()} files are not supported by this build.`;
  return 'This file is not a supported image format.';
}

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

function rgbaToStats(data: Uint8ClampedArray, size: number): { stats: ColorStats; sharpness: number } {
  const n = size * size;
  const lum = new Float32Array(n);
  let sumSat = 0;
  let sumGreen = 0;
  let sumBlue = 0;
  let sumLum = 0;
  let sumRG = 0;
  const rg: number[] = [];
  const yb: number[] = [];

  for (let i = 0; i < n; i++) {
    const r = data[i * 4] / 255;
    const g = data[i * 4 + 1] / 255;
    const b = data[i * 4 + 2] / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    lum[i] = l;
    sumLum += l;
    sumSat += max === 0 ? 0 : (max - min) / max;
    sumGreen += g - r;
    sumBlue += b - r;
    sumRG += r - g;
    rg.push(r - g);
    yb.push(0.5 * (r + g) - b);
  }
  const mean = sumLum / n;

  // Hasler–Süsstrunk colourfulness
  const meanRG = sumRG / n;
  let varRG = 0;
  let meanYB = 0;
  for (let i = 0; i < n; i++) meanYB += yb[i];
  meanYB /= n;
  for (let i = 0; i < n; i++) varRG += (rg[i] - meanRG) ** 2;
  let varYB = 0;
  for (let i = 0; i < n; i++) varYB += (yb[i] - meanYB) ** 2;
  const colorfulness = Math.min(
    1,
    (Math.sqrt(varRG / n + varYB / n) + 0.3 * Math.sqrt(meanRG ** 2 + meanYB ** 2)) / 1.2,
  );

  // Sobel edge density on luminance
  let edges = 0;
  let considered = 0;
  for (let y = 1; y < size - 1; y++) {
    for (let x = 1; x < size - 1; x++) {
      const i = y * size + x;
      const gx =
        -lum[i - size - 1] -
        2 * lum[i - 1] -
        lum[i + size - 1] +
        lum[i - size + 1] +
        2 * lum[i + 1] +
        lum[i + size + 1];
      const gy =
        -lum[i - size - 1] -
        2 * lum[i - size] -
        lum[i - size + 1] +
        lum[i + size - 1] +
        2 * lum[i + size] +
        lum[i + size + 1];
      const mag = Math.hypot(gx, gy);
      if (mag > 0.35) edges++;
      considered++;
    }
  }
  const edgeDensity = considered ? edges / considered : 0;

  // Flat ratio: proportion of 4×4 blocks with very low luminance variance
  const block = 4;
  let flatBlocks = 0;
  let totalBlocks = 0;
  for (let by = 0; by < size; by += block) {
    for (let bx = 0; bx < size; bx += block) {
      let m = 0;
      const vals: number[] = [];
      for (let y = by; y < by + block && y < size; y++) {
        for (let x = bx; x < bx + block && x < size; x++) {
          const v = lum[y * size + x];
          vals.push(v);
          m += v;
        }
      }
      m /= vals.length;
      let vsum = 0;
      for (const v of vals) vsum += (v - m) ** 2;
      const variance = vsum / vals.length;
      if (variance < 0.0009) flatBlocks++;
      totalBlocks++;
    }
  }
  const flatRatio = totalBlocks ? flatBlocks / totalBlocks : 0;

  // Sharpness: variance of the 4-neighbour Laplacian, normalised
  let lapSum = 0;
  let lapSq = 0;
  let count = 0;
  for (let y = 1; y < size - 1; y++) {
    for (let x = 1; x < size - 1; x++) {
      const i = y * size + x;
      const lap = 4 * lum[i] - lum[i - 1] - lum[i + 1] - lum[i - size] - lum[i + size];
      lapSum += lap;
      lapSq += lap * lap;
      count++;
    }
  }
  const lapMean = count ? lapSum / count : 0;
  const lapVar = count ? lapSq / count - lapMean ** 2 : 0;
  const sharpness = Math.max(0, Math.min(1, Math.sqrt(Math.max(0, lapVar)) * 4));

  return {
    stats: {
      brightness: mean,
      saturation: sumSat / n,
      edgeDensity,
      flatRatio,
      colorfulness,
      greenDominance: sumGreen / n,
      blueDominance: sumBlue / n,
    },
    sharpness,
  };
}

function computeDHash(data: Uint8ClampedArray, w: number, h: number): string {
  let bits = '';
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w - 1; x++) {
      const a = data[(y * w + x) * 4] * 0.299 + data[(y * w + x) * 4 + 1] * 0.587 + data[(y * w + x) * 4 + 2] * 0.114;
      const b =
        data[(y * w + x + 1) * 4] * 0.299 +
        data[(y * w + x + 1) * 4 + 1] * 0.587 +
        data[(y * w + x + 1) * 4 + 2] * 0.114;
      bits += a > b ? '1' : '0';
    }
  }
  let hex = '';
  for (let i = 0; i < bits.length; i += 4) hex += parseInt(bits.slice(i, i + 4).padEnd(4, '0'), 2).toString(16);
  return hex;
}

function ctx2d(canvas: OffscreenCanvas): OffscreenCanvasRenderingContext2D {
  const c = canvas.getContext('2d', { willReadFrequently: true });
  if (!c) throw new Error('2d context unavailable');
  return c;
}

function drawCover(c: OffscreenCanvasRenderingContext2D, src: ImageBitmap, size: number): void {
  // aspect-fill cover crop centred on the image
  const sw = src.width;
  const sh = src.height;
  const scale = Math.max(size / sw, size / sh);
  const dw = sw * scale;
  const dh = sh * scale;
  c.imageSmoothingEnabled = true;
  c.imageSmoothingQuality = 'high';
  c.drawImage(src, (size - dw) / 2, (size - dh) / 2, dw, dh);
}

async function readExif(
  bytes: ArrayBuffer,
): Promise<{ date: number | null; gps: { lat: number; lon: number } | null; camera?: string }> {
  try {
    const out = (await exifr.parse(bytes, {
      tiff: true,
      exif: true,
      gps: true,
      pick: [
        'DateTimeOriginal',
        'CreateDate',
        'ModifyDate',
        'GPSLatitude',
        'GPSLongitude',
        'latitude',
        'longitude',
        'Make',
        'Model',
      ],
      reviveValues: true,
    })) as Record<string, unknown> | undefined;
    if (!out) return { date: null, gps: null };
    let date: number | null = null;
    const raw = out.DateTimeOriginal ?? out.CreateDate;
    if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
      const ms = raw.getTime();
      // Reject obviously invalid or future-dated EXIF clocks.
      if (ms > Date.UTC(1990, 0, 1) && ms < Date.now() + 36 * 3600 * 1000) date = ms;
    }
    let gps: { lat: number; lon: number } | null = null;
    const lat = typeof out.latitude === 'number' ? out.latitude : null;
    const lon = typeof out.longitude === 'number' ? out.longitude : null;
    if (lat !== null && lon !== null && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && !(lat === 0 && lon === 0)) {
      gps = { lat, lon };
    }
    const make = typeof out.Make === 'string' ? out.Make.trim() : '';
    const model = typeof out.Model === 'string' ? out.Model.trim() : '';
    const camera = [make, model].filter(Boolean).join(' ').slice(0, 80) || undefined;
    return { date, gps, camera };
  } catch {
    return { date: null, gps: null };
  }
}

async function analyse(req: AnalyseRequest): Promise<AnalyseResponse> {
  const { id, file } = req;
  try {
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    const type = resolveType(file, bytes);
    if (!SUPPORTED_MIME.has(type)) {
      return { id, ok: false, code: 'unsupported', message: unsupportedMessage(type) };
    }
    const sha256 = toHex(await crypto.subtle.digest('SHA-256', buffer));

    let bitmap: ImageBitmap;
    try {
      bitmap = await createImageBitmap(new Blob([bytes], { type }), { imageOrientation: 'from-image' });
    } catch {
      return {
        id,
        ok: false,
        code: 'corrupt',
        message: 'Could not decode this image — it may be corrupted or use an unsupported variant.',
      };
    }

    const width = bitmap.width;
    const height = bitmap.height;
    if (width < 8 || height < 8) {
      bitmap.close();
      return { id, ok: false, code: 'corrupt', message: 'Image is too small to organise.' };
    }
    if (width * height > MAX_PIXELS) {
      bitmap.close();
      return {
        id,
        ok: false,
        code: 'too_large',
        message: `Image is ${width}×${height}; images above 180 megapixels are skipped to protect memory.`,
      };
    }

    const THUMB = 192;
    const thumbCanvas = new OffscreenCanvas(THUMB, THUMB);
    const tc = ctx2d(thumbCanvas);
    tc.fillStyle = '#0a0a0c';
    tc.fillRect(0, 0, THUMB, THUMB);
    drawCover(tc, bitmap, THUMB);
    const thumbBlob = await thumbCanvas.convertToBlob({ type: 'image/jpeg', quality: 0.82 });
    const thumbBitmap = await createImageBitmap(thumbBlob);

    // Retain the square model input and generate a separate, uncropped display preview.
    const scale = Math.min(1, 480 / Math.max(width, height));
    const preview = new OffscreenCanvas(
      Math.max(1, Math.round(width * scale)),
      Math.max(1, Math.round(height * scale)),
    );
    ctx2d(preview).drawImage(bitmap, 0, 0, preview.width, preview.height);
    const previewBlob = await preview.convertToBlob({ type: 'image/jpeg', quality: 0.86 });

    // 32×32 stats sample
    const S = 32;
    const statCanvas = new OffscreenCanvas(S, S);
    const sc = ctx2d(statCanvas);
    drawCover(sc, bitmap, S);
    const statData = sc.getImageData(0, 0, S, S).data;
    const { stats, sharpness } = rgbaToStats(statData, S);

    // 9×8 difference hash (aspect is intentionally ignored, as in dHash)
    const dhCanvas = new OffscreenCanvas(9, 8);
    const dc = ctx2d(dhCanvas);
    dc.imageSmoothingEnabled = true;
    dc.imageSmoothingQuality = 'high';
    dc.drawImage(bitmap, 0, 0, 9, 8);
    const dhData = dc.getImageData(0, 0, 9, 8).data;
    const dhash = computeDHash(dhData, 9, 8);

    bitmap.close();

    const exif = await readExif(buffer);

    return {
      id,
      ok: true,
      sha256,
      dhash,
      width,
      height,
      thumbBlob,
      previewBlob,
      thumbBitmap,
      stats,
      sharpness,
      dateTaken: exif.date,
      gps: exif.gps,
      camera: exif.camera,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return { id, ok: false, code: 'unreadable', message: `Could not read this file (${message.slice(0, 80)}).` };
  }
}

ctx.addEventListener('message', async (event: MessageEvent<AnalyseRequest>) => {
  const result = await analyse(event.data);
  if (result.ok) {
    ctx.postMessage(result, { transfer: [result.thumbBitmap] });
  } else {
    ctx.postMessage(result);
  }
});
