// A leaf can touch a neighbour through a thin stem. Look for distinct thick
// centres in the foliage, even when all of it belongs to one connected patch.
export function leafCenters(width,height,greenery,light){
  const n=width*height, short=Math.min(width,height);
  const distance=new Uint16Array(n);

  const radius=Math.max(1,Math.round(short*.007));
  const required=(radius*2+1)**2*.59;
  let area=0;
  for(let y=radius;y<height-radius;y++){
    for(let x=radius;x<width-radius;x++){
      if(greenery(x-radius,y-radius,x+radius,y+radius)<required)continue;
      const i=y*width+x;
      // Strong shadow seams can separate overlapping leaves. Ignore fine veins.
      if(Math.max(light[i-radius],light[i+radius],light[i-width*radius],light[i+width*radius])-light[i]>65 &&
        greenery(x-radius,y-radius,x+radius,y+radius)=== (2*radius+1)**2)continue;
      distance[i]=Math.min(distance[i-1]+3,distance[i-width]+3,
        distance[i-width-1]+4,distance[i-width+1]+4);
      area++;
    }
  }
  if(!area)return [];
  // Reverse pass completes the chamfer distance transform (3 units per pixel).
  for(let i=n-width-2;i>width;i--){
    if(distance[i])distance[i]=Math.min(distance[i],distance[i+1]+3,distance[i+width]+3,
      distance[i+width+1]+4,distance[i+width-1]+4);
  }

  // Flood from thick centres toward the outline. When two regions meet,
  // discard the weaker peak unless a clear neck separates them.
  const parent=new Int32Array(n), next=new Int32Array(n), levels=new Int32Array(short*3+1);
  // Scale to the visible canopy so a small plant in a wide frame retains
  // its smaller leaves without counting every lobe of a large, close leaf.
  const minRadius=Math.max(2,Math.sqrt(n)*Math.min(.011,.007+area/n*.014));
  const floor=Math.ceil(minRadius*3);
  for(let i=0;i<n;i++){
    const level=distance[i];
    if(level<floor)continue;
    next[i]=levels[level];levels[level]=i;
  }
  function root(i){
    while(parent[i]!==i){
      parent[i]=parent[parent[i]];
      i=parent[i];
    }
    return i;
  }
  const peaks=[];
  function candidate(i){
    const r=distance[i]/3;
    const x=i%width,y=Math.floor(i/width);
    // Reject thin, straight stems and slivers. Measure the width in several
    // directions so small tilted leaflets can still qualify.
    let narrow=0;
    for(let k=0;k<8;k++){
      const a=k*Math.PI/8, dx=Math.round(r*2.7*Math.cos(a)),dy=Math.round(r*2.7*Math.sin(a));
      const inside=(x,y)=>x>=0 && y>=0 && x<width && y<height && distance[y*width+x]>r*1.65;
      if(inside(x+dx,y+dy)&&inside(x-dx,y-dy))narrow++;
    }
    if(narrow && r<short*.016)return;
    peaks.push({x,y,r});
  }
  function join(i,j,level){
    if(!parent[j])return;
    const a=root(i), b=root(j);
    if(a===b)return;
    const small=distance[a]<distance[b]?a:b;
    parent[small]=small===a?b:a;
    if(distance[small]-level>=Math.max(5,distance[small]*.29))candidate(small);
  }
  for(let level=levels.length-1;level>=floor;level--){
    for(let i=levels[level];i;i=next[i]){
      parent[i]=i;
      join(i,i-1,level);join(i,i+1,level);
      join(i,i-width,level);join(i,i+width,level);
    }
  }
  for(let i=1;i<n;i++)if(parent[i]===i && distance[i]>=floor+3)candidate(i);
  if(area>n*.68 && peaks.length<3)return [];
  // Consolidate neighbouring peaks on the same serrated blade.
  const centers=[];
  for(const p of peaks.sort((a,b)=>b.r-a.r)){
    if(!centers.some(q=>(q.x-p.x)**2+(q.y-p.y)**2 < (q.r+.75*p.r)**2))centers.push(p);
  }
  return centers.map(({x,y})=>[x/width,y/height]);
}
