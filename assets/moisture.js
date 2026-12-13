// Compare soil with foliage exposed to the same light. Sample separate tiles
// to limit the influence of pot rims, stems, bright reflections and shadows.
function quantile(sorted,fraction){
  return sorted[Math.floor((sorted.length-1)*fraction)];
}

export function soilSignal({data,width,height},mask,light,leafLight,leafPixels){
  let ref=0, needed=Math.ceil(leafPixels*.8);
  while(ref<255 && (needed-=leafLight[ref])>0)ref++;
  if(ref<55 || ref>=245)return null;
  const values=[];
  let usable=0;
  const columns=new Set(),rows=new Set();
  for(let row=0;row<5;row++){
    const top=Math.floor(height*(.64+row*.068));
    const bottom=Math.floor(height*(.64+(row+1)*.068));
    for(let col=0;col<8;col++){
      const left=Math.floor(width*(.14+col*.09));
      const right=Math.floor(width*(.14+(col+1)*.09));
      const samples=[];
      let brown=0;
      for(let y=top;y<bottom;y++)for(let x=left;x<right;x++){
        const i=y*width+x, p=i*4;
        if(mask[i]===1 || mask[i]===2 || data[p+3]<200 || light[i]<15 || light[i]>210)continue;
        const r=data[p], g=data[p+1], b=data[p+2];
        // Allow dark, near-neutral particles only within a brown, textured tile.
        if(r<g*.98 || r>g*1.65 || g<b*.96 || g>b*1.95 || r-b<3)continue;
        if(r>g*1.065 && r-b>9)brown++;
        samples.push(light[i]);
      }
      const area=(bottom-top)*(right-left);
      if(samples.length<area*.4 || brown<area*.16)continue;
      samples.sort((a,b)=>a-b);
      const median=quantile(samples,.5);
      const texture=(quantile(samples,.85)-quantile(samples,.15))/median;
      if(texture<.085 || texture>1.25)continue;
      values.push(median);usable+=samples.length;
      rows.add(row);columns.add(col);
    }
  }
  if(values.length<4 || usable<width*height*.015 || columns.size<2 || rows.size<2)return null;
  values.sort((a,b)=>a-b);
  const median=quantile(values,.5);
  if(quantile(values,.75)-quantile(values,.25)>median*.57)return null;
  // Reject mixed illumination and inconsistent substrates instead of
  // averaging two very different apparent water levels.
  const consistent=values.filter(v=>Math.abs(v-median)<=median*.24);
  if(consistent.length<Math.ceil(values.length*.7))return null;
  return quantile(consistent,.5)/ref;
}

export function validReferences({dry,wet}){
  const valid=p=>p && Number.isFinite(p.signal) && p.signal>0 &&
    Number.isInteger(p.measured) && p.measured>=0 && p.measured<=100;
  return !!(valid(dry) && valid(wet) && wet.measured-dry.measured>=10 &&
    dry.signal-wet.signal>=.06);
}

export function moistureEstimate(signal,refs={}){
  if(!Number.isFinite(signal) || signal<=0)return null;
  if(validReferences(refs)){
    const {dry,wet}=refs;
    const fraction=(dry.signal-signal)/(dry.signal-wet.signal);
    if(fraction<0 || fraction>1)return null;
    return Math.round(dry.measured+fraction*(wet.measured-dry.measured));
  }
  // Uncalibrated visual index, rounded to avoid suggesting sensor precision.
  const index=100*(1-signal);
  return index>0 && index<100 ? Math.round(index/5)*5 : null;
}
