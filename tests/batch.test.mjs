import test from 'node:test';
import assert from 'node:assert/strict';
import {photoTarget,combine} from '../assets/batch.js';
import {address} from '../assets/model.js';
test('batch addresses round trip all 912 positions and reject cross-bed overflow',()=>{
 const f={verticals:2,perVertical:456,bedCounts:{1:12,2:12}};
 for(let v=1;v<=2;v++)for(let p=1;p<=456;p++){
   const {label}=address(f,v,p);
   assert.equal(photoTarget(label+'_2.jpg',f).p,p);
 }
 assert.equal(photoTarget('B2V1P1.jpg',f).p,39);
 assert.equal(photoTarget('B12V2P38 (1).JPG',f).p,456);
 for(const name of ['B2V1P39.jpg','B1V3P1.jpg','B0V1P1.jpg','B1V1P1.png.exe'])assert.throws(()=>photoTarget(name,f));
});
test('multiple views merge without adding duplicated fruit or uploading images',()=>{
 const first={health:80,moisture:null,count:4,leaves:10,stage:'fruiting',disease:'Clear',diagram:{}};
 const result=combine([first,{...first,health:90,count:3,moisture:52,leaves:12}],2);
 assert.equal(result.health,85);
 assert.equal(result.leaves,12);
 assert.equal(result.count,4);
 assert.equal(result.moisture,52);
 assert.ok(!('diagram' in result));
 assert.ok(!('stage' in combine([first,{...first,stage:'growing'}],2)));
});
