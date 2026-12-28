import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DH_TOKEN,
  isDhPrompt,
  isEnhanceableImage,
  enhanceImageData,
  enhanceImageFile
} from '../dashboard/image-enhance.js';

function makeImage(width, height, fill) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b, a = 255] = fill(x, y, width, height);
      const i = (y * width + x) * 4;
      data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = a;
    }
  }
  return data;
}

function pixel(data, x, y, width) {
  const i = (y * width + x) * 4;
  return [data[i], data[i + 1], data[i + 2], data[i + 3]];
}

function avgLuma(data) {
  let sum = 0, count = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    count++;
  }
  return count ? sum / count : 0;
}

test('/DH prompt detection recognizes the command token with or without extra text', () => {
  assert.equal(DH_TOKEN, '/DH');
  for (const text of ['/DH', '/dh', '  /DH  ', '/DH make it brighter', '/dh أصلح الألوان']) {
    assert.equal(isDhPrompt(text), true, text);
  }
  for (const text of ['', null, undefined, '/DHfoo', '/model', 'hello /DH', '/dhx']) {
    assert.equal(isDhPrompt(text), false, String(text));
  }
});

test('isEnhanceableImage accepts raster photo formats and skips GIF/SVG', () => {
  for (const file of [
    { type: 'image/jpeg', name: 'a.jpg' },
    { type: 'image/jpg', name: 'a.jpg' },
    { type: 'image/png', name: 'a.png' },
    { type: 'image/webp', name: 'a.webp' },
    { type: 'image/bmp', name: 'a.bmp' },
    { type: 'image/avif', name: 'a.avif' },
    { type: '', name: 'photo.JPG' }
  ]) assert.equal(isEnhanceableImage(file), true, file.name);
  for (const file of [
    { type: 'image/gif', name: 'a.gif' },
    { type: 'image/svg+xml', name: 'a.svg' },
    { type: 'application/pdf', name: 'a.pdf' },
    null
  ]) assert.equal(isEnhanceableImage(file), false, file?.name);
});

test('enhanceImageData reduces a warm color cast without blowing out colors', () => {
  const w = 32, h = 32;
  const src = makeImage(w, h, () => [140, 100, 70, 255]);
  const out = enhanceImageData(src, w, h);
  const [r, g, b, a] = pixel(out, 10, 10, w);
  assert.equal(a, 255);
  assert.ok(b > 70, `blue should increase (was 70, got ${b})`);
  assert.ok(r < 140, `red should decrease (was 140, got ${r})`);
  assert.ok(r / b < 140 / 70, 'red/blue color cast should be reduced');
  assert.ok(r > g && g > b, 'warm ordering should stay natural');
  assert.ok(r - b > 25, 'image should not be desaturated to gray');
});

test('enhanceImageData brightens dark images through auto levels', () => {
  const w = 64, h = 64;
  const src = makeImage(w, h, (x) => {
    const v = Math.round(20 + (x / (w - 1)) * 120);
    return [v, v, v, 255];
  });
  const before = avgLuma(src);
  const out = enhanceImageData(src, w, h);
  const after = avgLuma(out);
  assert.ok(after > before + 25, `dark image should brighten (before ${before.toFixed(1)}, after ${after.toFixed(1)})`);
  assert.ok(out[0] <= 5 && out[(w - 1) * 4] >= 250, 'levels should use the available range');
});

test('enhanceImageData increases contrast on washed-out low-contrast images', () => {
  const w = 64, h = 64;
  const src = makeImage(w, h, (x) => {
    const v = Math.round(90 + (x / (w - 1)) * 80);
    return [v, v, v, 255];
  });
  const out = enhanceImageData(src, w, h);
  const minOut = Math.min(...Array.from({ length: w }, (_, x) => out[x * 4]));
  const maxOut = Math.max(...Array.from({ length: w }, (_, x) => out[x * 4]));
  assert.ok(maxOut - minOut > 140, `contrast spread should increase (got ${maxOut - minOut})`);
});

test('enhanceImageData preserves flat gray and alpha channel integrity', () => {
  const w = 16, h = 16;
  const gray = makeImage(w, h, () => [128, 128, 128, 255]);
  const outGray = enhanceImageData(gray, w, h);
  const [r, g, b, a] = pixel(outGray, 5, 5, w);
  assert.ok(Math.abs(r - 128) <= 2 && Math.abs(g - 128) <= 2 && Math.abs(b - 128) <= 2, `flat gray drifted to ${r},${g},${b}`);
  assert.equal(a, 255);

  const mixed = makeImage(w, h, (x) => x < w / 2 ? [120, 80, 50, 0] : [120, 80, 50, 255]);
  const outMixed = enhanceImageData(mixed, w, h);
  assert.deepEqual(pixel(outMixed, 2, 2, w), [0, 0, 0, 0], 'transparent pixels stay transparent');
  assert.equal(pixel(outMixed, 12, 2, w)[3], 255, 'opaque pixels stay opaque');
});

test('enhanceImageData sharpens edges without changing geometry or flat areas', () => {
  const w = 32, h = 32;
  const src = makeImage(w, h, (x) => {
    const v = x < w / 2 ? 80 : 180;
    return [v, v, v, 255];
  });
  const opts = { whiteBalance: 0, gammaStrength: 0, vibrance: 0 };
  const soft = enhanceImageData(src, w, h, { ...opts, sharpen: 0 });
  const sharp = enhanceImageData(src, w, h, { ...opts, sharpen: 0.8 });
  const leftSoft = pixel(soft, w / 2 - 1, h / 2, w)[0];
  const rightSoft = pixel(soft, w / 2, h / 2, w)[0];
  const leftSharp = pixel(sharp, w / 2 - 1, h / 2, w)[0];
  const rightSharp = pixel(sharp, w / 2, h / 2, w)[0];
  assert.ok((rightSharp - leftSharp) > (rightSoft - leftSoft), 'edge contrast should increase');
  assert.deepEqual(pixel(sharp, 4, 4, w), pixel(soft, 4, 4, w), 'flat areas away from edges stay unchanged');
  assert.equal(sharp.length, src.length, 'dimensions and pixel count stay unchanged');
});

test('enhanceImageData keeps skin-tone hue natural and leaves the input untouched', () => {
  const w = 32, h = 32;
  const src = makeImage(w, h, () => [200, 150, 120, 255]);
  const snapshot = new Uint8ClampedArray(src);
  const out = enhanceImageData(src, w, h);
  assert.deepEqual(src, snapshot, 'input buffer is not mutated');
  const [r, g, b] = pixel(out, 8, 8, w);
  assert.ok(r > g && g > b, 'skin channel ordering is preserved');
  assert.ok(Math.abs(r - 200) <= 15 && Math.abs(g - 150) <= 12 && Math.abs(b - 120) <= 14, `skin shifted too far: ${r},${g},${b}`);
  assert.ok(r - b >= 45, 'skin should keep natural warmth');
});

test('enhanceImageData rejects invalid buffers and enhanceImageFile requires a browser', async () => {
  assert.throws(() => enhanceImageData(new Uint8ClampedArray(4), 2, 2), /Invalid image data/);
  assert.throws(() => enhanceImageData(null, 0, 0), /Invalid image data/);
  await assert.rejects(() => enhanceImageFile({ name: 'a.jpg', type: 'image/jpeg' }), /browser environment/);
});
