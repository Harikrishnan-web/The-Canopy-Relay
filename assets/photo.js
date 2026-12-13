import {identifyTomato} from './identify.js';
import {analyzePixels,greenPixel} from './vision.js';

const maxBytes = 25 * 1024 * 1024;
const allowedTypes = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/heic', 'image/heif']);
const cancelled = () => new DOMException('Scan cancelled', 'AbortError');

// Use an ordinary canvas so the same path works on mobile browsers without WebGPU,
// OffscreenCanvas or a hardware-accelerated image decoder.
export async function analyzeFrame(source, {signal, onStatus, wide=false, expected=0} = {}) {
  if (signal?.aborted) throw cancelled();
  const width = source.videoWidth || source.naturalWidth || source.width;
  const height = source.videoHeight || source.naturalHeight || source.height;
  if (!width || !height) throw Error('Wait for the camera preview, then try again.');

  const scale = Math.min(1, (wide?1280:640) / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  let pixels;
  try {
    const context = canvas.getContext('2d', {willReadFrequently: true});
    if (!context) throw Error('Unable to read the image. Try a smaller photo.');
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    if(wide){
      const bounds=rowBounds(pixels,expected);
      // A row containing one plant should give exactly the same result as
      // single mode. Reuse the source photo before its object URL is revoked.
      if(bounds.length===2 && source.naturalWidth){
        pixels.data.fill(0);
        canvas.width=canvas.height=0;
        return [await analyzeFrame(source,{signal,onStatus})];
      }
      const cropPixels=(left,right)=>{
        const tile=document.createElement('canvas');
        const factor=Math.min(1,640/Math.max(right-left,canvas.height));
        tile.width=Math.max(1,Math.round((right-left)*factor));
        tile.height=Math.max(1,Math.round(canvas.height*factor));
        try{
          const ctx=tile.getContext('2d',{willReadFrequently:true});
          ctx.drawImage(canvas,left,0,right-left,canvas.height,0,0,tile.width,tile.height);
          return ctx.getImageData(0,0,tile.width,tile.height);
        }finally{tile.width=tile.height=0;}
      };
      return await analyzeRow(pixels,{signal,onStatus,bounds,cropPixels});
    }
    const stage=await identifyTomato(pixels,signal,onStatus);
    if (signal?.aborted) throw cancelled();
    return analyzePixels(pixels,stage);
  } finally {
    pixels?.data.fill(0);
    canvas.width = canvas.height = 0;
  }
}

export async function analyzePhoto(file, {signal, onStatus, wide=false, expected=0} = {}) {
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
    return analyzeFrame(image, {signal, onStatus,wide,expected});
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
  return 'Tomato likely. Check each green leaflet on the diagram. Hidden or overlapping leaflets may be missed. Health describes visible color only. Symptoms are not a diagnosis. ' + fruit + ' ' + water;
}

// A wide frame is one horizontal row. Look for sustained gaps in the vertical
// projection of the foliage. Only the operator can resolve touching canopies.
function canopyGaps({width,height,data}){
  // Smooth the upper canopy projection to separate plants whose outer
  // leaflets overlap. Exclude pot rims and soil in the bottom of the frame.
  const columns=new Float32Array(width+1);
  for(let x=0;x<width;x++){
    let n=0;
    for(let y=0;y<height*.62;y++){
      const p=4*(y*width+x);
      if(data[p+3]>=128 && greenPixel(data[p],data[p+1],data[p+2]))n++;
    }
    columns[x+1]=columns[x]+n;
  }
  const radius=Math.max(3,Math.round(width*.041));
  const density=Array.from({length:width},(_,x)=>
    columns[Math.min(width,x+radius+1)]-columns[Math.max(0,x-radius)]);
  const peaks=[];
  for(let x=1;x<width-1;x++){
    if(density[x]>density[x-1] && density[x]>=density[x+1] && density[x]>radius*height*.09)peaks.push(x);
  }
  const plants=[];
  for(const x of peaks.sort((a,b)=>density[b]-density[a])){
    if(plants.some(other=>Math.abs(other-x)<width*.18 ||
      Math.min(...density.slice(Math.min(x,other),Math.max(x,other)+1))>=density[x]*.50))continue;
    plants.push(x);
  }
  plants.sort((a,b)=>a-b);
  if(plants.length<2 || plants.at(-1)-plants[0]<width*.29)return [0,width];
  const cuts=plants.slice(1).map((x,i)=>{
    const last=plants[i],low=Math.min(...density.slice(last,x+1));
    return Math.round((density.indexOf(low,last)+density.lastIndexOf(low,x))/2);
  });
  return [0,...cuts,width];
}
export function rowBounds({width,height,data},expected=0){
  if(expected){
    if(!Number.isSafeInteger(expected)||expected<1||width/expected<64)throw Error('Use a wider, sharper photo or include fewer plants.');
    return Array.from({length:expected+1},(_,i)=>Math.round(i*width/expected));
  }
  const runs=[];
  let start=-1,last=-1;
  const gap=Math.max(5,Math.round(width*.026));
  for(let x=0;x<width;x++){
    let green=0;
    for(let y=0;y<height;y++){
      const p=4*(y*width+x);
      if(data[p+3]>=128 && greenPixel(data[p],data[p+1],data[p+2]))green++;
    }
    if(green>height*.018){
      if(start<0)start=x;
      last=x;
    }
    if(start>=0 && (x-last>=gap || x===width-1)){
      if(last-start>=Math.max(18,width*.035))runs.push([start,last]);
      start=-1;
    }
  }
  if(!runs.length)throw Error('No clear foliage groups. Frame one row in daylight.');
  const gaps=[0,...runs.slice(1).map(([x],i)=>Math.round((runs[i][1]+x)/2)),width];
  // On a long row, prefer actual gaps. In closer views suppress small
  // fragments and retain the boundaries of the dominant crowns.
  if(runs.length>=4)return gaps;
  const crowns=canopyGaps({width,height,data});
  if(crowns.length===gaps.length)return gaps;
  return crowns.length>2 ? crowns : gaps;
}
// Retry an ambiguous row segment at canopy scale. Keep the original frame
// for measurements so cropping does not remove the soil or change the count.
async function identifySection(frame,identify,signal,onStatus){
  try{return await identify(frame,signal,onStatus);}
  catch(error){
    if(!/Tomato plant not confirmed|Growth stage is unclear/.test(error.message))throw error;
    const {width,height,data}=frame;
    const columns=new Uint32Array(width), rows=new Uint32Array(height);
    let green=0;
    for(let i=0;i<width*height;i++){
      const j=i*4;
      if(data[j+3]>=128 && greenPixel(data[j],data[j+1],data[j+2])){
        columns[i%width]++;rows[Math.floor(i/width)]++;green++;
      }
    }
    if(green<width*height*.012)throw error;
    function span(bins){
      let start=0,end=bins.length,n=green*.01,m=n;
      while((n-=bins[start])>0)start++;
      while((m-=bins[end-1])>0)end--;
      const pad=Math.ceil((end-start)*.08);
      return [Math.max(0,start-pad),Math.min(bins.length,end+pad)];
    }
    const [left,right]=span(columns),[top,bottom]=span(rows);
    const w=right-left,h=bottom-top;
    if(w<48||h<48||w*h>width*height*.95)throw error;
    const pixels=new Uint8ClampedArray(w*h*4);
    try{
      for(let y=0;y<h;y++){
        const offset=((top+y)*width+left)*4;
        pixels.set(data.subarray(offset,offset+4*w),4*y*w);
      }
      return await identify({width:w,height:h,data:pixels},signal,onStatus);
    }finally{pixels.fill(0);}
  }
}
export async function analyzeRow(frame,{signal,onStatus,expected=0,bounds=rowBounds(frame,expected),cropPixels},identify=identifyTomato){
  const readings=[];
  const height=frame.height;
  for(let i=1;i<bounds.length;i++){
    const width=bounds[i]-bounds[i-1];
    const crop=cropPixels ? cropPixels(bounds[i-1],bounds[i]) :
      {width,height,data:new Uint8ClampedArray(width*height*4)};
    try{
      if(signal?.aborted)throw cancelled();
      onStatus?.('Checking plant '+i+' of '+(bounds.length-1)+' from the left…');
      if(!cropPixels)for(let y=0;y<height;y++){
        const offset=(y*frame.width+bounds[i-1])*4;
        crop.data.set(frame.data.subarray(offset,offset+width*4),y*width*4);
      }
      const stage=await identifySection(crop,identify,signal,onStatus);
      if(signal?.aborted)throw cancelled();
      readings.push(analyzePixels(crop,stage));
    }catch(err){
      if(err.name==='AbortError')throw err;
      throw Error('Plant '+i+' of '+(bounds.length-1)+' from left. '+err.message+' Check the row count or scan separately.');
    }finally{crop.data.fill(0);}
  }
  return readings;
}
