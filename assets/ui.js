import {layout,display,escape,validReading,sampleFarm,sampleDocs} from './model.js';
import {plantArt} from './art.js';
export const $=id=>document.getElementById(id);
export const icon=n=>`<svg class="icon" aria-hidden="true"><use href="./assets/icons.svg#${n}"/></svg>`;
export const cloud=import('./cloud.js');
export function workspace({admin=false,onRender,onError}){
 let list=[],farm,docs=[],rows=[],stopPlants=()=>{},stopFarms=()=>{},stopToggle=()=>{},enabled=false,active=null,worker=null,source='manual',generation=0,listenerKey=null;
 const dialog=$('detail'),form=$('reading');
 function cancel(){worker?.terminate();worker=null;$('photo').value='';$('photo').disabled=false;}
 function close(){cancel();active=null;if(dialog.open)dialog.close();}
 function render(){
   rows=farm?layout(farm,docs):[];
   $('racks').innerHTML=rows.map((row,i)=>`<article class="lane"><div class="rack-head"><h3>${icon('rack')}Vertical ${String(i+1).padStart(2,'0')}</h3><small>${row.length} plants</small></div><div class="plants">${row.map(p=>`<button type="button" class="plant" data-slot="${escape(p.id)}" aria-label="Inspect ${escape(p.id)}">${plantArt(p)}<span><strong>${escape(p.id)}</strong><span class="stage">${escape(p.stage||'Unrecorded')}</span><span class="health">${display(p.health,'%')} health</span><span class="bar"><i style="width:${Number.isFinite(p.health)?Math.max(0,Math.min(100,p.health)):0}%"></i></span><span class="plant-stats" title="Moisture and tomato count">${icon('water')} ${display(p.moisture,'%')} ${icon('fruit')} ${display(p.count)}</span><span class="disease">${escape(p.disease||'No disease reading')}</span></span></button>`).join('')}</div></article>`).join('');
   if(active&&!rows.flat().some(p=>p.id===active.id))close();
   onRender(farm,rows);
 }
 function select(id){
   const next=list.find(f=>f.id===id)||list[0]||(!admin?sampleFarm:null);
   const same=next?.id===farm?.id;
   farm=next;
   $('farm').innerHTML=(list.length?list:(farm?[farm]:[])).map(f=>`<option value="${escape(f.id)}">${escape(f.name)}</option>`).join('');
   if(farm)$('farm').value=farm.id;
   if(same){render();return;}
   stopPlants();generation++;close();docs=farm===sampleFarm?sampleDocs:[];render();
   if(farm&&farm!==sampleFarm){const key=generation;cloud.then(c=>{
     if(key!==generation)return;
     stopPlants=c.readings(farm.id,data=>{if(key===generation){docs=data;render();}},e=>{if(key===generation){docs=[];close();render();onError(e);}});
   }).catch(onError);}
 }
 function setEnabled(value){
   enabled=value;
   if(!admin&&active){
     $('scanner').hidden=!(value&&farm?.schema===2);
     if(!value){cancel();form.hidden=true;}
   }
 }
 async function start(){const c=await cloud;stopFarms=c.farms(data=>{list=data;select(farm?.id);},e=>{list=[];select(null);onError(e);});
 stopToggle=c.toggleChanges(setEnabled,()=>setEnabled(false));}
 function stop(){stopFarms();stopPlants();stopToggle();generation++;list=[];select(null);close();}
 $('farm').onchange=e=>select(e.target.value);
 function fill(data){for(const key of ['stage','health','moisture','count','disease'])form.elements[key].value=data[key]??'';}
 $('racks').onclick=e=>{
   const button=e.target.closest('[data-slot]');if(!button)return;
   active=rows.flat().find(p=>p.id===button.dataset.slot);if(!active)return;
   const p=active;source='manual';listenerKey=farm.id;
   $('detailTitle').textContent=p.id;
   $('detailBody').innerHTML=`<div class="detail-art">${plantArt(p)}<div><b>${escape(farm.name)}</b><span class="stage">${escape(p.species)} · ${escape(p.stage||'Unrecorded')}</span></div></div><dl class="facts">${[['Health',display(p.health,'%')],['Moisture',display(p.moisture,'%')],['Tomato count',display(p.count)],['Disease status',p.disease||'Unrecorded']].map(([k,v])=>`<div><dt>${k}</dt><dd>${escape(v)}</dd></div>`).join('')}</dl>${p.source==='scan'?'<p>Photo-based estimates</p>':''}`;
   const writable=farm!==sampleFarm&&farm.schema===2;
   $('scanner').hidden=!(writable&&(admin||enabled));form.hidden=!(writable&&admin);fill(p);
   $('scanState').textContent='';$('saveState').textContent='';dialog.showModal();
 };
 $('closeDetail').onclick=close;dialog.addEventListener('close',()=>{active=null;cancel();});
 $('photo').onchange=async e=>{
   let file=e.target.files[0];e.target.value='';if(!file||!active||(!admin&&!enabled))return;
   if(file.size>10*1024*1024||!['image/png','image/jpeg','image/webp'].includes(file.type)){$('scanState').textContent='Choose a JPEG, PNG or WebP up to 10 MB.';return;}
   cancel();$('photo').disabled=true;$('scanState').textContent='Loading the on-device vision model. The first download may take a few minutes.';
   form.hidden=true;worker=new Worker(new URL('./vision.js',import.meta.url),{type:'module'});
   const current=worker;
   function failed(message){if(current!==worker)return;cancel();$('scanState').textContent=message;form.hidden=!admin;}
   worker.onerror=()=>failed('Vision model unavailable. Check the connection and browser WebGPU support.');
   worker.onmessage=({data})=>{
     if(current!==worker)return;
     if(data.error){failed(data.error);return;}
     if(data.status){$('scanState').textContent=data.status;return;}
     cancel();source='scan';fill(data.reading);form.hidden=false;
     if(!admin&&validReading(data.reading)){form.requestSubmit();return;}$('scanState').textContent='Review the visual estimates. Fill any uncertain readings before saving.';
   };
   worker.postMessage(file);file=null;
 };
 form.onsubmit=async e=>{
   e.preventDefault();if(!active||(!admin&&(!enabled||source!=='scan')))return;
   const data=Object.fromEntries(new FormData(form));for(const k of ['health','moisture','count'])data[k]=Number(data[k]);
   data.disease=data.disease.trim();if(!validReading(data)){$('saveState').textContent='Complete all fields with valid readings.';return;}
   const button=form.querySelector('button'),target=active;button.disabled=true;
   try{await (await cloud).save(listenerKey,target.id,data,source,target.updatedAt);if(active===target)close();}
   catch(err){if(active===target)$('saveState').textContent=err.message;}finally{button.disabled=false;}
 };
 select(null);
 return {start,stop,select,get farm(){return farm;}};
}