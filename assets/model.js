export const stages = ['sapling', 'growing', 'fruiting'];
export const blank = {stage:null, health:null, moisture:null, count:null, disease:null};
// Each physical bed has two consecutive verticals, starting with V1 and V2.
export const bedFor = vertical => Math.ceil(vertical / 2);
export const slot = (v,p) => `V${v}-P${p}`;
export function plantCount(farm, vertical) {
  const count = farm.counts?.[vertical] ?? farm.perVertical;
  return Number.isSafeInteger(count) && count > 0 ? count : 0;
}
export const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const display = (n,unit='') => Number.isFinite(n) ? n+unit : '—';
export const readingKeys = ['stage','health','moisture','count','disease','leaves','bed','date'];
export function localDate(date = new Date()) {
  return new Date(date.getTime() - date.getTimezoneOffset()*60000).toISOString().slice(0,10);
}
export function observationDate(p) {
  return p.date || (p.updatedAt?.toDate ? localDate(p.updatedAt.toDate()) : '');
}
export function readFields(form) {
  const data = {};
  for (const key of readingKeys) {
    const value = form.elements[key].value.trim();
    if (value) data[key] = ['stage','disease','date'].includes(key) ? value : Number(value);
  }
  return data;
}
export function validReading(p) {
  const whole = n => Number.isSafeInteger(n) && n >= 0;
  return readingKeys.some(key => key !== 'date' && p[key] != null) &&
    (p.stage == null || stages.includes(p.stage)) &&
    [p.health,p.moisture].every(n=> n == null || (whole(n) && n <= 100)) &&
    (p.count == null || (whole(p.count) && p.count <= 9999)) &&
    (p.leaves == null || whole(p.leaves)) && (p.bed == null || (whole(p.bed) && p.bed > 0)) &&
    (p.date == null || /^\d{4}-\d{2}-\d{2}$/.test(p.date)) &&
    (p.disease == null || (typeof p.disease==='string' && p.disease.trim().length>0 && p.disease.length<=80));
}
export function positionInFarm(farm, key) {
  const match = /^V([1-9]\d*)-P([1-9]\d*)$/.exec(key);
  if (!match) return false;
  const v=Number(match[1]), p=Number(match[2]);
  return v <= farm.verticals && p <= plantCount(farm,v);
}

// Calculate totals from the dimensions and recorded positions, independent of the visible page.
export function farmMetrics(farm, docs) {
  if (!farm.verticals) return metrics(layout(farm,docs));
  const result = metrics([docs.filter(p=>positionInFarm(farm,p.id))]);
  const overrides = Object.entries(farm.counts || {}).filter(([v])=>Number(v)>=1 && Number(v)<=farm.verticals);
  result.total = (farm.verticals-overrides.length)*farm.perVertical +
    overrides.reduce((sum,[v])=>sum+plantCount(farm,v),0);
  return result;
}
export function layout(farm, docs, first=1, limit=farm.verticals, starts=new Map(), pageSize=Infinity) {
  if (!farm.verticals) {
    const rows = docs.length ? docs : farm.plants || [];
    return [rows.map((p,i)=>({...blank,bed:1,...p,id:slot(1,i+1),species:p.species||'plant',
      stage:({seedling:'sapling','harvest ready':'fruiting'})[p.growthStage?.toLowerCase()]||p.growthStage?.toLowerCase()||null}))];
  }
  const readings=new Map(docs.map(p=>[p.id,p]));
  return Array.from({length:Math.min(limit,farm.verticals-first+1)},(_,i)=>{
    const v=first+i, start=starts.get(v) || 1;
    const size=Math.min(pageSize,plantCount(farm,v)-start+1);
    return Array.from({length:size},(_,j)=>{
      const id=slot(v,start+j);
      return {...blank,bed:bedFor(v),species:'tomato',...readings.get(id),id};
    });
  });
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
