import {downloadReport} from './report.js';
import {setupCamera} from './camera.js';
import {bedFor,readingKeys,readFields,localDate,observationDate,layout,plantCount,positionInFarm,display,escape,validReading,sampleFarm,sampleDocs} from './model.js';
import {plantArt} from './art.js';
export const $=id=>document.getElementById(id);
export const icon=n=>`<svg class="icon" aria-hidden="true"><use href="./assets/icons.svg#${n}"/></svg>`;
export const cloud=import('./cloud.js');
export function workspace({admin=false,onRender,onError}){
 let list=[],farm,docs=[],rows=[],stopPlants=()=>{},stopFarms=()=>{},stopToggle=()=>{},active=null,source='manual',generation=0,listenerKey=null;
 const dialog=$('detail'),form=$('reading');
 const camera=admin?setupCamera($('capture'),reading=>{
   if(!active)return;
   source='scan';fill({...reading,date:localDate()},true);
   form.elements.stage.focus();
 }):null;
 const requested = new URLSearchParams(location.search);
 let wanted = requested.get('farm'), target = requested.get('plant');
 const rowSize=8, plantPageSize=36;
 const starts=new Map();
 let first=1, loaded=false, exporting=false;
 function reportState(){ $('report').disabled=!farm||!loaded||exporting; }
 $('report').onclick=async()=>{
   if(!farm||!loaded||exporting)return;
   exporting=true;reportState();$('report').textContent='Preparing CSV…';
   try{await downloadReport(farm,docs);}
   catch(error){onError(error);}
   finally{exporting=false;reportState();$('report').textContent='Download report';}
 };
 function cancel(){camera?.stop();}
 function close(){cancel();active=null;if(dialog.open)dialog.close();}
 function pageBar(label,number,total,size,v=0){
   if(total<=size)return '';
   const end=Math.min(number+size-1,total);
   return `<div class="page-controls" data-row="${v}">
     <button type="button" data-move="-1" ${number===1?'disabled':''}>Previous</button>
     <label>${label} <input type="number" min="1" max="${total}" inputmode="numeric" value="${number}" aria-label="Go to ${label.toLowerCase()}"></label>
     <span>${number}–${end} of ${total}</span>
     <button type="button" data-move="1" ${end===total?'disabled':''}>Next</button>
   </div>`;
 }
 function plantCard(p){return `<button type="button" class="plant" data-slot="${escape(p.id)}" aria-label="Inspect ${escape(p.id)}">${plantArt(p)}<span><strong>${escape(p.id)}</strong><span class="stage">${escape(p.stage||'Unrecorded')}</span><span class="health">${display(p.health,'%')} health</span><span class="bar"><i style="width:${Number.isFinite(p.health)?Math.max(0,Math.min(100,p.health)):0}%"></i></span><span class="plant-stats" title="Moisture, tomatoes and leaves">${icon('water')} ${display(p.moisture,'%')} ${icon('fruit')} ${display(p.count)} ${icon('plant')} ${display(p.leaves)}</span><span class="disease">${escape(p.disease||'No disease reading')}</span></span></button>`;}
 function render(){
   reportState();
   if(farm?.verticals){
     if(first>farm.verticals)first=1;
     for(const [v,start] of starts)if(v>farm.verticals||start>plantCount(farm,v))starts.delete(v);
   }
   rows=farm?layout(farm,docs,first,rowSize,starts,plantPageSize):[];
   const lanes=rows.map((row,i)=>{
     const v=first+i, count=farm.verticals?plantCount(farm,v):row.length;
     return `<article class="lane" data-vertical="${v}">
       <div class="rack-head"><h3>${icon('rack')}Bed ${bedFor(v)} · Vertical ${String(v).padStart(2,'0')}</h3><small>${count} ${count===1?'plant':'plants'}</small></div>
       ${farm.verticals?pageBar('Plant',starts.get(v)||1,count,plantPageSize,v):''}
       <div class="plants">${row.map(plantCard).join('')}</div>
     </article>`;
   });
   $('racks').innerHTML=(farm?.verticals?pageBar('Vertical',first,farm.verticals,rowSize):'')+lanes.join('');
   if(active){
     const current=rows.flat().find(p=>p.id===active.id);
     if(!current)close();
     else showDetails(current);
   }
   onRender(farm,rows,docs);
 }
 function movePage(bar,step){
   const v=Number(bar.dataset.row),input=bar.querySelector('input');
   if(!input.checkValidity()||!input.value){input.reportValidity();return;}
   const size=v?plantPageSize:rowSize;
   const next=Math.max(1,Math.min(Number(input.max),Number(input.value)+step*size));
   if(v)starts.set(v,next);else first=next;
   render();
   $('racks').querySelector('[data-row="'+v+'"]')?.scrollIntoView({block:'nearest'});
 }
 $('racks').onchange=e=>{
   const bar=e.target.closest('[data-row]');
   if(bar)movePage(bar,0);
 };
 function select(id){
   const next=list.find(f=>f.id===wanted)||list.find(f=>f.id===id)||list[0]||(!admin?sampleFarm:null);
   const same=next?.id===farm?.id;
   farm=next;
   $('farm').innerHTML=(list.length?list:(farm?[farm]:[])).map(f=>`<option value="${escape(f.id)}">${escape(f.name)}</option>`).join('');
   if(farm)$('farm').value=farm.id;
   if(same){render();return;}
   stopPlants();generation++;close();first=1;starts.clear();
   if(farm && wanted===farm.id && positionInFarm(farm,target)){
     const [v,p]=target.slice(1).split('-P').map(Number);
     first=Math.floor((v-1)/rowSize)*rowSize+1;
     starts.set(v,Math.floor((p-1)/plantPageSize)*plantPageSize+1);
   }
   loaded=farm===sampleFarm;docs=loaded?sampleDocs:[];render();
   if(farm&&farm!==sampleFarm){const key=generation;cloud.then(c=>{
     if(key!==generation)return;
     stopPlants=c.readings(farm.id,(data,cached)=>{
       if(key!==generation)return;
       loaded=!cached;docs=data;render();
       if(!cached && wanted===farm.id){
         if(positionInFarm(farm,target))$('racks').querySelector('[data-slot="'+target+'"]')?.click();
         wanted=null;target=null;
       }
     },e=>{if(key===generation){loaded=false;docs=[];close();render();onError(e);}});
   }).catch(onError);}
 }
 function setEnabled(value){
   if($('scanLink'))$('scanLink').hidden=!value;

 }
 async function start(){const c=await cloud;stopFarms=c.farms(data=>{list=data;select(farm?.id);},e=>{list=[];select(null);onError(e);});
 stopToggle=c.toggleChanges(setEnabled,()=>setEnabled(false));}
 function stop(){setEnabled(false);stopFarms();stopPlants();stopToggle();generation++;list=[];select(null);close();}
 $('farm').onchange=e=>{wanted=null;target=null;select(e.target.value);};
 function fill(data,partial=false){
   for(const key of readingKeys){
     if(partial&&!(key in data))continue;
     form.elements[key].value=key==='date'?(observationDate(data)||localDate()):(data[key]??'');
   }
 }
 function showDetails(p){
   $('detailTitle').textContent=p.id;
   $('detailBody').innerHTML=`<div class="detail-art">${plantArt(p)}<div><b>${escape(farm.name)}</b><span class="stage">${escape(p.species)} · ${escape(p.stage||'Unrecorded')}</span></div></div><dl class="facts">${[['Date',observationDate(p)||'—'],['Bed no.',display(p.bed)],['Leaves',display(p.leaves)],['Growth stage',p.stage||'—'],['Health',display(p.health,'%')],['Moisture',display(p.moisture,'%')],['Tomato count',display(p.count)],['Disease status',p.disease||'Unrecorded']].map(([k,v])=>`<div><dt>${k}</dt><dd>${escape(v)}</dd></div>`).join('')}</dl>${p.source==='scan'?'<p>Last updated by scan</p>':''}`;
 }
 $('racks').onclick=e=>{
   const move=e.target.closest('[data-move]');
   if(move){movePage(move.closest('[data-row]'),Number(move.dataset.move));return;}
   const button=e.target.closest('[data-slot]');if(!button)return;
   active=rows.flat().find(p=>p.id===button.dataset.slot);if(!active)return;
   const p=active;source='manual';listenerKey=farm.id;
   showDetails(p);
   const writable=farm!==sampleFarm&&farm.schema===2;
   dialog.showModal();
   if(!admin)return;
   $('scanner').hidden=!writable;form.hidden=!(writable&&admin);fill(p);
   $('saveState').textContent='';
 };
 $('closeDetail').onclick=close;dialog.addEventListener('close',()=>{active=null;cancel();});
 if(admin)form.onsubmit=async e=>{
   e.preventDefault();if(!active)return;
   camera.stop();
   const data=readFields(form);
   if(!validReading(data)){$('saveState').textContent='Enter at least one reading, such as health.';return;}
   const button=form.querySelector('button'),target=active;button.disabled=true;
   try{await (await cloud).save(listenerKey,target.id,data,source,target.updatedAt);if(active===target)close();}
   catch(err){if(active===target)$('saveState').textContent=err.message;}finally{button.disabled=false;}
 };
 select(null);
 return {start,stop,select,get farm(){return farm;}};
}
