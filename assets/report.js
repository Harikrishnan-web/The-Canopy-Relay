import {bedFor, layout, localDate, observationDate, plantCount, slot} from './model.js';

function cell(value) {
  let text = String(value ?? '');
  // Keep user-entered labels and symptoms from executing as spreadsheet formulas.
  if (/^\s*[=+@-]|^[\t\r\n]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

export function inPeriod(p, since) {
  return !since || (p.updatedAt?.toMillis?.() ?? 0) > since;
}

export function* reportRows(farm, docs, since=0) {
  yield ['Date','Bed no.','Vertical no.','Plant no.','No. of leaves','Growth status',
    'Health (%)','Moisture (%)','Tomato count','Disease status','Farm','Plant ID','Source'];
  const legacy = farm.verticals ? null : layout(farm,docs)[0];
  const records = new Map((legacy || docs).map(p => [p.id,p]));
  for (let v = 1; v <= (farm.verticals || 1); v++) {
    const size = legacy ? legacy.length : plantCount(farm,v);
    for (let n = 1; n <= size; n++) {
      const id = slot(v,n), p = records.get(id) || {};
      if(!inPeriod(p,since))continue;
      yield [observationDate(p), legacy ? (p.bed ?? 1) : bedFor(farm,v,n), v, n, p.leaves, p.stage, p.health, p.moisture,
        p.count, p.disease, farm.name, id, p.source];
    }
  }
}

export async function farmCSV(farm, docs, since=0) {
  const parts = ['\uFEFF'];
  let chunk = '';
  for (const row of reportRows(farm,docs,since)) {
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

export async function downloadReport(farm, docs, since=0) {
  const url = URL.createObjectURL(await farmCSV(farm,docs,since));
  const link = document.createElement('a');
  link.href = url;
  link.download = farm.name.replace(/[^\p{L}\p{N}_-]+/gu, '-') + '-' + localDate() + '.csv';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
