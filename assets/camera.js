import {warmScanner} from './identify.js';
import {calibrationMarkup,setupCalibration} from './calibration.js';
import {analyzePhoto, analyzeFrame, scanGuidance} from './photo.js';
import {display} from './model.js';

export function setupCamera(container, acceptReading, beginScan=()=>{}, onMeasurement=()=>{}) {
  container.innerHTML = `
    <label>Camera framing<select data-mode><option value="single">One tomato plant</option><option value="row">Wide view · row of plants</option></select></label>
    <div data-row-help hidden>
      <p>Frame one row left to right, with gaps between plants. For touching plants, enter the count and center one plant in each equal section.</p>
      <label>Plants in frame (optional)<input type="number" min="1" step="1" inputmode="numeric" data-expected placeholder="Detect automatically"></label>
    </div>
    <p>Use even light. Show separated leaflets and exposed soil at the bottom. The first scan loads about 20 MB from this site.</p>
    <div class="capture-actions">
      <button type="button" class="primary" data-open>Start live camera</button>
      <button type="button" data-upload>Choose photo</button>
      <input type="file" accept="image/*" hidden data-file>
      <input type="file" accept="image/*" capture="environment" hidden data-native>
      <button type="button" data-take hidden>Take photo</button>
    </div>
    <div class="viewfinder" hidden>
      <video muted playsinline autoplay aria-label="Live camera preview"></video>
      <div class="camera-actions">
        <button type="button" class="primary" data-accept disabled>Use readings</button>
        <button type="button" data-stop>Stop camera</button>
      </div>
      <dl class="live-values">
        <div><dt>Stage</dt><dd></dd></div><div><dt>Health</dt><dd></dd></div>
        <div><dt>Moisture</dt><dd></dd></div><div><dt>Tomatoes</dt><dd></dd></div>
        <div><dt>Green leaflets</dt><dd></dd></div><div><dt>Symptoms</dt><dd></dd></div>
      </dl>
    </div>
    <p role="status" class="scan-feedback"></p>${calibrationMarkup}`;
  const find = selector => container.querySelector(selector);
  const open = find('[data-open]'), take = find('[data-take]'), upload = find('[data-upload]');
  const view = find('.viewfinder'), video = find('video'), accept = find('[data-accept]');
  const message = find('.scan-feedback'), fields = view.querySelectorAll('dd');
  const calibration=setupCalibration(find,onMeasurement);
  const mode=find('[data-mode]'), expected=find('[data-expected]');
  const framing=()=>({wide:mode.value==='row',expected:expected.value?Number(expected.value):0});
  mode.onchange=()=>{stop();find('[data-row-help]').hidden=!framing().wide;};
  const history=[];
  let session, timer, latest, pendingStage, checking=false;
  const supportsCamera = !!navigator.mediaDevices?.getUserMedia && window.isSecureContext;
  open.hidden = !supportsCamera;
  take.hidden = supportsCamera;

  function stabilize(reading){
    if(history.length && history[0].stage!==reading.stage)history.length=0;
    history.push({stage:reading.stage,soilSignal:reading.soilSignal});
    if(history.length>3)history.shift();
    if(history.length===3){
      for(const key of ['soilSignal']){
        const values=history.map(frame=>frame[key]);
        if(!values.every(Number.isFinite))continue;
        values.sort((a,b)=>a-b);
        // Smooth small changes only. A new framing or missing soil must never
        // reuse the previous plant's measurements.
        reading[key]=values[2]-values[0]<=values[1]*.3 ? values[1] : null;
      }
    }
    return calibration.apply(reading);
  }
  function show(reading) {
    if(!reading)history.length=0;
    latest = reading;
    accept.disabled = !reading;
    const values = reading ? [reading.stage, display(reading.health,'%'), display(reading.moisture,'%'),
      display(reading.count), display(reading.leaves), reading.disease] : [];
    fields.forEach((field, i) => field.textContent = values[i] ?? '—');
  }
  function stop() {
    session?.abort();
    session = null;
    calibration.attach(null);
    pendingStage=null;
    checking = false;
    clearTimeout(timer);
    video.srcObject?.getTracks().forEach(track => track.stop());
    video.srcObject = null;
    view.hidden = true;
    open.disabled = false;
    show(null);
    message.textContent = '';
  }
  function review(reading) {
    stop();
    const results=Array.isArray(reading)?reading:[reading];
    for(const item of results)calibration.apply(item);
    inspect(results[0]);
    acceptReading(results[0],results);
  }
  function inspect(reading){
    calibration.attach(reading);
    message.textContent=scanGuidance(reading);
  }
  async function sample(run) {
    if (run.signal.aborted || checking) return;
    try {
      if (video.readyState >= 2 && video.videoWidth) {
        checking=true;
        const reading = await analyzeFrame(video, {signal:run.signal, onStatus:text=>{message.textContent=text;}});
        if (run.signal.aborted) return;
        stabilize(reading);
        if(pendingStage===reading.stage)return review(reading);
        pendingStage=null;
        show(reading);
        message.textContent = 'Tomato likely. Hold steady and choose Use readings. Moisture is an estimate.';
      }
    } catch (error) {
      if (run.signal.aborted) return;
      pendingStage=null;show(null);
      message.textContent = error.message;
    }
    if (!run.signal.aborted) {
      checking=false;
      timer=setTimeout(()=>sample(run),800);
    }
  }
  open.onclick = async () => {
    stop();
    const run = session = new AbortController();
    open.disabled = true;
    message.textContent = 'Allow camera access to start the preview.';
    try {
      warmScanner();
      const stream = await navigator.mediaDevices.getUserMedia({
        video:{facingMode:{ideal:'environment'}, width:{ideal:1280}, height:{ideal:960}}, audio:false
      });
      if (run.signal.aborted) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      video.srcObject = stream;
      video.muted = true;
      view.hidden = false;
      stream.getVideoTracks()[0].onended = () => {
        if (!run.signal.aborted) stop();
      };
      await video.play();
      if (run.signal.aborted) return;
      message.textContent = 'Looking for a plant…';
      beginScan();
      const row=framing().wide;
      accept.textContent=row?'Scan this row':'Use readings';
      find('.live-values').hidden=row;
      if(row){
        accept.disabled=false;
        message.textContent='Hold still, then scan the entire row.';
      }else await sample(run);
    } catch (error) {
      if (run.signal.aborted) return;
      stop();
      take.hidden = false;
      message.textContent = error.name === 'NotAllowedError'
        ? 'Camera permission is off. Enable it in your browser or take a photo.'
        : 'Live video is unavailable here. Take a photo or choose an existing one.';
    }
  };
  for (const [button,input] of [[upload,find('[data-file]')],[take,find('[data-native]')]]) {
    button.onclick = () => { stop(); input.click(); warmScanner(); };
    input.onchange = async () => {
      const file = input.files[0];
      input.value = '';
      if (!file) return;
      stop();beginScan();
      const run = session = new AbortController();
      try {
        const reading = await analyzePhoto(file, {
          ...framing(),signal:run.signal, onStatus:text=>{if (!run.signal.aborted) message.textContent = text;}
        });
        if (!run.signal.aborted) review(reading);
      } catch (error) {
        if (!run.signal.aborted) message.textContent = error.message;
      }
    };
  }
  accept.onclick = async () => {
    if(framing().wide && session){
      const run=session;
      accept.disabled=true;
      try{
        const results=await analyzeFrame(video,{...framing(),signal:run.signal,
          onStatus:text=>{if(!run.signal.aborted)message.textContent=text;}});
        if(!run.signal.aborted)review(results);
      }catch(error){
        if(!run.signal.aborted){message.textContent=error.message;accept.disabled=false;}
      }
      return;
    }
    if(!latest || !session)return;
    const run=session, prior=latest;
    if(checking){
      accept.disabled=true;
      message.textContent='Confirming tomato and growth stage…';
      pendingStage=prior.stage;
      return;
    }
    clearTimeout(timer);
    accept.disabled=true;
    checking=true;
    message.textContent='Confirming tomato and growth stage…';
    try{
      const reading=await analyzeFrame(video,{signal:run.signal});
      if(run.signal.aborted)return;
      if(prior.stage!==reading.stage)throw Error('Stage changed. Hold steady on the same tomato plant.');
      review(stabilize(reading));
    }catch(error){
      if(run.signal.aborted)return;
      checking=false;show(null);
      message.textContent=error.message;
      timer=setTimeout(()=>sample(run),800);
    }
  };
  find('[data-stop]').onclick = stop;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && session && open.disabled) stop();
  });
  window.addEventListener('pagehide', stop);
  return {stop,inspect};
}
