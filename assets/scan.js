import {analyzePhoto} from './photo.js';
import {validReading,slot} from './model.js';
const $=id=>document.getElementById(id);
const form=$('review'), keys=['stage','health','moisture','count','disease'];
let service, farms=[], enabled=false, scan, stopFarms=()=>{}, revision=0, version, ready=false, saving=false;
function options(select,choices,placeholder){
  const old=select.value;
  select.replaceChildren(new Option(placeholder,''),...choices.map(([name,value])=>new Option(name,value)));
  if(choices.some(([,value])=>value===old))select.value=old;
}
function reset(){
  scan?.abort();scan=null;revision++;ready=false;version=undefined;
  form.reset();form.hidden=true;$('photo').value='';$('scanState').textContent='';
}
function buttons(){
  $('submitScan').disabled=saving||!ready||!enabled;
  for(const id of ['farm','vertical','plant','photo','discard'])$(id).disabled=saving;
}
async function selectPlant(){
  const ticket=++revision;ready=false;buttons();
  if(!$('farm').value||!$('vertical').value||!$('plant').value)return;
  try{
    const p=await service.readSlot($('farm').value,slot($('vertical').value,$('plant').value));
    if(ticket!==revision)return;
    version=p?.updatedAt;ready=true;buttons();
  }catch(err){if(ticket===revision)$('saveState').textContent=err.message;}
}
function selectVertical(clear=false){
  if(clear)$('plant').value='';
  const f=farms.find(f=>f.id===$('farm').value);
  const choices=f&&$('vertical').value?Array.from({length:f.perVertical},(_,i)=>[slot($('vertical').value,i+1),String(i+1)]):[];
  options($('plant'),choices,'Choose a plant');selectPlant();
}
function selectFarm(clear=false){
  if(clear)$('vertical').value='';
  const f=farms.find(f=>f.id===$('farm').value);
  options($('vertical'),f?Array.from({length:f.verticals},(_,i)=>['Vertical '+(i+1),String(i+1)]):[],'Choose a vertical');
  selectVertical(clear);
}
$('farm').onchange=()=>selectFarm(true);$('vertical').onchange=()=>selectVertical(true);$('plant').onchange=selectPlant;
function gate(value){
  $('scanPanel').hidden=!value;$('scanLink').hidden=!value;$('gate').textContent=value?'':'Image scanning is currently unavailable.';
  if(value===enabled)return;
  enabled=value;stopFarms();reset();$('saveState').textContent='';
  if(value)stopFarms=service.farms(data=>{
    farms=data.filter(f=>f.schema===2);options($('farm'),farms.map(f=>[f.name,f.id]),farms.length?'Choose a farm':'No configured farms');
    selectFarm();
  },err=>{farms=[];options($('farm'),[],'Farms unavailable');selectFarm();$('saveState').textContent=err.message;});
}
$('photo').onchange=async e=>{
  const file=e.target.files[0];if(!file||!enabled)return;
  reset();$('saveState').textContent='';
  const current=scan=new AbortController();
  try{
    const data=await analyzePhoto(file,{signal:current.signal,onStatus:s=>$('scanState').textContent=s});
    if(current!==scan||!enabled)return;
    for(const key of keys)form.elements[key].value=data[key]??'';
    form.hidden=false;selectFarm(true);$('scanState').textContent='Photo analyzed. Review the estimates and fill any missing values.';
  }catch(err){if(current===scan)$('scanState').textContent=err.message;}
};
$('discard').onclick=()=>{reset();$('saveState').textContent='Scan discarded.';};
form.onsubmit=async e=>{
  e.preventDefault();if(!ready||saving||!enabled||form.hidden)return;
  const data=Object.fromEntries(keys.map(k=>[k,form.elements[k].value.trim()]));
  for(const k of ['health','count','moisture'])data[k]=Number(data[k]);
  if(!validReading(data)){$('saveState').textContent='Complete all five readings before submitting.';return;}
  const id=$('farm').value,key=slot($('vertical').value,$('plant').value),password=$('password').value;
  const name=farms.find(f=>f.id===id)?.name||'farm';
  $('password').value='';saving=true;buttons();$('saveState').textContent='Submitting reading…';
  try{await service.submitScan(id,key,data,password,version);reset();$('saveState').textContent='Saved '+key+' in '+name+'.';}
  catch(err){$('saveState').textContent=err.code==='auth/invalid-credential'?'Incorrect submission password.':err.message;
    if(err.message.includes('This reading changed')){ready=false;$('plant').value='';$('saveState').textContent='This plant changed. Select its position again to confirm the destination.';}}
  finally{saving=false;buttons();}
};
window.addEventListener('pagehide',()=>scan?.abort());
try{service=await import('./cloud.js');service.toggleChanges(gate,()=>gate(false));}
catch{gate(false);}
