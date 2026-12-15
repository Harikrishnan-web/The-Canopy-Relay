import {bedRange,bedCount,localDate,address} from './model.js';
import {analyzePhoto} from './photo.js';
import {warmScanner} from './identify.js';
import {loadReferences} from './calibration.js';
import {moistureEstimate} from './moisture.js';

export function photoTarget(name,farm){
  const match=/^B(\d+)V(\d+)P(\d+)(?:[-_]\d+| ?\(\d+\))?\.(?:jpe?g|png|webp|heic|heif)$/i.exec(name);
  if(!match)throw Error('Expected B2V1P3.jpg or B2V1P3_2.jpg');
  const [bed,v,n]=match.slice(1).map(Number);
  if(!bed||!v||!n||v>farm.verticals||bed>bedCount(farm,v))throw Error('Unknown bed or vertical');
  const {start,end}=bedRange(farm,v,bed);
  const p=start+n-1;
  if(p>end)throw Error('Plant outside this bed');
  return {v,p,bed,label:address(farm,v,p).label};
}

export function combine(views,bed){
  const data={bed,date:localDate()};
  for(const key of ['health','moisture','leaves','count']){
    const values=views.map(r=>r[key]).filter(Number.isFinite).sort((a,b)=>a-b);
    if(!values.length)continue;
    const mid=Math.floor(values.length/2);
    data[key]=['leaves','count'].includes(key)?values.at(-1):Math.round((values[mid]+values[values.length-1-mid])/2);
  }
  const stages=new Set(views.map(r=>r.stage));
  if(stages.size===1)data.stage=views[0].stage;
  else delete data.count;
  const symptoms=new Set(views.map(r=>r.disease));
  if(symptoms.size===1)data.disease=views[0].disease;
  else data.disease='Mixed visible symptoms — inspect plant';
  return data;
}

export function remainingTime(seconds){
  if(!Number.isFinite(seconds))return 'Estimating time left…';
  const n=Math.max(1,Math.ceil(seconds));
  return 'About '+(n>=60?Math.floor(n/60)+'m ':'')+(n%60)+'s left';
}

export function setupBatch(anchor,service,farms,admin,before=()=>{}){
  const box=document.createElement('details');
  box.className='calibration';
  box.innerHTML=`<summary>Batch scan by filename</summary>
    <p>Use B2V1P3.jpg for Bed 2, Vertical 1, Plant 3. Add _2, _3 for extra views of the same plant. Use one plant per photo.</p>
    <form method="post">
      <label>Destination farm<select required></select></label>
      <label>Choose multiple photos<input type="file" accept="image/*" multiple></label>
      <p>Choose 150 or more photos at once, or open the picker again to add more.</p>
      <output data-queue>0 photos selected</output> <button type="button" data-clear hidden>Clear selection</button>
      <p>Review the results before saving. Photos stay on this device.</p>
      <button class="primary">Scan photos</button>
      <button type="button" data-cancel hidden>Cancel scan</button>
    </form>
    <p role="status" tabindex="-1"></p>
    <section hidden data-report>
      <h3>Live scan report</h3>
      <strong data-done></strong>
      <progress aria-label="Photos processed" style="display:block;width:100%;height:1rem;accent-color:#17734a;margin:.4rem 0"></progress>
      <span data-time></span>
      <p data-summary></p>
      <ul style="max-height:45vh;overflow:auto;overflow-wrap:anywhere;padding-left:1.2rem"></ul>
      <form data-submit method="post" hidden>
        ${admin?'':'<label>Submission password<input type="password" autocomplete="off" required></label>'}
        <button class="primary">Save reviewed readings</button>
      </form>
      <button type="button" data-discard>Discard report</button>
    </section>`;
  if(admin)anchor.before(box);else anchor.prepend(box);
  const find=q=>box.querySelector(q);
  const form=find('form'),select=find('select'),picker=find('[type=file]'),password=find('[type=password]');
  const status=find('[role=status]'),log=find('ul'),cancel=find('[data-cancel]');
  const report=find('[data-report]'),submit=find('[data-submit]'),discard=find('[data-discard]');
  const summary=find('[data-summary]'),save=find('[data-submit] button');
  const bar=find('progress'),done=find('[data-done]'),time=find('[data-time]');
  let pending=null;
  function clearReport(){
    pending=null;
    report.hidden=submit.hidden=true;
    form.hidden=false;
    submit.reset();
    log.replaceChildren();
  }
  discard.onclick=()=>{clearReport();status.textContent='Report discarded. No changes saved.';};
  submit.onsubmit=async event=>{
    event.preventDefault();
    if(!pending || save.disabled || (!admin && !password.value))return;
    const snapshot=pending,secret=admin?undefined:password.value;
    if(password)password.value='';
    save.disabled=discard.disabled=true;
    let saved=0;
    status.textContent='Saving readings…';
    try{
      await service().saveBatch(snapshot.farm,snapshot.groups,secret,(_,n)=>{saved+=n;});
      if(snapshot!==pending)return;
      clearReport();
      status.textContent=saved+' plants updated.';
    }catch(e){
      if(snapshot===pending)status.textContent=e.code==='auth/invalid-credential'?
        'Incorrect submission password. Try again.':saved+' plants saved in completed verticals. '+e.message;
    }finally{save.disabled=discard.disabled=false;}
  };
  let run,signature='',queue=[];
  const clear=find('[data-clear]'),total=find('[data-queue]');
  function updateQueue(){
    total.textContent=queue.length+' photos selected';
    clear.hidden=!queue.length;
    picker.value='';
  }
  picker.onchange=()=>{
    for(const file of picker.files)queue.push(file);
    updateQueue();
    status.textContent='';
  };
  clear.onclick=()=>{queue=[];updateQueue();};
  const note=text=>{
    const li=document.createElement('li');
    li.textContent=text;
    const follow=log.scrollHeight-log.scrollTop-log.clientHeight<32;
    log.append(li);
    if(follow)log.scrollTop=log.scrollHeight;
  };
  function stop(){
    run?.abort();
    clearReport();form.reset();queue=[];updateQueue();
    log.replaceChildren();
    status.textContent='';
  }
  function refresh(){
    const list=farms(),key=JSON.stringify(list);
    if(signature===key)return;
    signature=key;stop();box.hidden=!list.length;
    select.replaceChildren(...list.map(f=>new Option(f.name,f.id)));
    if(list.length>1){select.prepend(new Option('Choose farm',''));select.value='';}
  }
  box.ontoggle=()=>{if(box.open)warmScanner();};
  cancel.onclick=()=>run?.abort();
  form.onsubmit=async event=>{
    event.preventDefault();
    if(run||pending)return;
    const farm=farms().find(f=>f.id===select.value);
    if(!farm)return;
    if(!queue.length){status.textContent='Choose photos first.';return;}
    before();
    const files=queue;
    queue=[];updateQueue();
    const count=files.length;
    if(password)password.value='';
    const {signal}=run=new AbortController();
    const refs=loadReferences(),targets=new Map(),groups=new Map(),jobs=[];
    const controls=[select,picker,password,find('.primary')].filter(Boolean);
    controls.forEach(c=>c.disabled=true);
    cancel.hidden=false;log.replaceChildren();
    report.hidden=false;submit.hidden=discard.hidden=true;
    bar.max=count;
    let processed=0,accepted=0,skipped=0,measured=0,firstFinish=0;
    function progress(scanned=false){
      const now=performance.now();
      if(scanned && ++measured===1)firstFinish=now;
      bar.value=processed;
      done.textContent=processed+' of '+count+' photos · '+Math.floor(100*processed/count)+'%';
      // Ignore model startup and invalid filenames when forecasting throughput.
      time.textContent=processed===count?'Complete':remainingTime(measured>1?
        (now-firstFinish)/1000/(measured-1)*(count-processed):Infinity);
      summary.textContent=farm.name+' · '+accepted+' plants ready · '+skipped+' photos skipped';
    }
    progress();
    const percent=n=>n==null?'—':n+'%';
    const describe=d=>[d.stage||'Stage conflict, stage and yield skipped',
      (d.leaves??'—')+' leaflets',(d.count??'—')+' tomatoes','Health '+percent(d.health),
      'Moisture '+percent(d.moisture),d.disease].join(' · ');
    try{
      status.textContent='Checking filenames…';
      for(const file of files){
        try{
          const target=photoTarget(file.name,farm);
          if(!targets.has(target.label))targets.set(target.label,{...target,views:[],remaining:0});
          const plant=targets.get(target.label);
          plant.remaining++;
          jobs.push({file,plant});
          if(!groups.has(target.v))groups.set(target.v,{rows:[]});
        }catch(e){note(file.name+' — '+e.message);skipped++;processed++;}
      }
      files.length=0;
      progress();
      let next=0;
      async function scanNext(){
        while(next<jobs.length && !signal.aborted){
          const index=next++,{file,plant}=jobs[index];
          jobs[index]=null;
          const {label,v,p,bed,views}=plant;
          try{
            const result=await analyzePhoto(file,{signal,onStatus:t=>{
              if(!signal.aborted)status.textContent=label+' · '+t;
            }});
            if(signal.aborted)return;
            const {health,leaves,count,disease,stage,soilSignal}=result;
            const view={health,leaves,count,disease,stage,moisture:moistureEstimate(soilSignal,refs)};
            views.push(view);
            note(file.name+' · '+describe(view));
          }catch(e){
            if(signal.aborted)return;
            note(file.name+' — '+e.message);skipped++;
          }
          if(--plant.remaining===0 && views.length){
            const data=combine(views,bed);
            groups.get(v).rows.push({p,data});
            if(views.length>1)note(label+' · Combined reading · '+describe(data));
            accepted++;
          }
          processed++;
          progress(true);
        }
      }
      // Overlap decoding and framing with one serialized model worker.
      const device=globalThis.navigator;
      const parallel=(device?.hardwareConcurrency??4)>=4 && (device?.deviceMemory??4)>=4;
      const lanes=parallel && jobs.length>1?2:1;
      const versions=async()=>{
        for(const [v,group] of groups){
          if(signal.aborted)return;
          group.versions=await service().readVersions(farm.id,v);
        }
      };
      await Promise.all([versions(),...Array.from({length:lanes},scanNext)]);
      if(signal.aborted)return;
      cancel.hidden=true;
      status.textContent=accepted?'Review the report below. Nothing has been saved.':'No readings accepted. Check the report below.';
      form.hidden=true;
      discard.hidden=false;
      if(accepted){
        pending={farm,groups};
        submit.hidden=false;
      }
      status.focus?.();
    }catch(e){
      run.abort();clearReport();
      status.textContent=e.message;
    }
    finally{
      if(signal.aborted && !report.hidden){
        clearReport();
        status.textContent='Scan cancelled. No changes saved.';
      }
      controls.forEach(c=>c.disabled=false);
      cancel.hidden=true;run=null;
    }
  };
  refresh();
  return {stop,refresh};
}
