import {identifyTomato} from './identify.js';
import {analyzePixels} from './vision.js';

const maxBytes = 25 * 1024 * 1024;
const allowedTypes = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/heic', 'image/heif']);
const cancelled = () => new DOMException('Scan cancelled', 'AbortError');

// Use an ordinary canvas so the same path works on mobile browsers without WebGPU,
// OffscreenCanvas or a hardware-accelerated image decoder.
export async function analyzeFrame(source, {signal, onStatus} = {}) {
  if (signal?.aborted) throw cancelled();
  const width = source.videoWidth || source.naturalWidth || source.width;
  const height = source.videoHeight || source.naturalHeight || source.height;
  if (!width || !height) throw Error('Wait for the camera preview, then try again.');

  const scale = Math.min(1, 480 / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  let pixels;
  try {
    const context = canvas.getContext('2d', {willReadFrequently: true});
    if (!context) throw Error('Unable to read the image. Try a smaller photo.');
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    const stage=await identifyTomato(pixels,signal,onStatus);
    if (signal?.aborted) throw cancelled();
    return analyzePixels(pixels,stage);
  } finally {
    pixels?.data.fill(0);
    canvas.width = canvas.height = 0;
  }
}

export async function analyzePhoto(file, {signal, onStatus} = {}) {
  if (signal?.aborted) throw cancelled();
  if (!file?.size || file.size > maxBytes || (file.type && !allowedTypes.has(file.type.toLowerCase()))) {
    throw Error('Choose a JPEG, PNG, WebP or supported HEIC photo up to 25 MB.');
  }
  onStatus?.('Reading the photo on this device…');
  const image = new Image();
  image.decoding = 'async';
  const url = URL.createObjectURL(file);
  let abort;
  try {
    await new Promise((resolve, reject) => {
      abort = () => reject(cancelled());
      if (signal?.aborted) return abort();
      signal?.addEventListener('abort', abort, {once: true});
      image.onload = resolve;
      image.onerror = () => reject(Error('This browser could not open the photo. Try a JPEG or take a new photo.'));
      image.src = url;
    });
    return analyzeFrame(image, {signal, onStatus});
  } finally {
    signal?.removeEventListener('abort', abort);
    image.onload = image.onerror = null;
    image.removeAttribute('src');
    URL.revokeObjectURL(url);
  }
}

export function scanGuidance(reading) {
  const water = reading.soilSignal == null
    ? 'Soil was unclear. Include exposed soil at the bottom or enter a sensor reading.'
    : reading.moisture == null ? 'Outside the calibrated range. Enter measured moisture.'
    : reading.calibrated ? 'Moisture estimated using your sensor references.'
    : 'Moisture is a rough surface estimate. Calibrate below or enter a sensor reading.';
  const fruit = reading.count == null ? 'Fruit may be green or hidden. Count it manually.' : 'Check the visible red fruit count.';
  return 'Tomato likely. Check the stage and visible leaf count. Hidden leaves may be missed. ' + fruit + ' ' + water;
}
