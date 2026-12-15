export const stages = ['sapling', 'growing', 'fruiting'];
export const blank = {stage:null, health:null, moisture:null, count:null, disease:null};
// Bed numbers restart in each vertical. Plant IDs remain stable across regrouping.
export function bedCount(farm,v) {
  const beds=farm.bedCounts?.[v] ?? farm.bedsPerVertical ?? 1;
  return Number.isSafeInteger(beds) && beds>0 && beds<=plantCount(farm,v) ? beds : 1;
}
export function totalBeds(farm) {
  const base=farm.bedsPerVertical ?? 1;
  return Object.keys(farm.bedCounts || {}).reduce((sum,v)=>
    +v>=1 && +v<=farm.verticals ? sum+bedCount(farm,v)-base : sum,(farm.verticals||1)*base);
}
// Distribute any remainder one at a time to the earliest beds.
export function bedRange(farm,v,bed) {
  const total=plantCount(farm,v), beds=bedCount(farm,v);
  const size=Math.floor(total/beds), extra=total%beds;
  const start=(bed-1)*size+Math.min(bed-1,extra)+1;
  return {start,end:start+size-1+Number(bed<=extra)};
}
export function bedFor(farm,v,p) {
  const total=plantCount(farm,v), beds=bedCount(farm,v);
  if(beds===1)return 1;
  const size=Math.floor(total/beds), extra=total%beds;
  const split=extra*(size+1);
  return p<=split ? Math.ceil(p/(size+1)) : extra+Math.ceil((p-split)/size);
}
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
  return readingKeys.some(key => key !== 'date' && key !== 'bed' && p[key] != null) &&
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
      return {...blank,species:'tomato',...readings.get(id),bed:bedFor(farm,v,start+j),id};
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


// Build scores from stored positions, including those beyond the current page.
export function verticalScores(farm,docs){
  const result=new Map();
  for(const p of farm.verticals?docs:layout(farm,docs)[0]){
    if(!Number.isFinite(p.health) || (farm.verticals && !positionInFarm(farm,p.id)))continue;
    const v=Number(p.id.slice(1,p.id.indexOf('-')));
    const item=result.get(v) || {sum:0,observed:0};
    item.sum+=p.health;
    item.observed++;
    item.score=Math.round(item.sum/item.observed);
    result.set(v,item);
  }
  return result;
}
export function address(farm,v,p){
  const bed=bedFor(farm,v,p);
  const number=p-bedRange(farm,v,bed).start+1;
  return {bed,number,label:'B'+bed+'V'+v+'P'+number};
}
