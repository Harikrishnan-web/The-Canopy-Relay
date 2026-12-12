// A leaf can touch a neighbour through a thin stem. Look for distinct thick
// centres in the foliage, even when all of it belongs to one connected patch.
export function countLeaves(width,height,greenery,light){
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
      if(Math.max(light[i-radius],light[i+radius],light[i-width*radius],light[i+width*radius])-light[i]>65)continue;
      distance[i]=Math.min(distance[i-1]+3,distance[i-width]+3,
        distance[i-width-1]+4,distance[i-width+1]+4);
      area++;
    }
  }
  if(!area)return null;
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
  const minRadius=Math.max(2,Math.sqrt(n)*Math.min(.019,.013+area/n*.027));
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
  let count=0;
  function join(i,j,level){
    if(!parent[j])return;
    const a=root(i), b=root(j);
    if(a===b)return;
    const small=distance[a]<distance[b]?a:b;
    parent[small]=small===a?b:a;
    if(distance[small]-level>=Math.max(6,distance[small]*.35))count++;
  }
  for(let level=levels.length-1;level>=floor;level--){
    for(let i=levels[level];i;i=next[i]){
      parent[i]=i;
      join(i,i-1,level);join(i,i+1,level);
      join(i,i-width,level);join(i,i+width,level);
    }
  }
  for(let i=1;i<n;i++)if(parent[i]===i && distance[i]>=floor+4)count++;
  if(area>n*.68 && count<3)return null;
  return count || null;
}
