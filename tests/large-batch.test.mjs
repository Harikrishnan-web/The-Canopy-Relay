import test from 'node:test';
import assert from 'node:assert/strict';
import {setupBatch,remainingTime} from '../assets/batch.js';
import {plantWindow} from '../assets/photo.js';

function soilFrame(width,height,x,y,size){
  const data=new Uint8ClampedArray(width*height*4);
  for(let i=0;i<width*height;i++){
    const dx=(i%width-x)/size,dy=(Math.floor(i/width)-y)/size;
    const noise=i%17;
    data.set(dx*dx+dy*dy<1?[30,155,46,255]:[96+noise,72+noise,56+noise,255],4*i);
  }
  return {width,height,data};
}

test('focus finds off-center foliage covering less than 0.1% amid soil and green noise',()=>{
  const image=soilFrame(640,480,525,95,8);
  image.data.set([20,155,43,255],4*1000);
  const r=plantWindow(image);
  assert.ok(r.x*640<525 && (r.x+r.w)*640>525 && r.w<.1);
  assert.ok(r.y*480<95 && (r.y+r.h)*480>95);
  assert.equal(plantWindow(soilFrame(640,480,-100,-100,3)),null);
});

test('a distant patch of green does not hide a small seedling',()=>{
  const image=soilFrame(640,480,525,95,10);
  for(let y=400;y<405;y++)for(let x=37;x<42;x++)image.data.set([30,155,46,255],4*(y*640+x));
  const r=plantWindow(image);
  assert.ok(r.x>.7 && r.w<.1 && r.y<.25 && r.h<.1);
});

test('150 files in two selections traverse decode, crop, measurement and grouped submission',async t=>{
  let crops=0,calls=0,open=0,peak=0;
  const controls={};
  const root={querySelector:key=>controls[key]??={replaceChildren(){},append(){},reset(){}}};
  const mocks={
    navigator:{hardwareConcurrency:8,deviceMemory:8},
    document:{createElement(tag){
      if(tag==='details')return root;
      if(tag!=='canvas')return {};
      let zoomed=false;
      return {getContext:()=>({
        drawImage(...args){zoomed=args.length===9;if(zoomed)crops++;},
        getImageData(){return zoomed?soilFrame(180,180,90,72,53):soilFrame(320,240,220,90,4);}
      })};
    }},
    Option:class {},
    Image:class {
      naturalWidth=1600;naturalHeight=1200;
      set src(value){peak=Math.max(peak,++open);queueMicrotask(()=>this.onload());}
      removeAttribute(){open--;}
    },
    Worker:class {
      postMessage(){calls++;this.onmessage({data:{scores:{sapling:.52,growing:.31,fruiting:.32,keyboard:.18}}});}
      terminate(){}
    }
  };
  for(const [key,value] of Object.entries(mocks)){
    const old=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,value});
    t.after(()=>old?Object.defineProperty(globalThis,key,old):delete globalThis[key]);
  }
  let saved=[];
  const service={readVersions:async()=>new Map(),saveBatch:async(farm,groups,secret,progress)=>{
    for(const [v,g] of groups){saved.push(...g.rows);progress(v,g.rows.length);}
  }};
  setupBatch({prepend(){}},()=>service,()=>[{name:'Test',id:'x',verticals:2,perVertical:456,bedsPerVertical:12}],false);
  const history=[],entries=[];
  controls.ul.append=li=>entries.push(li.textContent);
  Object.defineProperty(controls.progress,'value',{set(n){
    history.push({n,shown:!controls['[data-report]'].hidden,locked:controls['[data-submit]'].hidden,rows:entries.length});
  }});
  controls.select.value='x';
  const picker=controls['[type=file]'];
  for(let k=0;k<2;k++){
    picker.files=Array.from({length:75},(_,i)=>{
      const p=k*75+i;
      return new File(['test'],'B'+(1+Math.floor(p/38))+'V1P'+(1+p%38)+'.jpg',{type:'image/jpeg'});
    });
    picker.onchange();
  }
  assert.equal(controls['[data-queue]'].textContent,'150 photos selected');
  await controls.form.onsubmit({preventDefault(){}});
  assert.equal(calls,150);
  assert.equal(crops,150);
  assert.equal(peak,2);
  assert.deepEqual(history.filter(x=>x.n>0).map(x=>x.n),Array.from({length:150},(_,i)=>i+1));
  assert.ok(history.every(x=>x.shown && x.locked && x.rows===x.n));
  assert.equal(controls['[data-time]'].textContent,'Complete');
  assert.equal(controls['[data-done]'].textContent,'150 of 150 photos · 100%');
  assert.equal(open,0);
  assert.equal(saved.length,0);
  assert.equal(controls['[data-report]'].hidden,false);
  assert.match(controls['[data-summary]'].textContent,/150 plants ready/);
  await controls['[data-submit]'].onsubmit({preventDefault(){}});
  assert.equal(saved.length,0);
  controls['[type=password]'].value='mock-credential';
  await controls['[data-submit]'].onsubmit({preventDefault(){}});
  assert.equal(controls['[type=password]'].value,'');
  assert.equal(saved.length,150);
  assert.equal(new Set(saved.map(r=>r.p)).size,150);
  assert.ok(saved.every(r=>r.data.stage==='sapling' && !('diagram' in r.data)));
});
test('estimate displays the warmup state and rounds up to whole seconds',()=>{
  assert.equal(remainingTime(Infinity),'Estimating time left…');
  assert.equal(remainingTime(61.2),'About 1m 2s left');
  assert.equal(remainingTime(.4),'About 1s left');
});
