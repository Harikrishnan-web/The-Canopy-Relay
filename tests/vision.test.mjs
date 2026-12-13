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
import {analyzeFrame,analyzeRow,rowBounds} from '../assets/photo.js';
import {assignments,destinations} from '../assets/scan-review.js';

test('wide view separates spaced canopies and checks each tomato independently',async()=>{
  const a=frame({leaves:3,soil:53}),b=frame({leaves:6,soil:91});
  const width=720,height=300,data=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++)for(const [i,img] of [a,b].entries()){
    data.set(img.data.subarray(y*1440,(y+1)*1440),(2*y+i)*1440);
  }
  const row={width,height,data};
  assert.deepEqual(rowBounds(row),[0,360,720]);
  assert.deepEqual(rowBounds(row,3),[0,240,480,720]);
  const crops=[];
  const results=await analyzeRow(row,{},async crop=>{crops.push(crop);return crops.length===1?'sapling':'growing';});
  assert.deepEqual(results.map(r=>r.leaves),[3,6]);
  assert.deepEqual(results.map(r=>r.stage),['sapling','growing']);
  assert.ok(results[0].moisture>results[1].moisture);
  assert.ok(crops.every(c=>c.data.every(n=>!n)));
  await assert.rejects(analyzeRow(row,{},()=>{throw Error('Not tomato');}),/Plant 1 of 2/);
});

test('selected plants and entire beds map in order and filter out all diagram data',()=>{
  const range={start:6,end:10};
  const items=[{leaves:6,health:89,diagram:{}},{leaves:8,health:67,soilSignal:.1}];
  const selected=destinations(range,'selected',0,'10,6,6');
  assert.deepEqual(selected,[6,10]);
  assert.deepEqual(destinations(range,'selected',0,'7-9'),[7,8,9]);
  assert.deepEqual(destinations(range,'one',9),[9]);
  assert.throws(()=>destinations(range,'selected',0,'3-7'));
  assert.throws(()=>destinations(range,'selected',0,'7,11'));
  const whole=destinations(range,'bed');
  assert.deepEqual(whole,[6,7,8,9,10]);
  assert.deepEqual(assignments(selected,items,1,'ordered',2),[
    {p:6,data:{bed:2,leaves:6,health:89}},{p:10,data:{bed:2,leaves:8,health:67}}]);
  assert.throws(()=>assignments(whole,items,0,'ordered',2));
  assert.ok(assignments(whole,items,1,'repeat',2).every(r=>r.data.health===67));
});

test('small visible leaflets are retained, while brown soil outside the canopy is ignored',()=>{
  const image=frame(),{data,width}=image;
  function oval(x,y,rx,ry,rgb){
    for(let i=-rx;i<=rx;i++)for(let j=-ry;j<=ry;j++){
      if((i/rx)**2+(j/ry)**2<1)data.set(rgb,4*((y+j)*width+x+i));
    }
  }
  for(const x of [30,330])oval(x,125,11,6,[40,135,47]);
  const healthy=analyzePixels(image,'growing');
  assert.equal(healthy.leaves,8);
  assert.equal(healthy.health,100);
  assert.equal(healthy.diagram.points.length,8);
  for(const x of [102,180,258])oval(x,63,5,4,[104,78,52]);
  const damaged=analyzePixels(image,'growing');
  assert.match(damaged.disease,/spots/);
  assert.ok(damaged.health<healthy.health);
  assert.equal(damaged.leaves,8);
});

test('conflicting soil regions give no moisture estimate',()=>{
  const image=frame(),dry=frame({soil:135});
  for(let y=208;y<300;y++)image.data.set(dry.data.subarray(y*1440,y*1440+720),y*1440);
  assert.equal(analyzePixels(image,'growing').moisture,null);
});
test('one plant in a wide photo uses the same analysis resolution as a close-up',async t=>{
  const widths=[];
  const globals={
    document:{createElement(){
      return {getContext:()=>({drawImage(){},getImageData(x,y,w){widths.push(w);return frame();}})};
    }},
    Worker:class {
      postMessage(){this.onmessage({data:{scores:{sapling:.46,growing:.34,fruiting:.31,other:.28}}});}
      terminate(){}
    }
  };
  for(const [key,value] of Object.entries(globals)){
    const prior=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{value,configurable:true});
    t.after(()=>prior?Object.defineProperty(globalThis,key,prior):delete globalThis[key]);
  }
  const image={naturalWidth:1920,naturalHeight:1080};
  const first=await analyzeFrame(image);
  const [second]=await analyzeFrame(image,{wide:true});
  assert.deepEqual(widths,[640,1280,640]);
  assert.deepEqual(second,first);
});
test('ambiguous wide segments get a foliage-only second check without losing soil data',async()=>{
  const image=frame();
  const calls=[];
  const [reading]=await analyzeRow(image,{expected:1},async crop=>{
    calls.push(crop);
    if(calls.length===1)throw Error('Tomato plant not confirmed.');
    return 'growing';
  });
  assert.equal(calls.length,2);
  assert.ok(calls[1].height<image.height);
  assert.ok(calls.every(crop=>crop.data.every(n=>!n)));
  assert.equal(reading.leaves,6);
  assert.equal(reading.moisture,analyzePixels(image,'growing').moisture);
});
test('wide mode separates three crowns linked by overlapping branches',()=>{
  const width=720,height=360,data=new Uint8ClampedArray(width*height*4);
  for(let x=0;x<width;x++)for(let y=0;y<height;y++){
    const canopy=[130,360,590].some(cx=>((x-cx)/94)**2+((y-117)/80)**2<1);
    const branch=y>118 && y<140 && x>130 && x<590;
    data.set(canopy||branch?[50,161,55,255]:[180,180,180,255],4*(y*width+x));
  }
  assert.equal(rowBounds({width,height,data}).length-1,3);
});
