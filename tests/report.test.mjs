import test from 'node:test';
import assert from 'node:assert/strict';
import {validReading, readFields} from '../assets/model.js';
import {reportRows, farmCSV} from '../assets/report.js';

test('a partial save keeps zero and omits blank fields', () => {
  const form = {elements:new Proxy({}, {get:(_,key) => ({value:key==='health'?'0':''})})};
  assert.deepEqual(readFields(form),{health:0});
  assert.ok(validReading({health:92}));
  assert.ok(validReading({leaves:0,bed:2}));
  assert.equal(validReading({date:'2026-12-01'}),false);
  assert.equal(validReading({health:101}),false);
  assert.equal(validReading({leaves:-1}),false);
});

test('reports include all positions across pages, quote text and preserve blanks',async () => {
  const farm = {name:'=farm',verticals:3,perVertical:1,counts:{1:2,2:50}};
  const docs = [{id:'V2-P50',date:'2026-11-01',bed:7,leaves:0,stage:'growing',disease:'A, "B"'},
    {id:'V3-P2',health:99}];
  const rows=[...reportRows(farm,docs)];
  assert.equal(rows.length,54);
  assert.deepEqual(rows[52].slice(0,6),['2026-11-01',1,2,50,0,'growing']);
  assert.equal(rows[53][11],'B1V3P1');
  assert.equal(rows[1][1],1);
  assert.equal(rows[51][1],1);
  assert.equal(rows[53][1],1);
  const csv=await (await farmCSV(farm,docs)).text();
  assert.ok(csv.includes('"A, ""B"""'));
  assert.ok(csv.includes("'=farm"));
  assert.ok(!csv.includes('V3-P2'));
  assert.ok(!csv.includes('undefined'));
});

test('a report period filters by save time and retains full farm data',()=>{
  const farm={name:'Farm',verticals:3,perVertical:2};
  const docs=[{id:'V1-P2',health:90,updatedAt:{toMillis:()=>100}},
    {id:'V3-P1',health:81,date:'2025-01-01',updatedAt:{toMillis:()=>101}}];
  assert.equal([...reportRows(farm,docs,101)].length,1);
  const recent=[...reportRows(farm,docs,100)];
  assert.equal(recent.length,2);
  assert.deepEqual(recent[1].slice(0,4),['2025-01-01',1,3,1]);
  const full=[...reportRows(farm,docs)];
  assert.equal(full.length,7);
  assert.equal(full[2][6],90);
});
test('report uses current bed membership even for older observations',()=>{
  const farm={verticals:1,perVertical:5,bedsPerVertical:2};
  const rows=[...reportRows(farm,[{id:'V1-P4',bed:1,health:80}])].slice(1);
  assert.deepEqual(rows.map(r=>r[1]),[1,1,1,2,2]);
  assert.equal(rows[3][6],80);
  assert.equal(validReading({bed:2,date:'2026-12-11'}),false);
});
test('bed numbering restarts and date endpoints are inclusive',()=>{
 const farm={verticals:1,perVertical:76,bedsPerVertical:2};
 const docs=[{id:'V1-P39',date:'2026-12-01'},{id:'V1-P76',date:'2026-12-15'}];
 const rows=[...reportRows(farm,docs,0,'2026-12-01','2026-12-15')];
 assert.deepEqual(rows.slice(1).map(r=>[r[3],r[11]]),[[1,'B2V1P1'],[38,'B2V1P38']]);
});
test('full reports estimate unscanned numbers while scanned reports omit manual and empty positions',()=>{
  const farm={verticals:1,perVertical:4};
  const docs=[
    {id:'V1-P1',source:'scan',health:80,count:0,leaves:6,date:'2026-12-01'},
    {id:'V1-P2',source:'scan',health:100,count:4,moisture:64,date:'2026-12-03'},
    {id:'V1-P3',source:'manual',health:50,date:'2026-12-03'},
    {id:'V1-P5',source:'scan',health:0}
  ];
  const rows=[...reportRows(farm,docs)];
  assert.equal(rows.length,5);
  assert.equal(rows[3][6],50);
  assert.equal(rows[3][8],2);
  assert.deepEqual(rows[4].slice(4,10),[6,undefined,90,64,2,undefined]);
  assert.equal(rows[4][12],'Farm average');
  assert.equal(docs[2].count,undefined);
  assert.deepEqual([...reportRows(farm,docs,0,'','','scanned')].slice(1).map(r=>r[3]),[1,2]);
  assert.equal([...reportRows(farm,docs,0,'2026-12-03','','scanned')].length,2);
  assert.equal([...reportRows(farm,docs,0,'2026-12-03')][2][8],4);
});
