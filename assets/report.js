import {positionInFarm,address, layout, localDate, observationDate, plantCount, slot} from './model.js';

function cell(value) {
  let text = String(value ?? '');
  // Keep user-entered labels and symptoms from executing as spreadsheet formulas.
  if (/^\s*[=+@-]|^[\t\r\n]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

export function inPeriod(p, since, from="", to="") {
  const date=observationDate(p);
  if((from||to) && (!date || (from && date<from) || (to && date>to)))return false;
  return !since || (p.updatedAt?.toMillis?.() ?? 0) > since;
}

// Estimates are presentation-only. Never pass them to the editor or Firestore.
const fields=['health','moisture','leaves','count'];
export function scanMeans(farm,docs){
  const totals={},counts={};
  for(const p of docs){
    if(p.source!=='scan'||!positionInFarm(farm,p.id))continue;
    for(const key of fields)if(Number.isFinite(p[key])){
      totals[key]=(totals[key]??0)+p[key];
      counts[key]=(counts[key]??0)+1;
    }
  }
  return Object.fromEntries(Object.keys(totals).map(k=>[k,Math.round(totals[k]/counts[k])]));
}

export function withMeans(p,means){
  if(p.source==='scan')return p;
  const added=fields.filter(key=>p[key]==null && Number.isFinite(means[key]));
  if(!added.length)return p;
  const view={...p,estimated:added};
  for(const key of added)view[key]=means[key];
  return view;
}

export function* reportRows(farm, docs, since=0,from="",to="",mode="full") {
  yield ['Date','Bed no.','Vertical no.','Plant no.','No. of leaves','Growth status',
    'Health (%)','Moisture (%)','Tomato count','Disease status','Farm','Plant ID','Source','Estimated fields'];
  const legacy = farm.verticals ? null : layout(farm,docs)[0];
  const means=mode==='full'&&!legacy?scanMeans(farm,docs.filter(p=>inPeriod(p,since,from,to))):{};
  const records = new Map((legacy || docs).map(p => [p.id,p]));
  for (let v = 1; v <= (farm.verticals || 1); v++) {
    const size = legacy ? legacy.length : plantCount(farm,v);
    for (let n = 1; n <= size; n++) {
      const id = slot(v,n), record = records.get(id) || {};
      if(mode==='scanned' && record.source!=='scan')continue;
      const p=withMeans(record,means);
      if(!inPeriod(p,since,from,to))continue;
      const {bed,number,label}=address(farm,v,n);
      yield [observationDate(p), bed, v, number, p.leaves, p.stage, p.health, p.moisture,
        p.count, p.disease, farm.name, label, p.source || (p.estimated?'Farm average':''), p.estimated?.map(k=>k==='count'?'tomatoes':k).join(', ')];
    }
  }
}

export async function farmCSV(farm, docs, since=0,from="",to="",mode="full") {
  const parts = ['\uFEFF'];
  let chunk = '';
  for (const row of reportRows(farm,docs,since,from,to,mode)) {
    chunk += row.map(cell).join(',') + '\r\n';
    if (chunk.length > 256000) {
      parts.push(chunk);
      chunk = '';
      await new Promise(resolve => setTimeout(resolve,0));
    }
  }
  parts.push(chunk);
  return new Blob(parts,{type:'text/csv;charset=utf-8;'});
}

export async function downloadReport(farm, docs, since=0,from="",to="",mode="full") {
  const url = URL.createObjectURL(await farmCSV(farm,docs,since,from,to,mode));
  const link = document.createElement('a');
  link.href = url;
  link.download = farm.name.replace(/[^\p{L}\p{N}_-]+/gu, '-') + '-' + mode + '-' + localDate() + '.csv';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
