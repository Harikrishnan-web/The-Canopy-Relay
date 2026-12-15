import {moistureEstimate,validReferences} from './moisture.js';

export const calibrationMarkup=`
  <details data-calibration class="calibration">
    <summary>Calibrate moisture with a sensor</summary>
    <p>Scan the same growing medium at two moisture levels, in similar light. Include exposed soil at the bottom of each photo. After each scan, enter the sensor reading and save that reference.</p>
    <p data-saved></p>
    <label>Measured moisture (%)<input data-measured type="number" inputmode="numeric" min="0" max="100" step="1" placeholder="0–100"></label>
    <div class="capture-actions">
      <button type="button" data-dry>Save drier reference</button>
      <button type="button" data-wet>Save wetter reference</button>
      <button type="button" data-clear>Clear calibration</button>
    </div>
    <p role="status" data-tip></p>
    <p>Applies to scans in this browser. Clear it when changing soil or camera. Only numeric reference values are stored.</p>
  </details>`;

const key='canopy:soil-calibration:v1';
export function loadReferences(){
  try{
    const stored=JSON.parse(localStorage.getItem(key));
    return stored && typeof stored==='object'?stored:{};
  } catch{return {};}
}

export function setupCalibration(find,onMeasurement){
  const input=find('[data-measured]'),tip=find('[data-tip]');
  const dry=find('[data-dry]'),wet=find('[data-wet]'),clear=find('[data-clear]');
  let refs=loadReferences(),signal=null;
  function status(){
    const label=point=>point?point.measured+'%':'not set';
    find('[data-saved]').textContent='Drier '+label(refs.dry)+' · Wetter '+label(refs.wet)+
      (validReferences(refs)?' · Calibration active':'');
    dry.disabled=wet.disabled=input.disabled=signal===null;
    clear.disabled=!refs.dry && !refs.wet;
  }
  function attach(reading){
    refs=loadReferences();
    signal=reading?.soilSignal??null;
    input.value='';
    tip.textContent=signal===null?'First review a scan that shows clear, textured soil.':'';
    status();
  }
  function save(kind){
    if(signal===null)return;
    const measured=input.valueAsNumber;
    if(!Number.isInteger(measured) || measured<0 || measured>100){
      tip.textContent='Enter a measured percentage from 0 to 100.';return;
    }
    const next={...refs,[kind]:{measured,signal}};
    if(next.dry && next.wet && !validReferences(next)){
      tip.textContent='Use two distinct scans with readings at least 10 percentage points apart. The wetter soil should look darker. Keep lighting similar.';
      return;
    }
    try{localStorage.setItem(key,JSON.stringify(next));}
    catch{tip.textContent='Allow browser storage to save calibration.';return;}
    refs=next;
    onMeasurement(measured);
    status();
    tip.textContent='Sensor value added to this reading. '+(validReferences(refs)
      ?'Future scans will use this calibration.':'Take another scan at the other moisture level.');
  }
  dry.onclick=()=>save('dry');
  wet.onclick=()=>save('wet');
  clear.onclick=()=>{
    try{localStorage.removeItem(key);}
    catch{tip.textContent='Browser storage is unavailable.';return;}
    refs={};status();
    tip.textContent='Calibration cleared for future scans.';
  };
  attach(null);
  return {attach,apply(reading){
    reading.moisture=moistureEstimate(reading.soilSignal,refs);
    reading.calibrated=validReferences(refs);
    return reading;
  }};
}
