export const stages = ['sapling', 'growing', 'fruiting'];
export const blank = {stage:null, health:null, moisture:null, count:null, disease:null};
export const slot = (v,p) => `V${v}-P${p}`;
export const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const display = (n,unit='') => Number.isFinite(n) ? n+unit : '—';
export function validReading(p) {
  return stages.includes(p.stage) && [p.health,p.moisture].every(n=>Number.isInteger(n)&&n>=0&&n<=100) &&
    Number.isInteger(p.count)&&p.count>=0&&p.count<=9999 && typeof p.disease==='string'&&p.disease.trim().length>0&&p.disease.length<=80;
}
export function layout(farm, docs) {
  if (!farm.verticals) {
    const rows = docs.length ? docs : farm.plants || [];
    return [rows.map((p,i)=>({...blank,...p,id:slot(1,i+1),species:p.species||'plant',
      stage:({seedling:'sapling','harvest ready':'fruiting'})[p.growthStage?.toLowerCase()]||p.growthStage?.toLowerCase()||null}))];
  }
  const readings=new Map(docs.map(p=>[p.id,p]));
  return Array.from({length:farm.verticals},(_,v)=>Array.from({length:farm.perVertical},(_,p)=>{
    const id=slot(v+1,p+1);
    return {...blank,species:'tomato',...readings.get(id),id};
  }));
}
export function metrics(rows) {
  const plants=rows.flat(), values=key=>plants.map(p=>p[key]).filter(Number.isFinite);
  const avg=a=>a.length?Math.round(a.reduce((s,n)=>s+n,0)/a.length):null;
  const counts=values('count'), score=avg(values('health'));
  return {score,moisture:avg(values('moisture')),count:counts.length?counts.reduce((a,b)=>a+b,0):null,
    total:plants.length,observed:values('health').length,status:score===null?'Awaiting readings':score>=80?'Healthy':score>=55?'Needs attention':'Critical'};
}
export const sampleFarm={id:'sample',name:'Glasshouse One',location:'Tomato greenhouse',verticals:3,perVertical:4};
export const sampleDocs=Array.from({length:12},(_,i)=>({id:slot(Math.floor(i/4)+1,i%4+1),stage:stages[[2,1,2,0,1,2,0,1,2,2,1,0][i]],health:[96,92,88,97,91,84,95,93,89,94,86,96][i],moisture:[64,61,59,66,63,57,65,60,62,64,58,65][i],count:[6,0,4,0,0,5,0,0,7,4,0,0][i],disease:i===5?'Leaf spotting':'None visible'}));