// TinyCLIP RGB normalization for a view of the full plant. Preserve the frame
// edges where fruit or small true leaves may be the only useful evidence.
export function preprocess({data,width,height}) {
  const side=224, plane=side*side, output=new Float32Array(plane*3);
  const mean=[.48145466,.4578275,.40821073], sd=[.26862954,.26130258,.27577711];
  for(let y=0;y<side;y++){
    const fy=Math.max(0,(y+.5)*height/side-.5), y0=Math.floor(fy), wy=fy-y0;
    for(let x=0;x<side;x++){
      const fx=Math.max(0,(x+.5)*width/side-.5), x0=Math.floor(fx), wx=fx-x0;
      const a=4*(y0*width+x0), dx=x0+1<width?4:0, dy=y0+1<height?width*4:0;
      for(let c=0;c<3;c++){
        const i=a+c;
        const top=data[i]*(1-wx)+data[i+dx]*wx;
        const bottom=data[i+dy]*(1-wx)+data[i+dy+dx]*wx;
        output[c*plane+y*side+x]=((top*(1-wy)+bottom*wy)/255-mean[c])/sd[c];
      }
    }
  }
  return output;
}

export function scoreLabels(vector,labels,bank){
  if(vector.length!==512 || labels.length*512!==bank.length)throw Error('Invalid crop classifier');
  const scores={};
  labels.forEach((label,i)=>{
    let score=0;
    for(let k=0;k<vector.length;k++)score+=vector[k]*bank[i*512+k];
    scores[label]=Math.max(scores[label]??-Infinity,score);
  });
  return scores;
}

// Scores are similarities, not calibrated probabilities. Abstain on ties.
export function tomatoStage(scores){
  const stages=['sapling','growing','fruiting'].sort((a,b)=>scores[b]-scores[a]);
  const best=scores[stages[0]];
  const negative=Math.max(...Object.entries(scores).filter(([k])=>!stages.includes(k)).map(([,s])=>s));
  if(!Number.isFinite(best+negative) || best<.39 || best-negative<.0025){
    throw Error('Tomato plant not confirmed. Center one plant with clear tomato leaves and its stem in daylight.');
  }
  if(!(best-scores[stages[1]]>=.003)){
    throw Error('Growth stage is unclear. Include the whole plant, true leaves and any fruit.');
  }
  return stages[0];
}
