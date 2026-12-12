import {analyzePhoto, analyzeFrame, scanGuidance} from './photo.js';
import {display} from './model.js';

export function setupCamera(container, acceptReading) {
  container.innerHTML = `
    <p>Frame one tomato plant in natural light. Include its leaves, fruit and soil.</p>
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
        <div><dt>Visible leaves</dt><dd></dd></div><div><dt>Symptoms</dt><dd></dd></div>
      </dl>
    </div>
    <p role="status" class="scan-feedback"></p>`;
  const find = selector => container.querySelector(selector);
  const open = find('[data-open]'), take = find('[data-take]'), upload = find('[data-upload]');
  const view = find('.viewfinder'), video = find('video'), accept = find('[data-accept]');
  const message = find('.scan-feedback'), fields = view.querySelectorAll('dd');
  let session, timer, latest;
  const supportsCamera = !!navigator.mediaDevices?.getUserMedia && window.isSecureContext;
  open.hidden = !supportsCamera;
  take.hidden = supportsCamera;

  function show(reading) {
    latest = reading;
    accept.disabled = !reading;
    const values = reading ? [reading.stage, display(reading.health,'%'), display(reading.moisture,'%'),
      display(reading.count), display(reading.leaves), reading.disease] : [];
    fields.forEach((field, i) => field.textContent = values[i] ?? '—');
  }
  function stop() {
    session?.abort();
    session = null;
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
    message.textContent = scanGuidance(reading);
    acceptReading(reading);
  }
  async function sample(run) {
    if (run.signal.aborted) return;
    try {
      if (video.readyState >= 2 && video.videoWidth) {
        const reading = await analyzeFrame(video, {signal:run.signal, onStatus:()=>{}});
        if (run.signal.aborted) return;
        show(reading);
        message.textContent = 'Estimates only. Use readings to review. A dash means the view is unclear.';
      }
    } catch (error) {
      if (run.signal.aborted) return;
      show(null);
      message.textContent = error.message;
    }
    if (!run.signal.aborted) timer = setTimeout(()=>sample(run), 800);
  }
  open.onclick = async () => {
    stop();
    const run = session = new AbortController();
    open.disabled = true;
    message.textContent = 'Allow camera access to start the preview.';
    try {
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
      sample(run);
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
    button.onclick = () => { stop(); input.click(); };
    input.onchange = async () => {
      const file = input.files[0];
      input.value = '';
      if (!file) return;
      stop();
      const run = session = new AbortController();
      try {
        const reading = await analyzePhoto(file, {
          signal:run.signal, onStatus:text=>{if (!run.signal.aborted) message.textContent = text;}
        });
        if (!run.signal.aborted) review(reading);
      } catch (error) {
        if (!run.signal.aborted) message.textContent = error.message;
      }
    };
  }
  accept.onclick = () => { if (latest) review(latest); };
  find('[data-stop]').onclick = stop;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && session) stop();
  });
  window.addEventListener('pagehide', stop);
  return {stop};
}
