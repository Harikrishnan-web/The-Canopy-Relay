import {soilSignal,moistureEstimate} from './moisture.js';
import {leafCenters} from './leaves.js';
import { isTomatoPixel } from './tree.js';

// The estimates describe a single framed tomato plant. They are visual proxies,
// not laboratory diagnoses or sensor readings.
const leaf = 1, yellow = 2, brown = 3, red = 4;

export const greenPixel=(r,g,b)=>g>35 && g>b*1.14 && g>r*1.04 && g-b>10;
function classify(r, g, b) {
  if (greenPixel(r,g,b)) return leaf;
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
  const leafLight = new Uint32Array(256);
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
      if (mask[i] === leaf) {row++;leafLight[light[i]]++;}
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
  let brownMarks=0, yellowMarks=0;
  const radius=Math.max(3, Math.round(Math.min(width,height)*.025));
  const damage=new Uint8Array(area);
  for(let i=0;i<area;i++){
    if(mask[i]!==yellow && mask[i]!==brown)continue;
    const x=i%width, y=Math.floor(i/width);
    // A one-sided green border often belongs to soil or a pot, not leaf tissue.
    const sides=[
      greenery(x-radius,y-1,x-1,y+1), greenery(x+1,y-1,x+radius,y+1),
      greenery(x-1,y-radius,x+1,y-1), greenery(x-1,y+1,x+1,y+radius)
    ].filter(n=>n>=radius*.6).length;
    if(sides<2 || (sides<3 && mask[i]===brown))continue;
    damage[i]=mask[i];
    if(mask[i]===yellow)yellowMarks++;
    else brownMarks++;
  }
  // Identify separate interior spots and fill only enclosed defects before
  // measuring blade widths. A hole in a leaflet should not create extra peaks.
  const enclosed=damage.slice();
  const stack=new Int32Array(area);
  let spots=0;
  for(let i=0;i<area;i++){
    if(damage[i]!==brown)continue;
    stack[0]=i;damage[i]=0;
    let size=1;
    for(let j=0;j<size;j++){
      const p=stack[j];
      for(const k of [p-1,p+1,p-width,p+width]){
        if(damage[k]===brown && Math.abs(p%width-k%width)<=1){
          damage[k]=0;stack[size++]=k;
        }
      }
    }
    if(size>=Math.max(5,area*.00004) && size<=area*.005)spots++;
  }
  const foliage=leaves+yellowMarks+brownMarks;
  const symptoms=[];
  if(yellowMarks/foliage>=.05)symptoms.push('yellowing');
  if(spots>=3)symptoms.push('leaf spots');
  else if(brownMarks/foliage>=.02)symptoms.push('brown patches');
  const disease=symptoms.length?'Possible '+symptoms.join(' and '):'No obvious discoloration';
  const health=Math.round(100*leaves/foliage);
  const signal=soilSignal({data,width,height},mask,light,leafLight,leaves);
  if(brownMarks || yellowMarks){
    for(let y=0;y<height;y++){
      let row=0;
      for(let x=0;x<width;x++){
        const i=y*width+x;
        if(mask[i]===leaf || enclosed[i])row++;
        integral[(y+1)*stride+x+1]=row+integral[y*stride+x+1];
      }
    }
  }
  const points=leafCenters(width,height,greenery,light);
  // Keep a coarse binary diagram for corrections. No RGB data leaves analysis.
  const step=Math.max(1,Math.ceil(Math.max(width,height)/240));
  const w=Math.ceil(width/step), h=Math.ceil(height/step);
  const outline=new Uint8Array(w*h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)outline[y*w+x]=Number(mask[y*step*width+x*step]===leaf);
  return {stage,health,moisture:moistureEstimate(signal),soilSignal:signal,count,disease,
    leaves:points.length||null,diagram:{w,h,outline,points}};
}
