import {setupBatch} from './batch.js';
import {setupReview} from './scan-review.js';
import {setupCamera} from './camera.js';
import {bedCount,bedRange,slot} from './model.js';
const $=id=>document.getElementById(id);
const form=$('review');
const review=setupReview(form,item=>camera.inspect(item));
let service, farms=[], enabled=false, stopFarms=()=>{}, revision=0, version, ready=false, saving=false;
function options(select,choices,placeholder){
  const old=select.value;
  select.replaceChildren(new Option(placeholder,''),...choices.map(([name,value])=>new Option(name,value)));
  if(choices.some(([,value])=>value===old))select.value=old;
}
function reset(){
  camera.stop();review.clear();revision++;ready=false;version=undefined;
  form.reset();form.hidden=true;
}
function buttons(){
  $('submitScan').disabled=saving||!ready||!enabled;
  for(const id of ['farm','vertical','bed','plant','discard'])$(id).disabled=saving;
  $('capture').hidden=saving;
  for(const input of form.querySelectorAll('select,input,button'))if(input.id!=='submitScan')input.disabled=saving;
  form.inert=saving;
  if(saving)camera.stop();
}
async function loadVersions(f,v,bed){
  const ticket=++revision;
  ready=false;buttons();
  review.setRange(f,v,bed);
  if(!f || !v || !bed)return;
  try{
    const versions=await service.readVersions(f.id,v);
    if(ticket!==revision)return;
    version=versions;ready=true;buttons();
  }catch(err){if(ticket===revision)$('saveState').textContent=err.message;}
}
function selectBed(clear=false){
  if(clear)$('plant').value='';
  const f=farms.find(f=>f.id===$('farm').value);
  const v=Number($('vertical').value),bed=Number($('bed').value);
  const {start,end}=f && v && bed && $('bed').checkValidity() ? bedRange(f,v,bed) : {start:1,end:0};
  positionPicker('plant',end-start+1,'Choose a plant',n=>'B'+bed+'V'+v+'P'+n);
  loadVersions(f,v,end?bed:0);
}
function selectVertical(clear=false){
  if(clear)$('bed').value='';
  const f=farms.find(f=>f.id===$('farm').value);
  const v=Number($('vertical').value);
  const size=f && v && $('vertical').checkValidity()?bedCount(f,v):0;
  positionPicker('bed',size,'Choose a bed',n=>'Bed '+n);
  if(size===1)$('bed').value='1';
  selectBed(clear);
}
function selectFarm(clear=false){
  if(clear)$('vertical').value='';
  const f=farms.find(f=>f.id===$('farm').value);
  positionPicker('vertical',f?.verticals || 0,'Choose a vertical',n=>'Vertical '+n);
  selectVertical(clear);
}
// Large farms use numeric entry to avoid creating thousands of mobile menu items.
function positionPicker(id, size, placeholder, label, start=1) {
  const old=$(id);
  const field=document.createElement(size>500?'input':'select');
  if(id==='bed')field.name='bed';
  const end=start+size-1;
  field.id=id;field.required=true;field.disabled=saving;
  if(size>500){
    field.type='number';field.min=String(start);field.max=String(end);field.inputMode='numeric';
    field.placeholder=start+'–'+end;
  } else {
    options(field, Array.from({length:size},(_,i)=>[label(i+start),String(i+start)]),placeholder);
  }
  if(Number(old.value)>=start && Number(old.value)<=end)field.value=old.value;
  field.onchange=id==='vertical'?()=>selectVertical(true):id==='bed'?()=>selectBed(true):null;
  if(size>500)field.oninput=field.onchange;
  if(id==='plant')field.required=review.scope==='one';
  old.replaceWith(field);
}
$('farm').onchange=()=>selectFarm(true);
const batch=setupBatch($('scanPanel'),()=>service,()=>farms,false,()=>reset());
function gate(value){
  if(!value)batch.stop();
  $('scanPanel').hidden=!value;$('scanLink').hidden=!value;$('gate').textContent=value?'':'Image scanning is currently unavailable.';
  if(value===enabled)return;
  enabled=value;stopFarms();reset();$('saveState').textContent='';
  if(value)stopFarms=service.farms(data=>{
    farms=data.filter(f=>f.schema===2);batch.refresh();options($('farm'),farms.map(f=>[f.name,f.id]),farms.length?'Choose a farm':'No configured farms');
    selectFarm();
  },err=>{farms=[];options($('farm'),[],'Farms unavailable');selectFarm();$('saveState').textContent=err.message;});
}
const camera=setupCamera($('capture'), (data,results)=>{
  if(!enabled||saving)return;
  form.reset();$('saveState').textContent='';
  review.load(results);
  form.hidden=false;
  selectFarm(true);
  if(!farms.length)$('saveState').textContent='No registered farms are available for saving.';
  $('reviewTitle').focus();
},()=>{
  review.clear();revision++;ready=false;version=undefined;
  form.reset();form.hidden=true;$('saveState').textContent='';
},measured=>{if(!form.hidden)form.elements.moisture.value=measured;});
$('discard').onclick=()=>{reset();$('saveState').textContent='Scan discarded.';};
form.onsubmit=async e=>{
  e.preventDefault();if(!ready||saving||!enabled||form.hidden)return;
  const id=$('farm').value,v=Number($('vertical').value);
  let rows;
  try{rows=review.plan(Number($('plant').value),v);}
  catch(error){$('saveState').textContent=error.message;return;}
  if(!rows)return;
  const number=$('plant').value,key=slot(v,rows[0].p), password=$('password').value;
  const name=farms.find(f=>f.id===id)?.name||'farm';
  $('password').value='';saving=true;buttons();$('saveState').textContent='Submitting reading…';
  try{await service.submitScan(id,v,rows,version,password);reset();$('saveState').textContent='Saved '+(rows.length===1?'B'+rows[0].data.bed+'V'+v+'P'+number:rows.length+' plants')+' in '+name+'. ';
    const link=document.createElement('a');link.href='./index.html?farm='+encodeURIComponent(id)+'&plant='+key;
    link.textContent='View updated plant';$('saveState').append(link);$('saveState').focus();}
  catch(err){$('saveState').textContent=err.code==='auth/invalid-credential'?'Incorrect submission password.':err.message;
    if(err.message.includes('This reading changed')){ready=false;$('bed').value='';selectBed(true);$('saveState').textContent=err.message+' Select the bed again.';}}
  finally{saving=false;buttons();}
};

try{service=await import('./cloud.js');service.toggleChanges(gate,()=>gate(false));}
catch{gate(false);}
