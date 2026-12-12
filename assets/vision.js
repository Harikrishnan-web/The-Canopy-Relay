import { isTomatoPixel } from './tree.js';

// The estimates describe a single framed tomato plant. They are visual proxies,
// not laboratory diagnoses or sensor readings.
const leaf = 1, yellow = 2, brown = 3, red = 4;

function classify(r, g, b) {
  if (g > 35 && g > b * 1.14 && g > r * 1.04 && g - b > 10) return leaf;
  if (isTomatoPixel(r, g, b)) return red;
  if (g > 65 && r >= g * 0.96 && r < g * 1.34 && g > b * 1.45 && g - b > 28) return yellow;
  if (r >= 24 && r < 184 && r > g * 1.06 && r < g * 1.78 && g >= b && r - b >= 7) return brown;
  return 0;
}

// Count compact red/orange regions near leaves. An iterative fill keeps memory
// bounded for large uniform regions, including backgrounds and plant pots.
function countFruit(mask, width, height, greenery) {
  const size = width * height;
  const queue = new Int32Array(size);
  const minArea = Math.max(14, size * 0.00025);
  let fruit = 0;
  for (let start = 0; start < size; start++) {
    if (mask[start] !== red) continue;
    let left = width, right = 0, top = height, bottom = 0;
    let tail = 0;
    function visit(index) {
      if (mask[index] !== red) return;
      mask[index] = 0;
      queue[tail++] = index;
    }
    visit(start);
    for (let head = 0; head < tail; head++) {
      const index = queue[head];
      const x = index % width, y = Math.floor(index / width);
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      if (x) visit(index - 1);
      if (x + 1 < width) visit(index + 1);
      if (y) visit(index - width);
      if (y + 1 < height) visit(index + width);
    }
    if (tail < minArea || tail > size * 0.24) continue;
    const w = right - left + 1, h = bottom - top + 1;
    const fill = tail / (w * h);
    if (w / h < 0.48 || w / h > 1.95 || fill < 0.35 || fill > 0.96) continue;
    const reach = Math.max(8, Math.round(Math.max(w, h) * 0.85));
    if (greenery(left - reach, top - reach, right + reach, bottom + reach) > tail * 0.05) fruit++;
  }
  return fruit;
}

// Erode thin stems, then count distinct, leaf-sized patches. Dense or overlapping
// foliage cannot be separated reliably, so leave uncertain counts open for review.
function visibleLeaves(width, height, greenery) {
  const radius = Math.max(1, Math.round(Math.min(width,height) * .007));
  const size = width * height, core = new Uint8Array(size);
  const queue = new Int32Array(size);
  for (let y=radius; y<height-radius; y++) {
    for (let x=radius; x<width-radius; x++) {
      if (greenery(x-radius,y-radius,x+radius,y+radius) === (2*radius+1)**2) {
        core[y*width+x]=1;
      }
    }
  }
  let count=0, tail;
  function visit(i) {
    if (core[i]) { core[i]=0; queue[tail++]=i; }
  }
  for (let i=0; i<size; i++) {
    if (!core[i]) continue;
    tail=0; visit(i);
    for (let head=0; head<tail; head++) {
      const j=queue[head];
      visit(j-1); visit(j+1); visit(j-width); visit(j+width);
    }
    if (tail > size*.14) return null;
    if (tail >= Math.max(10,size*.00045)) count++;
  }
  return count || null;
}

function percentile(histogram, total, fraction) {
  let remaining = total * fraction;
  for (let i = 0; i < histogram.length; i++) {
    remaining -= histogram[i];
    if (remaining <= 0) return i;
  }
  return 255;
}

export function analyzePixels({data, width, height}, stage) {
  if (!['sapling','growing','fruiting'].includes(stage)) throw Error('Confirm a tomato plant before analysis.');
  const area = width * height;
  if (Math.min(width, height) < 48 || area < 8000) throw Error('The photo is too small. Take a closer, higher-resolution photo.');
  const mask = new Uint8Array(area);
  const light = new Uint8Array(area);
  const scene = new Uint32Array(256);
  const stride = width + 1;
  const integral = new Uint32Array(stride * (height + 1));
  let leaves = 0;
  // A summed-area table lets us check the foliage surrounding any region in constant time.
  for (let y = 0; y < height; y++) {
    let row = 0;
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const p = 4 * i;
      const r = data[p], g = data[p + 1], b = data[p + 2];
      light[i] = (2 * r + 5 * g + b) >> 3;
      scene[light[i]]++;
      if (data[p + 3] >= 128) mask[i] = classify(r, g, b);
      if (mask[i] === leaf) row++;
      integral[(y + 1) * stride + x + 1] = row + integral[y * stride + x + 1];
    }
    leaves += row;
  }
  const bright = percentile(scene, area, 0.97);
  if (bright < 48 || bright - percentile(scene, area, 0.03) < 22) {
    throw Error('The image is too dark or lacks contrast. Use even daylight and focus on the plant.');
  }
  if (leaves < area * 0.012) throw Error('Too little green foliage is visible. Frame one tomato plant and its soil in good light.');

  function greenery(x1, y1, x2, y2) {
    const left = Math.max(0, x1), right = Math.min(width, x2 + 1);
    const top = Math.max(0, y1) * stride, bottom = Math.min(height, y2 + 1) * stride;
    return integral[bottom + right] - integral[bottom + left] - integral[top + right] + integral[top + left];
  }

  const redFruit = countFruit(mask, width, height, greenery);
  // Green fruit can indicate fruiting even when no red fruit is countable.
  const count = stage === 'fruiting' ? (redFruit || null) : 0;
  const soil = new Uint32Array(256);
  let brownMarks = 0, yellowMarks = 0, soilSamples = 0;
  const radius = Math.max(2, Math.round(Math.min(width, height) * 0.014));
  for (let i = 0; i < area; i++) {
    if (mask[i] !== yellow && mask[i] !== brown) continue;
    const x = i % width, y = Math.floor(i / width);
    const adjacent = greenery(x - radius, y - radius, x + radius, y + radius);
    if (adjacent > radius * radius * 0.45) {
      if (mask[i] === yellow) yellowMarks++;
      else brownMarks++;
    } else if (mask[i] === brown && y >= height * 0.68 && x > width * 0.15 && x < width * 0.85) {
      soil[light[i]]++;
      soilSamples++;
    }
  }
  const foliage = leaves + yellowMarks + brownMarks;
  const symptoms = [];
  if (yellowMarks / foliage >= 0.07) symptoms.push('yellowing');
  if (brownMarks / foliage >= 0.035) symptoms.push('brown patches');
  const disease = symptoms.length ? 'Possible ' + symptoms.join(' and ') : 'No obvious discoloration';
  const health = Math.round(100 * leaves / foliage);


  // Surface darkness is strongly affected by soil type and lighting. Leave the
  // field open for a measured value when the lower frame has too little soil.
  let moisture = null;
  if (soilSamples >= area * 0.015) {
    const relativeBrightness = percentile(soil, soilSamples, 0.5) / bright;
    moisture = Math.round(100 * (1 - Math.min(1, relativeBrightness)));
  }
  return {stage, health, moisture, count, disease, leaves:visibleLeaves(width,height,greenery)};
}
