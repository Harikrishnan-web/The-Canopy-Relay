import test from 'node:test';
import assert from 'node:assert/strict';
import {setupCalibration} from '../assets/calibration.js';
import {analyzePixels} from '../assets/vision.js';
import {validReferences,moistureEstimate} from '../assets/moisture.js';

function frame({gain=1,soil=80,flat=false,shadow=false,leaves=6,background=195}={}){
  const width=360,height=300,data=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    let color=[background,background,background];
    if(y>207){
      const value=soil+(flat?0:((x*7+y*3)%19)-9);
      const light=shadow && x<115 ? .54 : 1;
      color=[value*1.23*light,value*light,value*.76*light];
    }
    // Three touching leaves per row joined by a slender stem.
    if(x>=178&&x<=182&&y>55&&y<208)color=[42,153,50];
    for(let j=0;j<leaves;j++){
      const cx=102+(j%3)*78,cy=63+Math.floor(j/3)*78;
      if(((x-cx)/42)**2+((y-cy)/29)**2<1)color=[42,153,50];
    }
    const offset=4*(y*width+x);
    for(let c=0;c<3;c++)data[offset+c]=color[c]*gain;
    data[offset+3]=255;
  }
  return {width,height,data};
}

test('separates touching leaves without splitting a single leaf or counting stems',()=>{
  for(const leaves of [1,2,3,6]){
    assert.equal(analyzePixels(frame({leaves}),'growing').leaves,leaves);
  }
});
test('soil appearance resists changes in illumination and background brightness',()=>{
  const estimate=opts=>analyzePixels(frame(opts),'growing').moisture;
  const normal=estimate({});
  assert.ok(Number.isFinite(normal));
  for(const v of [{gain:.65},{gain:1.3},{background:50},{shadow:true}]){
    assert.ok(Math.abs(estimate(v)-normal)<=5);
  }
  assert.ok(estimate({soil:45})>normal && normal>estimate({soil:102}));
  assert.equal(estimate({flat:true}),null);
  assert.equal(estimate({soil:0}),null);
});
test('two measured reference points interpolate, never extrapolate',()=>{
  const dry={signal:.8,measured:25},wet={signal:.4,measured:65};
  assert.ok(validReferences({dry,wet}));
  assert.equal(moistureEstimate(.6,{dry,wet}),45);
  assert.equal(moistureEstimate(.8,{dry,wet}),25);
  assert.equal(moistureEstimate(.3,{dry,wet}),null);
  assert.equal(moistureEstimate(null,{dry,wet}),null);
  assert.equal(validReferences({wet:dry,dry:wet}),false);
  assert.equal(validReferences({dry,wet:{...wet,signal:.77}}),false);
});

test('calibration stores just numeric reference pairs and can be cleared',t=>{
  const store=new Map();
  const original=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    setItem:(k,v)=>store.set(k,v),getItem:k=>store.get(k),removeItem:k=>store.delete(k)
  }});
  t.after(()=>original?Object.defineProperty(globalThis,'localStorage',original):delete globalThis.localStorage);
  const controls={},find=key=>controls[key]??={};
  const onMeasured=t.mock.fn(), cal=setupCalibration(find,onMeasured);
  assert.ok(find('[data-wet]').disabled);
  cal.attach({soilSignal:.84,leaves:10});
  find('[data-measured]').valueAsNumber=30;
  find('[data-dry]').onclick();
  cal.attach({soilSignal:.42,leaves:10});
  find('[data-measured]').valueAsNumber=70;
  find('[data-wet]').onclick();
  assert.equal(onMeasured.mock.callCount(),2);
  assert.deepEqual(JSON.parse([...store.values()][0]),{
    dry:{signal:.84,measured:30},wet:{signal:.42,measured:70}
  });
  assert.equal(cal.apply({soilSignal:.63}).moisture,50);
  assert.equal(cal.apply({soilSignal:.25}).moisture,null);
  find('[data-clear]').onclick();
  assert.equal(store.size,0);
});
