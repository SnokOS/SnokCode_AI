// Client-side automatic image repair and enhancement for /DH.
// Adjusts white balance, tone, contrast, vibrance and edge sharpness while keeping
// geometry and facial features untouched (no warping, cropping, or generative edits).

export const DH_TOKEN = '/DH';
export const ENHANCEABLE_IMAGE_TYPES = /^image\/(?:jpe?g|png|webp|bmp|x-ms-bmp|avif)$/i;
export const ENHANCEABLE_IMAGE_EXT = /\.(?:jpe?g|png|webp|bmp|avif)$/i;

export function isDhPrompt(text) {
  return /^\s*\/dh(?:\s+[\s\S]*)?$/i.test(String(text ?? ''));
}

export function isEnhanceableImage(file) {
  if (!file) return false;
  const type = String(file.type || '').toLowerCase();
  const name = String(file.name || '');
  if (type) return ENHANCEABLE_IMAGE_TYPES.test(type);
  return ENHANCEABLE_IMAGE_EXT.test(name);
}

export function enhanceImageData(input, width, height, options = {}) {
  let src, w, h, opts;
  if (input && input.data && typeof input.data.length === 'number') {
    src = input.data;
    w = Number(input.width ?? width);
    h = Number(input.height ?? height);
    opts = width && typeof width === 'object' ? width : height && typeof height === 'object' ? height : {};
  } else {
    src = input;
    w = Number(width);
    h = Number(height);
    opts = options || {};
  }
  if (!src || !Number.isInteger(w) || !Number.isInteger(h) || w <= 0 || h <= 0 || src.length < w * h * 4) {
    throw new Error('Invalid image data');
  }
  const total = w * h;
  const out = new Uint8ClampedArray(total * 4);
  const stride = Math.max(1, Math.floor(total / 180000));
  const hist = new Uint32Array(256);
  let sumR = 0, sumG = 0, sumB = 0, midCount = 0, sampleCount = 0, sumLum = 0;
  for (let p = 0; p < total; p += stride) {
    const i = p * 4;
    const a = src[i + 3];
    if (a === 0) continue;
    const r = src[i], g = src[i + 1], b = src[i + 2];
    const lum = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
    hist[lum]++;
    sumLum += lum;
    sampleCount++;
    if (lum >= 12 && lum <= 243) {
      sumR += r; sumG += g; sumB += b; midCount++;
    }
  }
  if (sampleCount === 0) {
    out.set(src.subarray(0, total * 4));
    return out;
  }

  // 1. Gentle gray-world white balance, clamped to avoid distorting skin tones.
  const wbStrength = Math.max(0, Math.min(1, opts.whiteBalance ?? 0.45));
  let gainR = 1, gainG = 1, gainB = 1;
  if (midCount > 0 && wbStrength > 0) {
    const avgR = sumR / midCount, avgG = sumG / midCount, avgB = sumB / midCount;
    const avgGray = (avgR + avgG + avgB) / 3 || 1;
    const clampGain = v => Math.max(0.86, Math.min(1.18, v));
    gainR = 1 + (clampGain(avgGray / (avgR || 1)) - 1) * wbStrength;
    gainG = 1 + (clampGain(avgGray / (avgG || 1)) - 1) * wbStrength;
    gainB = 1 + (clampGain(avgGray / (avgB || 1)) - 1) * wbStrength;
  }

  // 2. Auto levels and gentle gamma curve.
  const findPercentile = frac => {
    const target = Math.max(1, Math.floor(sampleCount * frac));
    let acc = 0;
    for (let v = 0; v < 256; v++) {
      acc += hist[v];
      if (acc >= target) return v;
    }
    return 255;
  };
  const pLow = findPercentile(0.005);
  const pHigh = findPercentile(0.995);
  let black = 0, white = 255, gamma = 1;
  if (pHigh - pLow >= 50) {
    black = Math.max(0, Math.min(pLow, 60));
    white = Math.max(110, Math.min(255, pHigh));
    if (white - black < 45) {
      black = 0; white = 255;
    } else {
      const meanLum = sumLum / sampleCount;
      const stretchedMean = ((meanLum - black) / (white - black)) * 255;
      const s = Math.max(0.02, Math.min(0.98, stretchedMean / 255));
      const rawGamma = Math.log(s) / Math.log(128 / 255);
      const clampedGamma = Math.max(0.84, Math.min(1.18, rawGamma));
      const gammaStrength = Math.max(0, Math.min(1, opts.gammaStrength ?? 0.65));
      gamma = 1 + (clampedGamma - 1) * gammaStrength;
    }
  }
  const lut = new Float32Array(256);
  const range = Math.max(1, white - black);
  const invGamma = 1 / gamma;
  for (let v = 0; v < 256; v++) {
    const norm = Math.max(0, Math.min(1, (v - black) / range));
    lut[v] = Math.pow(norm, invGamma) * 255;
  }

  // 3. Apply white balance, tone curve, and skin-protected vibrance.
  const vibrance = Math.max(0, Math.min(0.6, opts.vibrance ?? 0.16));
  const skinMask = new Uint8Array(total);
  for (let p = 0; p < total; p++) {
    const j = p * 4;
    const a = src[j + 3];
    if (a === 0) continue;
    let r = src[j] * gainR;
    let g = src[j + 1] * gainG;
    let b = src[j + 2] * gainB;
    const lum0 = 0.299 * r + 0.587 * g + 0.114 * b;
    const lumIdx = Math.max(0, Math.min(255, Math.round(lum0)));
    const mappedLum = lut[lumIdx];
    const scale = lum0 > 0.5 ? mappedLum / lum0 : 1;
    r = Math.max(0, Math.min(255, r * scale));
    g = Math.max(0, Math.min(255, g * scale));
    b = Math.max(0, Math.min(255, b * scale));
    const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
    const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
    const isSkin = mappedLum > 35 && cb >= 77 && cb <= 127 && cr >= 133 && cr <= 173;
    if (isSkin) skinMask[p] = 1;
    if (vibrance > 0) {
      const maxC = Math.max(r, g, b), minC = Math.min(r, g, b);
      const sat = maxC > 0 ? (maxC - minC) / maxC : 0;
      const avg = (r + g + b) / 3;
      const boost = vibrance * (isSkin ? 0.45 : 1) * (1 - sat) * (1 - sat);
      r = avg + (r - avg) * (1 + boost);
      g = avg + (g - avg) * (1 + boost);
      b = avg + (b - avg) * (1 + boost);
    }
    out[j] = r;
    out[j + 1] = g;
    out[j + 2] = b;
    out[j + 3] = a;
  }

  // 4. Luminance unsharp mask with threshold and skin protection (no geometry changes).
  const sharpen = Math.max(0, Math.min(2, opts.sharpen ?? 0.6));
  if (sharpen > 0 && w >= 3 && h >= 3) {
    const lum = new Float32Array(total);
    for (let p = 0; p < total; p++) {
      const j = p * 4;
      if (out[j + 3] === 0) continue;
      lum[p] = 0.299 * out[j] + 0.587 * out[j + 1] + 0.114 * out[j + 2];
    }
    const hblur = new Float32Array(total);
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        const xm2 = x > 1 ? x - 2 : 0;
        const xm1 = x > 0 ? x - 1 : 0;
        const xp1 = x < w - 1 ? x + 1 : w - 1;
        const xp2 = x < w - 2 ? x + 2 : w - 1;
        hblur[row + x] = (lum[row + xm2] + 4 * lum[row + xm1] + 6 * lum[row + x] + 4 * lum[row + xp1] + lum[row + xp2]) / 16;
      }
    }
    for (let y = 0; y < h; y++) {
      const ym2 = (y > 1 ? y - 2 : 0) * w;
      const ym1 = (y > 0 ? y - 1 : 0) * w;
      const y0 = y * w;
      const yp1 = (y < h - 1 ? y + 1 : h - 1) * w;
      const yp2 = (y < h - 2 ? y + 2 : h - 1) * w;
      for (let x = 0; x < w; x++) {
        const p = y0 + x;
        const j = p * 4;
        if (out[j + 3] === 0) continue;
        const blur = (hblur[ym2 + x] + 4 * hblur[ym1 + x] + 6 * hblur[y0 + x] + 4 * hblur[yp1 + x] + hblur[yp2 + x]) / 16;
        const detail = lum[p] - blur;
        if (Math.abs(detail) < 1.5) continue;
        const strength = sharpen * (skinMask[p] ? 0.55 : 1);
        const delta = Math.max(-22, Math.min(22, detail * strength));
        out[j] = out[j] + delta;
        out[j + 1] = out[j + 1] + delta;
        out[j + 2] = out[j + 2] + delta;
      }
    }
  }
  return out;
}

async function loadImageSource(file) {
  if (typeof createImageBitmap === 'function') {
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); }
    catch { try { return await createImageBitmap(file); } catch {} }
  }
  if (typeof Image === 'undefined' || typeof URL === 'undefined') throw new Error('Image decoding is not available');
  const url = URL.createObjectURL(file);
  try {
    return await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Could not decode image'));
      img.src = url;
    });
  } finally {
    setTimeout(() => { try { URL.revokeObjectURL(url); } catch {} }, 1000);
  }
}

function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not encode image')), type, quality);
  });
}

function scaleCanvas(sourceCanvas, factor) {
  const scaled = document.createElement('canvas');
  scaled.width = Math.max(1, Math.round(sourceCanvas.width * factor));
  scaled.height = Math.max(1, Math.round(sourceCanvas.height * factor));
  const ctx = scaled.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is not available');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(sourceCanvas, 0, 0, scaled.width, scaled.height);
  return scaled;
}

export async function enhanceImageFile(file, options = {}) {
  if (typeof document === 'undefined') throw new Error('Image enhancement requires a browser environment');
  const maxDim = Math.max(64, Number(options.maxDimension) || 4096);
  const maxBytes = Math.max(256 * 1024, Number(options.maxBytes) || 9.5 * 1024 * 1024);
  const source = await loadImageSource(file);
  const srcW = source.width || source.naturalWidth || 0;
  const srcH = source.height || source.naturalHeight || 0;
  if (!srcW || !srcH) throw new Error('Could not read image dimensions');
  const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
  const w = Math.max(1, Math.round(srcW * scale));
  const h = Math.max(1, Math.round(srcH * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas 2D is not available');
  try { ctx.drawImage(source, 0, 0, w, h); }
  finally { if (typeof source.close === 'function') source.close(); }
  const imageData = ctx.getImageData(0, 0, w, h);
  const enhanced = enhanceImageData(imageData.data, w, h, options);
  imageData.data.set(enhanced);
  ctx.putImageData(imageData, 0, 0);

  let hasAlpha = false;
  for (let i = 3; i < enhanced.length; i += 4) {
    if (enhanced[i] < 250) { hasAlpha = true; break; }
  }
  const baseName = String(file.name || 'image').replace(/\.[^.]+$/, '').replace(/^dh-/i, '') || 'image';
  const outType = hasAlpha ? 'image/png' : 'image/jpeg';
  const outName = `dh-${baseName}.${hasAlpha ? 'png' : 'jpg'}`;

  let current = canvas;
  let blob;
  if (hasAlpha) {
    blob = await canvasToBlob(current, 'image/png');
    let factor = 0.8;
    while (blob.size > maxBytes && current.width > 256 && factor >= 0.4) {
      current = scaleCanvas(current, factor);
      blob = await canvasToBlob(current, 'image/png');
      factor *= 0.8;
    }
  } else {
    const qualities = [0.95, 0.88, 0.8, 0.72];
    blob = await canvasToBlob(current, 'image/jpeg', qualities[0]);
    for (let i = 1; i < qualities.length && blob.size > maxBytes; i++) {
      blob = await canvasToBlob(current, 'image/jpeg', qualities[i]);
    }
    let factor = 0.8;
    while (blob.size > maxBytes && current.width > 256 && factor >= 0.4) {
      current = scaleCanvas(current, factor);
      blob = await canvasToBlob(current, 'image/jpeg', 0.86);
      factor *= 0.8;
    }
  }
  if (typeof File === 'function') {
    return new File([blob], outName, { type: outType, lastModified: Date.now() });
  }
  blob.name = outName;
  blob.type = outType;
  blob.lastModified = Date.now();
  return blob;
}
