import test from 'node:test';
import assert from 'node:assert/strict';
import {bedCount,bedRange,bedFor,totalBeds,verticalScores, farmMetrics, layout, plantCount, positionInFarm} from '../assets/model.js';

test('mixed verticals restart numbering and use the shared count for missing overrides', () => {
  const farm = {verticals: 3, perVertical: 2, counts: {'1': 1, '3': 3}};
  assert.equal(plantCount(farm, 2), 2);
  assert.deepEqual(layout(farm, []).map(row => row.map(p => p.id)), [
    ['V1-P1'], ['V2-P1', 'V2-P2'], ['V3-P1', 'V3-P2', 'V3-P3']
  ]);
  assert.equal(farmMetrics(farm, []).total, 6);
  for (const key of ['V0-P1', 'V1-P2', 'V4-P1', 'V3-P03', 'V3-P3x']) {
    assert.equal(positionInFarm(farm, key), false, key);
  }
});

test('large farms page verticals and plants independently while keeping whole-farm metrics', () => {
  const farm = {verticals: 1_000_000, perVertical: 1000};
  const readings = [{id: 'V1-P1', health: 70}, {id: 'V999999-P1000', health: 90}];
  const rows = layout(farm, readings, 999999, 8, new Map([[999999, 999]]), 36);
  assert.deepEqual(rows.map(row => row.length), [2, 36]);
  assert.equal(rows[0][1].health, 90);
  assert.equal(rows[1][0].id, 'V1000000-P1');
  assert.deepEqual(farmMetrics(farm, readings), {
    total: 1_000_000_000, observed: 2, score: 80, status: 'Healthy', moisture: null, count: null
  });
});

test('resizing excludes outlying readings, retains zeroes and restores data on expansion', () => {
  const farm = {verticals: 2, perVertical: 2, counts: {2: 1}};
  const readings = [
    {id: 'V1-P1', health: 0, moisture: 0, count: 0},
    {id: 'V1-P2', health: 91, moisture: 65, count: 5},
    {id: 'V2-P2', health: 95, count: 3}
  ];
  assert.deepEqual(farmMetrics(farm, readings), {
    total: 3, observed: 2, score: 46, status: 'Critical', moisture: 33, count: 5
  });
  const expanded = farmMetrics({...farm, counts: {2: 2}}, readings);
  assert.equal(expanded.count, 8);
  assert.equal(expanded.score, 62);
  assert.equal(expanded.status, 'Needs attention');
  assert.equal(farmMetrics(farm, []).status, 'Awaiting readings');
});

test('legacy farms fall back to embedded plants and prefer live documents when available', () => {
  const farm = {plants: [{growthStage: 'Seedling', health: 55, yieldKg: 1.5}]};
  assert.equal(layout(farm, [])[0][0].stage, 'sapling');
  assert.equal(farmMetrics(farm, []).count, null);
  assert.equal(farmMetrics(farm, []).status, 'Needs attention');
  assert.equal(farmMetrics(farm, [{health: 100}]).score, 100);
});

test('vertical scores include zero and later pages but skip empty and removed positions',()=>{
  const farm={verticals:3,perVertical:2,counts:{2:145}};
  const scores=verticalScores(farm,[
    {id:'V1-P1',health:0},{id:'V1-P2',health:89},{id:'V1-P3',health:100},
    {id:'V2-P145',health:75},{id:'V3-P1',moisture:42},{id:'V4-P1',health:12}
  ]);
  assert.equal(scores.get(1).score,45);
  assert.equal(scores.get(1).observed,2);
  assert.equal(scores.get(2).score,75);
  assert.equal(scores.size,2);
});
test('bed numbers are local to a vertical and preserve original plant IDs',()=>{
  const farm={verticals:3,perVertical:38,bedsPerVertical:2,bedCounts:{2:3,3:1},counts:{2:8}};
  assert.equal(totalBeds(farm),6);
  assert.deepEqual(bedRange(farm,1,2),{start:20,end:38});
  const rows=layout(farm,[{id:'V2-P6',bed:7,health:77}]);
  assert.deepEqual(rows[1].map(p=>p.bed),[1,1,1,2,2,2,3,3]);
  assert.equal(rows[1][5].health,77);
  assert.equal(rows[2][37].bed,1);
  assert.equal(bedCount({verticals:24,perVertical:38},24),1);
  for(let n=1;n<=60;n++)for(let beds=1;beds<=n;beds++){
    const f={perVertical:n,bedsPerVertical:beds};
    for(let p=1;p<=n;p++){
      const {start,end}=bedRange(f,1,bedFor(f,1,p));
      assert.ok(start<=p && p<=end);
    }
  }
});
