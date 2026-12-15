import {setupReview} from './scan-review.js';
import {downloadReport,inPeriod,scanMeans,withMeans} from './report.js';
import {setupCamera} from './camera.js';
import {bedFor,bedRange,address,verticalScores,bedCount,readingKeys,readFields,localDate,observationDate,layout,plantCount,positionInFarm,display,escape,validReading} from './model.js';
import {plantArt} from './art.js';
export const $=id=>document.getElementById(id);
export const icon=n=>`<svg class="icon" aria-hidden="true"><use href="./assets/icons.svg#${n}"/></svg>`;
export const cloud=import('./cloud.js');
export function workspace({admin=false,onRender,onError}){
 let means={};
 let list=[],farm,docs=[],rows=[],stopPlants=()=>{},stopFarms=()=>{},stopToggle=()=>{},active=null,source='manual',generation=0,listenerKey=null;
 const dialog=$('detail'),form=$('reading');
 const review=admin?setupReview(form,item=>camera.inspect(item)):null;
 const camera=admin?setupCamera($('capture'),(reading,results)=>{
   if(!active)return;
   source='scan';review.load(results);
   review.setRange(farm,expanded,active.bed);
   form.querySelector('.scan-review').scrollIntoView({block:'nearest'});
 },undefined,measured=>{if(active)form.elements.moisture.value=measured;}):null;
 const requested = new URLSearchParams(location.search);
 let wanted = requested.get('farm'), target = requested.get('plant');
 const rowSize=48, plantPageSize=100;
 let expanded=0;
 const starts=new Map();
 let first=1, farmsReady=false, loaded=false, exporting=false, savingGroup=false;
 const saveButton=form?.querySelector('button.primary');
 dialog.addEventListener('cancel',event=>{if(savingGroup)event.preventDefault();});
 const reportKey=()=> 'canopy:period:'+farm.id;
 function period(){
   try{return Number(localStorage.getItem(reportKey()))||0;}catch{return 0;}
 }
 $('report').insertAdjacentHTML('beforebegin','<h3>Download report</h3><label>Report type<select id="reportMode"><option value="full">Full report · with averages</option><option value="scanned">Scanned report · scans only</option></select></label><label>From date<input type="date" id="fromDate"></label><label>Through date<input type="date" id="toDate"></label>');
 $('fullReport').textContent='Clear filters';
 $('report').textContent='Download CSV';
 $('reportMode').onchange=$('fromDate').onchange=$('toDate').onchange=reportState;
 function reportState(){
   $('reportTools').hidden=!farm;
   $('resetReport').disabled=$('fullReport').disabled=!farm||!loaded||exporting;
   if(!farm)return;
   const since=period(),from=$('fromDate').value,to=$('toDate').value,filtered=since||from||to;
   const scanned=$('reportMode').value==='scanned';
   const total=docs.filter(p=>positionInFarm(farm,p.id)&&inPeriod(p,since,from,to)&&(!scanned||p.source==='scan')).length;
   const invalid=from&&to&&from>to;
   $('report').disabled=!loaded||exporting||!!invalid||!!((filtered||scanned)&&!total);
   $('resetReport').hidden=farm.schema!==2;
   $('fullReport').hidden=!filtered;
   const scope=filtered?total+' matching readings':scanned?total+' scanned plants':'All plant positions';
   const note=scanned?'Only plants last updated by scan.':'Missing numbers on unscanned plants use labeled scan averages when available.';
   $('reportPeriod').textContent=invalid?'End date must be on or after start date.':
      scope+' · '+note+(since?' Since '+new Date(since).toLocaleString()+' in this browser.':'');
 }
 $('resetReport').onclick=()=>{
   if(!farm || !loaded || !confirm('Start a new report period for '+farm.name+' in this browser? Only plants updated after now will be exported. Farm readings will stay unchanged.'))return;
   try{localStorage.setItem(reportKey(),String(Date.now()));reportState();}
   catch{$('reportPeriod').textContent='Allow browser storage to reset this report.';}
 };
 $('fullReport').onclick=()=>{
   $('fromDate').value=$('toDate').value='';
   try{localStorage.removeItem(reportKey());reportState();}
   catch{$('reportPeriod').textContent='Browser storage is unavailable.';}
 };
 window.addEventListener('storage',e=>{if(farm && e.key===reportKey())reportState();});
 $('report').onclick=async()=>{
   if(!farm||!loaded||exporting)return;
   exporting=true;reportState();$('report').textContent='Preparing CSV…';
   try{await downloadReport(farm,docs,period(),$('fromDate').value,$('toDate').value,$('reportMode').value);}
   catch(error){onError(error);}
   finally{exporting=false;reportState();$('report').textContent='Download CSV';}
 };
 function cancel(){camera?.stop();review?.clear();}
 function close(){cancel();active=null;if(dialog.open)dialog.close();}
 function pageBar(label,number,total,size,v=0){
   if(total<=size)return '';
   const end=Math.min(number+size-1,total);
   return `<div class="page-controls" data-row="${v}">
     <button type="button" data-move="-1" ${number===1?'disabled':''}>Previous</button>
     <label>${label} <input type="number" min="1" max="${total}" inputmode="numeric" value="${number}" aria-label="Go to ${label.toLowerCase()}"></label>
     <span>${size===1?number:number+'–'+end} of ${total}</span>
     <button type="button" data-move="1" ${end===total?'disabled':''}>Next</button>
   </div>`;
 }
 function label(p){
   const [v,n]=p.id.slice(1).split('-P').map(Number);
   return address(farm,v,n).label;
 }
 function plantCard(raw){
   const p=withMeans(raw,means);
   const value=(key,unit='')=>(p.estimated?.includes(key)?'≈':'')+display(p[key],unit);
   return `<button type="button" class="plant" data-slot="${escape(p.id)}" aria-label="Inspect ${label(p)}">${plantArt(p)}<span><strong>${label(p)}</strong>${p.estimated?'<small class="estimate">Farm average</small>':''}<span class="stage">${escape(p.stage||'Unrecorded')}</span><span class="health">${value('health','%')} health</span><span class="bar"><i style="width:${Number.isFinite(p.health)?Math.max(0,Math.min(100,p.health)):0}%"></i></span><span class="plant-stats" title="Moisture, tomatoes and leaves">${icon('water')} ${value('moisture','%')} ${icon('fruit')} ${value('count')} ${icon('plant')} ${value('leaves')}</span><span class="disease">${escape(p.disease||'No disease reading')}</span></span></button>`;}
 function bedSections(plants){
   const groups=new Map();
   for(const p of plants){
     if(!groups.has(p.bed))groups.set(p.bed,[]);
     groups.get(p.bed).push(plantCard(p));
   }
   return [...groups].map(([bed,cards])=>`<section class="bed-group"><h3>Bed ${escape(bed)}</h3><div class="plants">${cards.join('')}</div></section>`).join('');
 }
 function render(){
   reportState();
   if(farm?.verticals){
     if(first>farm.verticals)first=1;
     for(const [v,start] of starts)if(v>farm.verticals||start>plantCount(farm,v))starts.delete(v);
   }
   const total=farm?(farm.verticals||1):0;
   if(expanded>total)expanded=0;
   means=farm?.verticals&&loaded?scanMeans(farm,docs):{};
   const scores=farm?verticalScores(farm,docs):new Map();
   if(expanded && farm.verticals){
     const old=starts.get(expanded)||1;
     const {start}=bedRange(farm,expanded,bedFor(farm,expanded,old));
     starts.set(expanded,start+Math.floor((old-start)/plantPageSize)*plantPageSize);
   }
   const pos=starts.get(expanded)||1;
   const bed=expanded?bedFor(farm,expanded,pos):1;
   const range=expanded?bedRange(farm,expanded,bed):null;
   rows=expanded?layout(farm,docs,expanded,1,starts,Math.min(plantPageSize,range.end-pos+1)):[];
   const legacy=farm && !farm.verticals ? layout(farm,docs)[0] : [];
   const lanes=Array.from({length:Math.max(0,Math.min(rowSize,total-first+1))},(_,i)=>{
     const v=first+i, count=farm.verticals?plantCount(farm,v):legacy.length;
     const {score=null,observed=0}=scores.get(v)||{};
     const open=expanded===v, beds=bedCount(farm,v);
     const art=plantArt({species:'tomato',stage:'growing',health:score});
     return `<article class="lane ${open?'expanded':''}">
       <button class="vertical-summary" type="button" data-expand="${v}" aria-expanded="${open}" aria-controls="positions-${v}">
         ${art}
         <span class="summary-body">
           <strong>Vertical ${String(v).padStart(2,'0')} · ${beds} ${beds===1?'bed':'beds'}</strong>
           <span class="average">Average health <b>${display(score,'%')}</b></span>
           <span class="bar"><i style="width:${score??0}%"></i></span>
           <small>${observed} of ${count} plants recorded</small>
         </span>
         <span class="expand-mark" aria-hidden="true">${open?'−':'+'}</span>
       </button>
       <div id="positions-${v}" ${open?'':'hidden'}>
         ${open?`
          ${admin&&farm.schema===2?`<button type="button" class="edit-group" data-group="${v}" ${loaded?'':'disabled'}>Same for all plants in V${v}</button>`:''}
          ${farm.verticals?pageBar('Bed',bed,beds,1,-v)+pageBar('Plant',pos-range.start+1,range.end-range.start+1,plantPageSize,v):''}
          ${bedSections(rows[0])}`:''}
       </div>
     </article>`;
   });
   $('racks').innerHTML=pageBar('Vertical',first,total,rowSize)+lanes.join('');
   if(active?.bulk){
     if(!savingGroup && (active.v>farm.verticals || plantCount(farm,active.v)!==active.count || bedCount(farm,active.v)!==active.beds)){
       close();
       $('notice').textContent='The layout changed. Choose a vertical again.';
     }
   }else if(active){
     const current=rows.flat().find(p=>p.id===active.id);
     if(!current || active.bed!==current.bed)close();
     else showDetails(current);
   }
   onRender(farm,rows,docs,{farmsReady,loaded});
 }
 function movePage(bar,step){
   const v=Number(bar.dataset.row),input=bar.querySelector('input');
   if(!input.checkValidity()||!input.value){input.reportValidity();return;}
   const size=v<0?1:v?plantPageSize:rowSize;
   const next=Math.max(1,Math.min(Number(input.max),Number(input.value)+step*size));
   if(v<0)starts.set(-v,bedRange(farm,-v,next).start);
   else if(v)starts.set(v,bedRange(farm,v,bedFor(farm,v,starts.get(v)||1)).start+next-1);else {first=next;expanded=0;}
   render();
   $('racks').querySelector('[data-row="'+v+'"]')?.scrollIntoView({block:'nearest'});
 }
 $('racks').onchange=e=>{
   const bar=e.target.closest('[data-row]');
   if(bar)movePage(bar,0);
 };
 function select(id){
   const next=list.find(f=>f.id===wanted)||list.find(f=>f.id===id)||list[0]||null;
   const same=next?.id===farm?.id;
   farm=next;
   $('farm').innerHTML=list.map(f=>`<option value="${escape(f.id)}">${escape(f.name)}</option>`).join('');
   if(farm)$('farm').value=farm.id;
   if(same){render();return;}
   stopPlants();generation++;close();first=1;expanded=0;starts.clear();
   if(farm && wanted===farm.id && positionInFarm(farm,target)){
     const [v,p]=target.slice(1).split('-P').map(Number);
     expanded=v;
     first=Math.floor((v-1)/rowSize)*rowSize+1;
     const {start}=bedRange(farm,v,bedFor(farm,v,p));
     starts.set(v,Math.floor((p-start)/plantPageSize)*plantPageSize+start);
   }
   loaded=false;docs=[];render();
   if(farm){const key=generation;cloud.then(c=>{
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
 async function start(){const c=await cloud;stopFarms=c.farms((data,cached)=>{
   farmsReady=!cached;
   list=data;
   select(farm?.id);
 },e=>{farmsReady=false;list=[];select(null);onError(e);});
 stopToggle=c.toggleChanges(setEnabled,()=>setEnabled(false));}
 function stop(){setEnabled(false);stopFarms();stopPlants();stopToggle();generation++;farmsReady=false;list=[];select(null);close();}
 $('farm').onchange=e=>{wanted=null;target=null;select(e.target.value);};
 function fill(data,partial=false){
   for(const key of readingKeys){
     if(partial&&!(key in data))continue;
     form.elements[key].value=key==='date'?(observationDate(data)||localDate()):(data[key]??'');
   }
 }
 function showDetails(raw){
   const p=withMeans(raw,means);
   const estimate=p.estimated?.map(key=>key==='count'?'tomatoes':key).join(', ');
   $('detailTitle').textContent=label(p);
   $('detailBody').innerHTML=`<div class="detail-art">${plantArt(p)}<div><b>${escape(farm.name)}</b><span class="stage">${escape(p.species)} · ${escape(p.stage||'Unrecorded')}</span></div></div><dl class="facts">${[['Date',observationDate(p)||'—'],['Bed no.',display(p.bed)],['Leaves',display(p.leaves)],['Growth stage',p.stage||'—'],['Health',display(p.health,'%')],['Moisture',display(p.moisture,'%')],['Tomato count',display(p.count)],['Disease status',p.disease||'Unrecorded']].map(([k,v])=>`<div><dt>${k}</dt><dd>${escape(v)}</dd></div>`).join('')}</dl>${estimate?'<p class="estimate">Farm averages for '+estimate+'. These estimates are not saved.</p>':''}${p.source==='scan'?'<p>Last updated by scan</p>':''}`;
 }
 $('racks').onclick=e=>{
   const summary=e.target.closest('[data-expand]');
   if(summary){
     const v=Number(summary.dataset.expand);
     expanded=expanded===v?0:v;
     render();
     const card=$('racks').querySelector('[data-expand="'+v+'"]');
     card.focus({preventScroll:true});
     card.scrollIntoView({block:'nearest'});
     return;
   }
   const move=e.target.closest('[data-move]');
   if(move){movePage(move.closest('[data-row]'),Number(move.dataset.move));return;}
   const group=e.target.closest('[data-group]');
   if(admin && group && loaded && farm?.schema===2){
     const v=Number(group.dataset.group),count=plantCount(farm,v);
     active={bulk:true, v, count, beds:bedCount(farm,v), farmId:farm.id, versions:new Map(docs.filter(p=>p.v===v).map(p=>[p.id,p.updatedAt]))};
     form.reset();
     form.elements.bed.value='';$('readingVertical').value=v;
     $('scanner').hidden=true;
     $('detailTitle').textContent='All plants in V'+v;
     $('detailBody').textContent=farm.name+' · All beds · '+count+' plants';
     form.querySelector('.field-note').textContent='Only the values you enter will be applied to every plant in this vertical, including other pages. Leave a field blank to keep each plant’s current value.';
     form.elements.stage.options[0].textContent='Keep current stage';
     saveButton.textContent='Apply to all '+count+' plants';
     $('saveState').textContent='';
     form.hidden=false;dialog.showModal();
     return;
   }
   const button=e.target.closest('[data-slot]');if(!button)return;
   active=rows.flat().find(p=>p.id===button.dataset.slot);if(!active)return;
   const p=active;source='manual';listenerKey=farm.id;
   if(admin)active.versions=new Map(docs.filter(d=>d.v===expanded).map(d=>[d.id,d.updatedAt]));
   showDetails(p);
   const writable=farm.schema===2;
   dialog.showModal();
   if(!admin)return;
   saveButton.textContent='Save reading';
   form.elements.stage.options[0].textContent='Unrecorded';
   form.querySelector('.field-note').textContent='Save any reading, even health alone. Blank fields keep their previous values.';
   $('scanner').hidden=!writable;form.hidden=!(writable&&admin);fill(p);$('readingVertical').value=expanded;
   $('saveState').textContent='';
 };
 $('closeDetail').onclick=close;dialog.addEventListener('close',()=>{active=null;cancel();});
 if(admin)form.onsubmit=async e=>{
   e.preventDefault();if(!active)return;
   if(review.active && source==='scan' && !active.bulk){
     if(saveButton.disabled)return;
     try{
       const v=expanded,target=active;
       const rows=review.plan(address(farm,v,Number(active.id.split('-P')[1])).number,v);
       if(!rows)return;
       camera.stop();
       savingGroup=true;saveButton.disabled=true;form.inert=true;
       $('closeDetail').disabled=true;$('scanner').inert=true;
       $('saveState').textContent='Saving '+rows.length+' plant readings…';
       await (await cloud).submitScan(listenerKey,v,rows,target.versions);
       if(active===target){close();$('notice').textContent='Scan saved for '+rows.length+' plant(s).';}
     }catch(err){$('saveState').textContent=err.message;}
     finally{savingGroup=false;saveButton.disabled=false;form.inert=false;$('closeDetail').disabled=false;$('scanner').inert=false;}
     return;
   }
   camera.stop();
   const data=readFields(form);
   if(active.bulk)delete data.bed;
   if(!validReading(data)){$('saveState').textContent='Enter at least one reading, such as health.';return;}
   const button=saveButton,target=active;
   if(button.disabled)return;
   if(target.bulk){
     const {count,v}=target;
     const labels={date:'Date',bed:'Bed',stage:'Stage',leaves:'Leaves',health:'Health (%)',moisture:'Moisture (%)',count:'Tomatoes',disease:'Disease status'};
     const summary=Object.entries(data).map(([key,val])=>labels[key]+' — '+val).join('\n');
     if(!confirm('Apply these values to all '+count+' plants in '+farm.name+', V'+v+'?\n\n'+summary))return;
     savingGroup=true;
     const lock=value=>{
       $('closeDetail').disabled=value;
       for(const field of form.elements)field.disabled=value;
     };
     lock(true);
     const progress=n=>{if(active===target)$('saveState').textContent='Saving '+n+' of '+count+' plants…';};
     progress(0);
     try{
       await (await cloud).saveVertical(target,data,progress);
       if(active===target){
         close();
         $('notice').textContent='Updated '+count+' plants in V'+v+'.';
         $('racks').querySelector('[data-group="'+v+'"]')?.focus();
       }
     }catch(err){
       if(active===target)$('saveState').textContent=err.message;
     }finally{savingGroup=false;lock(false);}
     return;
   }
   button.disabled=true;
   try{await (await cloud).save(listenerKey,target.id,data,source,target.updatedAt);if(active===target)close();}
   catch(err){if(active===target)$('saveState').textContent=err.message;}finally{button.disabled=false;}
 };
 select(null);
 return {start,stop,select,get farm(){return farm;}};
}
