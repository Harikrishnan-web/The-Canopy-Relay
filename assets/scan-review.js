import {bedRange,localDate,readFields,validReading,slot} from './model.js';

const keys=['stage','health','moisture','count','leaves','disease','date'];
export function destinations(range,scope,one,list=''){
  const {start,end}=range;
  const positions=new Set();
  function add(a,b){
    if(!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||a<start||b>end||a>b)
      throw Error('Select plants from '+start+' to '+end+' in this bed.');
    for(let n=a;n<=b;n++)positions.add(n);
  }
  if(scope==='one')add(one,one);
  else if(scope==='bed')add(start,end);
  else for(const part of list.split(',')){
    const match=/^\s*(\d+)(?:\s*-\s*(\d+))?\s*$/.exec(part);
    if(!match)throw Error('Enter plant numbers, for example 1, 3, 5-8.');
    add(Number(match[1]),Number(match[2]??match[1]));
  }
  return [...positions].sort((a,b)=>a-b);
}

export function assignments(positions,items,index,mode,bed){
  const ordered=positions.length>1 && items.length>1 && mode!=='repeat';
  if(ordered && positions.length!==items.length)
    throw Error('Match the number of destinations to the plants in the image, or choose to copy one reading.');
  return positions.map((p,i)=>{
    const src=items[ordered?i:index];
    const data={bed};
    for(const key of keys)if(src[key]!=null && src[key]!=='')data[key]=src[key];
    if(!validReading(data))throw Error('Check the readings for image plant '+(ordered?i+1:index+1)+'.');
    return {p,data};
  });
}

export function setupReview(form,inspect){
  const panel=document.createElement('section');
  panel.className='scan-review';
  panel.hidden=true;
  panel.innerHTML=`
    <h3 data-total></h3>
    <label>Review plant<select data-which></select></label>
    <p data-summary></p>
    <canvas aria-label="Detected green leaflet centers"></canvas>
    <p><strong data-count></strong> · Tap a dot to remove it or a missed leaflet to add it. You can also type the count below.</p>
    <button type="button" data-reset>Restore detected count</button>`;
  form.querySelector('.formgrid').before(panel);
  const targets=document.createElement('div');
  targets.hidden=true;
  targets.innerHTML=`
    <label>Apply scan to<select data-scope>
      <option value="one">One plant</option><option value="selected">Selected plants in this bed</option>
      <option value="bed">Entire bed</option></select></label>
    <label hidden>Plant numbers<input data-list type="text" placeholder="e.g. 1, 3, 5-8"></label>
    <label hidden>How to apply<select data-copy>
      <option value="ordered">Match left to right to ascending plant numbers</option>
      <option value="repeat">Copy current plant’s reading to every target</option>
    </select></label>
    <small data-range></small>`;
  (form.querySelector('#password')?.closest('label')||form.querySelector('button.primary')).before(targets);
  const find=selector=>form.querySelector(selector);
  const select=find('[data-which]'), canvas=panel.querySelector('canvas');
  const scope=find('[data-scope]'), list=find('[data-list]'), copy=find('[data-copy]');
  let items=[],index=0,range;
  function draw(){
    const {diagram:{w,h,outline},points}=items[index];
    const ctx=canvas.getContext('2d');
    canvas.width=w*3;canvas.height=h*3;
    ctx.fillStyle='#edf5ec';ctx.fillRect(0,0,w*3,h*3);
    ctx.fillStyle='#40825a';
    for(let i=0;i<outline.length;i++)if(outline[i])ctx.fillRect(i%w*3,Math.floor(i/w)*3,3,3);
    ctx.fillStyle='#ffca4b';ctx.strokeStyle='#193e2c';ctx.lineWidth=2;
    for(const [x,y] of points){
      ctx.beginPath();ctx.arc(x*w*3,y*h*3,Math.max(4,w*.027),0,2*Math.PI);ctx.fill();ctx.stroke();
    }
    find('[data-count]').textContent=points.length+' marked leaflets';
  }
  function recount(){
    form.elements.leaves.value=items[index].points.length;
    draw();
  }
  canvas.onclick=event=>{
    const box=canvas.getBoundingClientRect();
    const x=event.clientX-box.left,y=event.clientY-box.top;
    const {points}=items[index];
    let nearest=-1,r=12;
    points.forEach(([a,b],i)=>{
      const d=Math.hypot(a*box.width-x,b*box.height-y);
      if(d<r){r=d;nearest=i;}
    });
    if(nearest<0)points.push([x/box.width,y/box.height]);
    else points.splice(nearest,1);
    recount();
  };
  find('[data-reset]').onclick=()=>{
    items[index].points=items[index].diagram.points.slice();
    recount();
    if(!items[index].points.length)form.elements.leaves.value='';
  };
  function show(){
    const item=items[index];
    for(const key of keys)form.elements[key].value=item[key]??'';
    inspect(item);
    draw();
  }
  function remember(){
    const data=readFields(form);
    for(const key of keys)items[index][key]=data[key]??null;
  }
  select.onchange=()=>{
    if(keys.some(key=>!form.elements[key].reportValidity())){select.value=String(index);return;}
    remember();index=Number(select.value);show();
  };
  function update(){
    list.parentElement.hidden=scope.value!=='selected';
    copy.parentElement.hidden=scope.value==='one'||items.length<2;
    const plant=find('#plant');
    if(plant){
      plant.required=scope.value==='one';
      plant.parentElement.hidden=!plant.required;
    }
    find('[data-range]').textContent=range?'Plants '+1+'–'+(range.end-range.start+1)+' in this bed. '+(
      scope.value==='one'?'Only the current reading will be saved.':
      items.length===1||copy.value==='repeat'?'The current reading will be copied to every selected plant.':
      'Image plant 1 goes to the lowest selected number.'):'Choose a vertical and bed.';
  }
  scope.onchange=copy.onchange=update;
  function clear(){
    panel.hidden=targets.hidden=true;
    canvas.width=canvas.height=0;
    items=[];range=null;
    scope.value='one';list.value='';copy.value='ordered';update();
  }
  function load(results){
    clear();
    items=results.map(r=>({...r,date:localDate(),points:r.diagram.points.slice()}));
    index=0;
    panel.hidden=targets.hidden=false;
    find('[data-total]').textContent=items.length+(items.length===1?' plant detected':' plants detected · left to right');
    select.replaceChildren(...items.map((item,i)=>new Option('Plant '+(i+1)+' · '+item.stage,String(i))));
    select.parentElement.hidden=items.length===1;
    find('[data-summary]').textContent=items.length>1?'Check the plant count. If it is wrong, rescan with the count entered. Check each result before saving.':'';
    update();show();
  }
  function setRange(farm,v,bed){
    range=farm && v && bed?bedRange(farm,v,bed):null;
    list.value='';update();
  }
  function plan(one,v){
    if(!range)throw Error('Select a bed.');
    remember();
    const numbers=destinations({start:1,end:range.end-range.start+1},scope.value,one,list.value).map(p=>p+range.start-1);
    const rows=assignments(numbers,items,index,copy.value,Number(form.elements.bed.value));
    if(rows.length>1){
      const method=items.length>1 && copy.value==='ordered'?'Match image plants in order':'Copy image plant '+(index+1)+' to all targets';
      const ids=rows.length>16 && scope.value==='bed'?'the entire bed':rows.map(r=>'B'+r.data.bed+'V'+v+'P'+(r.p-range.start+1)).join(', ');
      if(!confirm(method+'? Update '+rows.length+' plants in vertical '+v+', bed '+form.elements.bed.value+' ('+ids+'). Existing values for the filled fields will be replaced.'))return null;
    }
    return rows;
  }
  return {clear,load,setRange,plan,get scope(){return scope.value;},get active(){return items.length>0;}};
}
