import test from 'node:test';
import assert from 'node:assert/strict';
import {tomatoStage,scoreLabels} from '../assets/classifier.js';
import {analyzePixels} from '../assets/vision.js';

const scores={sapling:.32,growing:.31,fruiting:.30,keyboard:.22,basil:.33};
test('object, competing crop, weak signal and stage ties fail closed',()=>{
  for(const sample of [scores,{...scores,keyboard:.48,growing:.41},{...scores,basil:.47,sapling:.46},
    {...scores,sapling:.43,growing:.429},{...scores,basil:.45,fruiting:.451}]){
    assert.throws(()=>tomatoStage(sample));
  }
  assert.throws(()=>analyzePixels({width:200,height:200,data:new Uint8ClampedArray(160000)}),/Confirm/);
});
test('semantic evidence selects all three stages independently of the red pixel count',()=>{
  for(const label of ['sapling','growing','fruiting']){
    assert.equal(tomatoStage({...scores,[label]:.45}),label);
  }
  const vector=new Float32Array(512);vector[0]=1;
  const bank=new Float32Array(1024);bank[0]=.125;bank[512]=.5;
  assert.equal(scoreLabels(vector,['sapling','sapling'],bank).sapling,.5);
});
