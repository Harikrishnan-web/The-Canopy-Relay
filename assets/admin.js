import {setupBatch} from './batch.js';
import {$,cloud,workspace} from './ui.js';
import {rackArt} from './art.js';
$('loginArt').innerHTML=rackArt();
const msg=text=>{$('notice').textContent=text;};
const validSize = n => Number.isSafeInteger(n) && n > 0;

// Keep the number of inputs on screen small even for very tall farms.
function layoutEditor(form) {
  const pageSize = 12;
  form.querySelector('.layout-settings').append($('layoutFields').content.cloneNode(true));
  const {verticals, perVertical, bedsPerVertical, countMode} = form.elements;
  const grid = form.querySelector('.vertical-counts');
  const pages = form.querySelector('.count-pages');
  const previous = pages.querySelector('[data-page="-1"]');
  const next = pages.querySelector('[data-page="1"]');
  let start = 1;
  let draft = {};
  let sharedDefault, sharedBeds, bedDraft;

  function distribution(n,b){
    if(b>n)return 'Each bed needs at least one plant.';
    const each=Math.floor(n/b), extra=n%b;
    return extra ? extra+' × '+(each+1)+' plants, '+(b-extra)+' × '+each+' plants' :
      each+' plant'+(each===1?'':'s')+' per bed';
  }
  function draw() {
    const individual = countMode.value === 'individual';
    const size = individual && validSize(verticals.valueAsNumber) ? verticals.valueAsNumber : 0;
    bedsPerVertical.disabled = bedsPerVertical.parentElement.hidden = individual;
    perVertical.disabled = individual;
    perVertical.parentElement.hidden = individual;
    grid.hidden = !size;
    grid.replaceChildren();
    if (start > size) start = 1;
    const end = Math.min(size, start + pageSize - 1);
    for (let v = start; v <= end; v++) {
      const row = document.createElement('fieldset');
      const title = document.createElement('legend');
      title.textContent = 'Vertical ' + v;
      row.append(title);
      function input(key, text, state, fallback) {
        const label = document.createElement('label');
        label.textContent = text;
        const field = document.createElement('input');
        field.type = 'number';
        field.inputMode = 'numeric';
        field.min = '1';
        field.required = true;
        field.name = key + '-' + v;
        field.value = state[v] ?? fallback ?? '';
        field.oninput = () => { state[v] = field.value; preview(); };
        label.append(field);
        row.append(label);
        return field;
      }
      const beds = input('beds','Beds',bedDraft,sharedBeds);
      const plants = input('count','Total plants',draft,sharedDefault);
      const hint = document.createElement('small');
      function preview(){
        const b=beds.valueAsNumber, n=plants.valueAsNumber;
        hint.textContent = validSize(b) && validSize(n) ? distribution(n,b) : '';
      }
      preview();
      row.append(hint);
      grid.append(row);
    }
    pages.hidden = size <= pageSize;
    pages.querySelector('output').textContent = start + '–' + end + ' of ' + size;
    previous.disabled = start === 1;
    next.disabled = end === size;
  }

  previous.onclick = () => { start -= pageSize; draw(); };
  next.onclick = () => { start += pageSize; draw(); };
  verticals.oninput = draw;
  countMode.onchange = () => {
    if (countMode.value === 'individual' && validSize(perVertical.valueAsNumber)) {
      sharedDefault = perVertical.valueAsNumber;
      sharedBeds = bedsPerVertical.valueAsNumber;
    }
    draw();
  };

  function load(farm) {
    start = 1;
    draft = {...farm?.counts};
    bedDraft = {...farm?.bedCounts};
    sharedBeds = farm?.bedsPerVertical ?? 1;
    bedsPerVertical.value = sharedBeds;
    verticals.value = farm?.verticals ?? '';
    countMode.value = farm && !farm.counts && !farm.bedCounts ? 'uniform' : 'individual';
    perVertical.value = farm?.perVertical ?? '';
    sharedDefault = farm?.perVertical;
    draw();
  }

  function values() {
    const size = verticals.valueAsNumber;
    if (!validSize(size)) throw Error('Enter a positive whole number of verticals.');
    if (countMode.value === 'uniform') {
      const count = perVertical.valueAsNumber;
      if (!validSize(count) || !Number.isSafeInteger(size * count)) {
        throw Error('Enter a whole plant count that can be represented accurately.');
      }
      const beds = bedsPerVertical.valueAsNumber;
      if(!validSize(beds) || beds>count)throw Error('Enter at least one plant per bed.');
      return {verticals:size, perVertical:count, bedsPerVertical:beds};
    }
    const counts={}, bedCounts={};
    const base=sharedDefault ?? Number(draft[1]);
    const baseBeds=validSize(sharedBeds) && sharedBeds<=base ? sharedBeds : 1;
    let total=size*base;
    function invalid(v,field){
      start=Math.floor((v-1)/pageSize)*pageSize+1;
      draw();
      form.elements[field+'-'+v].focus();
      throw Error('Vertical '+v+' needs positive whole numbers and at least one plant in each bed.');
    }
    if(!sharedDefault){
      for(let v=1;v<=size;v++)if(!(v in draft))invalid(v,'count');
    }
    for(const key of new Set([...Object.keys(draft),...Object.keys(bedDraft)])){
      const v=Number(key);
      if(!validSize(v)||v>size)continue;
      const plants=Number(draft[v] ?? sharedDefault);
      const beds=Number(bedDraft[v] ?? sharedBeds);
      if(!validSize(plants))invalid(v,'count');
      if(!validSize(beds)||beds>plants)invalid(v,'beds');
      counts[v]=plants;
      bedCounts[v]=beds;
      total+=plants-base;
    }
    if(!validSize(total))throw Error('The total number of plants exceeds numeric precision.');
    return {verticals:size,perVertical:base,bedsPerVertical:baseBeds,counts,bedCounts};
  }

  load();
  return {load, values};
}

const editors = {create: layoutEditor($('create')), resize: layoutEditor($('resize'))};
let service,version=0,unwatch=()=>{},stopPending=()=>{},shownLayout='';
let currentFarm;
const batch=setupBatch($('resize'),()=>service,()=>currentFarm?[currentFarm]:[],true);
const ws=workspace({admin:true,onRender(f){
 currentFarm=f?.schema===2?f:null;batch.refresh();
 $('deleteArea').hidden=!f;
 if(f)$('removeTitle').textContent='Delete '+f.name+'?';
 if($('deleteArea').dataset.farm!==f?.id){$('deleteArea').open=false;$('removeFarm').reset();$('deleteArea').dataset.farm=f?.id||'';}
 $('resize').hidden=f?.schema!==2;
 const signature=f?JSON.stringify([f.id,f.verticals,f.perVertical,f.counts,f.bedsPerVertical,f.bedCounts]):'';
 if(f?.schema===2&&shownLayout!==signature)editors.resize.load(f);
 shownLayout=signature;
},onError:e=>msg(e.message)});
$('login').onsubmit=async e=>{
 e.preventDefault();const form=e.target,btn=form.querySelector('button');btn.disabled=true;
 try{await (await cloud).login('farm-admin@the-leaf-doctor.firebaseapp.com',form.password.value);form.reset();}catch(err){msg(err.message);}finally{btn.disabled=false;}
};
$('logout').onclick=()=>service.logout().catch(e=>msg(e.message));
cloud.then(c=>{
 service=c;c.userChanges(async user=>{
 const ticket=++version;ws.stop();unwatch();stopPending();$('controls').hidden=true;$('toggle').disabled=true;
 const signed=!!user&&!user.isAnonymous;$('login').hidden=signed;$('logout').hidden=!signed;
 if(!signed){msg('Enter the farm administrator password.');return;}
 try{const allowed=await c.isAdmin(user);if(ticket!==version)return;
 if(!allowed){msg('This account has no administrator access.');return;}
 $('controls').hidden=false;msg('Signed in as farm administrator.');await ws.start();if(ticket!==version)return;
 stopPending=c.pendingDeletions(items=>{
   $('pendingRemovals').replaceChildren(...items.map(f=>{
     const b=document.createElement('button');b.textContent='Finish removing '+f.name;
     b.onclick=async()=>{b.disabled=true;try{await c.finishRemoval(f.id);}catch(err){msg(err.message);b.disabled=false;}};
     return b;
   }));
 },e=>msg(e.message));
 unwatch=c.toggleChanges(value=>{$('toggle').checked=value;$('toggle').disabled=false;},err=>msg(err.message));
 }catch(err){msg(err.message);}
 });
}).catch(e=>msg('Firebase connection failed. '+e.message));
$('toggle').onchange=async e=>{
 const box=e.target,value=box.checked;box.disabled=true;
 try{await service.toggle(value);msg(value?'Public scanner enabled.':'Public scanner disabled.');}
 catch(err){box.checked=!value;msg(err.message);}finally{box.disabled=false;}
};
for (const [id,editor] of Object.entries(editors)) {
  $(id).onsubmit = async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      const dimensions = editor.values();
      if (id === 'create') {
        const name = form.elements.namedItem('name').value.trim();
        if (!name) throw Error('Enter a farm name.');
        const ref = await service.createFarm(name, form.elements.location.value.trim(), dimensions);
        form.reset();
        editor.load();
        ws.select(ref.id);
        msg('Registered ' + name + '.');
      } else {
        await service.resize(ws.farm.id, dimensions);
        msg('Farm layout updated.');
      }
    } catch (err) {
      msg(err.message);
    } finally {
      button.disabled = false;
    }
  };
}
$('removeFarm').onsubmit=async e=>{
 e.preventDefault();
 const f=ws.farm,form=e.currentTarget;
 if(!f||!confirm('Permanently delete '+f.name+' and all its plant readings?'))return;
 const password=form.elements.password.value,button=form.querySelector('button');
 form.reset();button.disabled=true;
 try{await service.removeFarm(f.id,password);msg('Deleted '+f.name+'.');}
 catch(err){msg(err.code==='auth/invalid-credential'?'Incorrect deletion password.':err.message);}
 finally{button.disabled=false;}
};
