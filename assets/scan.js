import {setupCamera} from './camera.js';
import {bedFor,readFields,readingKeys,localDate,validReading,slot,plantCount} from './model.js';
const $=id=>document.getElementById(id);
const form=$('review'), keys=readingKeys;
let selectedBed, service, farms=[], enabled=false, stopFarms=()=>{}, revision=0, version, ready=false, saving=false;
function options(select,choices,placeholder){
  const old=select.value;
  select.replaceChildren(new Option(placeholder,''),...choices.map(([name,value])=>new Option(name,value)));
  if(choices.some(([,value])=>value===old))select.value=old;
}
function reset(){
  camera.stop();revision++;ready=false;version=undefined;
  form.reset();form.hidden=true;
}
function buttons(){
  $('submitScan').disabled=saving||!ready||!enabled;
  for(const id of ['farm','vertical','plant','discard'])$(id).disabled=saving;
  $('capture').hidden=saving;
  if (saving) camera.stop();
}
async function selectPlant(){
  const ticket=++revision;ready=false;buttons();
  form.elements.bed.value=$('vertical').value && $('vertical').checkValidity()?bedFor(Number($('vertical').value)):'';
  if(!$('farm').value||!$('vertical').checkValidity()||!$('plant').checkValidity())return;
  try{
    const p=await service.readSlot($('farm').value,slot(Number($('vertical').value),Number($('plant').value)));
    if(ticket!==revision)return;
    selectedBed=p?.bed ?? bedFor(Number($('vertical').value));
    form.elements.bed.value=String(selectedBed);
    version=p?.updatedAt;ready=true;buttons();
  }catch(err){if(ticket===revision)$('saveState').textContent=err.message;}
}
function selectVertical(clear=false){
  if(clear)$('plant').value='';
  const f=farms.find(f=>f.id===$('farm').value);
  const size=f && $('vertical').value ? plantCount(f,Number($('vertical').value)) : 0;
  positionPicker('plant',size,'Choose a plant',n=>slot($('vertical').value,n));
  selectPlant();
}
function selectFarm(clear=false){
  if(clear)$('vertical').value='';
  const f=farms.find(f=>f.id===$('farm').value);
  positionPicker('vertical',f?.verticals || 0,'Choose a vertical',n=>'Bed '+bedFor(n)+' · Vertical '+n);
  selectVertical(clear);
}
// Large farms use numeric entry to avoid creating thousands of mobile menu items.
function positionPicker(id, size, placeholder, label) {
  const old=$(id);
  const field=document.createElement(size>500?'input':'select');
  field.id=id;field.required=true;field.disabled=saving;
  if(size>500){
    field.type='number';field.min='1';field.max=String(size);field.inputMode='numeric';
    field.placeholder='1–'+size;
  } else {
    options(field, Array.from({length:size},(_,i)=>[label(i+1),String(i+1)]),placeholder);
  }
  if(Number(old.value)>0 && Number(old.value)<=size)field.value=old.value;
  field.onchange=id==='vertical'?()=>selectVertical(true):selectPlant;
  if(size>500)field.oninput=()=>{revision++;ready=false;buttons();if(id==='vertical')selectVertical(true);else selectPlant();};
  old.replaceWith(field);
}
$('farm').onchange=()=>selectFarm(true);
function gate(value){
  $('scanPanel').hidden=!value;$('scanLink').hidden=!value;$('gate').textContent=value?'':'Image scanning is currently unavailable.';
  if(value===enabled)return;
  enabled=value;stopFarms();reset();$('saveState').textContent='';
  if(value)stopFarms=service.farms(data=>{
    farms=data.filter(f=>f.schema===2);options($('farm'),farms.map(f=>[f.name,f.id]),farms.length?'Choose a farm':'No configured farms');
    selectFarm();
  },err=>{farms=[];options($('farm'),[],'Farms unavailable');selectFarm();$('saveState').textContent=err.message;});
}
const camera=setupCamera($('capture'), data=>{
  if(!enabled||saving)return;
  form.reset();$('saveState').textContent='';
  for(const key of keys)form.elements[key].value=data[key]??'';
  form.elements.date.value=localDate();
  form.hidden=false;
  selectFarm(true);
  if(!farms.length)$('saveState').textContent='Register a farm in Admin before saving.';
  $('reviewTitle').focus();
},()=>{
  revision++;ready=false;version=undefined;
  form.reset();form.hidden=true;$('saveState').textContent='';
},measured=>{if(!form.hidden)form.elements.moisture.value=measured;});
$('discard').onclick=()=>{reset();$('saveState').textContent='Scan discarded.';};
form.onsubmit=async e=>{
  e.preventDefault();if(!ready||saving||!enabled||form.hidden)return;
  const data=readFields(form);
  if(!validReading(data)){$('saveState').textContent='Enter at least one valid reading.';return;}
  data.bed ??= selectedBed;
  const id=$('farm').value,key=slot(Number($('vertical').value),Number($('plant').value)),password=$('password').value;
  const name=farms.find(f=>f.id===id)?.name||'farm';
  $('password').value='';saving=true;buttons();$('saveState').textContent='Submitting reading…';
  try{await service.submitScan(id,key,data,password,version);reset();$('saveState').textContent='Saved '+key+' in '+name+'. ';
    const link=document.createElement('a');link.href='./index.html?farm='+encodeURIComponent(id)+'&plant='+key;
    link.textContent='View updated plant';$('saveState').append(link);$('saveState').focus();}
  catch(err){$('saveState').textContent=err.code==='auth/invalid-credential'?'Incorrect submission password.':err.message;
    if(err.message.includes('This reading changed')){ready=false;$('plant').value='';$('saveState').textContent='This plant changed. Select its position again to confirm the destination.';}}
  finally{saving=false;buttons();}
};

try{service=await import('./cloud.js');service.toggleChanges(gate,()=>gate(false));}
catch{gate(false);}
