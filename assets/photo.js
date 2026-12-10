export function analyzePhoto(file,{signal,onStatus}){
  if(!file || file.size > 10*1024*1024 || !['image/png','image/jpeg','image/webp'].includes(file.type))
    return Promise.reject(Error('Choose a JPEG, PNG or WebP photo up to 10 MB.'));
  return new Promise((resolve,reject)=>{
    signal.throwIfAborted();
    const worker=new Worker(new URL('./vision.js',import.meta.url),{type:'module'});
    function finish(callback,value){
      signal.removeEventListener('abort',abort);
      worker.terminate();
      callback(value);
    }
    function abort(){finish(reject,new DOMException('Scan cancelled','AbortError'));}
    signal.addEventListener('abort',abort,{once:true});
    worker.onerror=()=>finish(reject,Error('Could not load the vision model. Check the connection and WebGPU support.'));
    worker.onmessage=({data})=>{
      if(data.status)onStatus(data.status);
      else if(data.error)finish(reject,Error(data.error));
      else finish(resolve,data.reading);
    };
    onStatus('Loading the on-device model. The first download may take a few minutes.');
    worker.postMessage(file);
  });
}
