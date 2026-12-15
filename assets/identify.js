import {tomatoStage} from './classifier.js';

let worker,idle;
function release(){
  worker?.terminate();
  worker=null;
  clearTimeout(idle);
}
export function warmScanner(){
  if(worker || typeof Worker==='undefined')return;
  try{
    worker=new Worker(new URL('./tomato-worker.js',import.meta.url),{type:'module'});
    worker.onerror=release;
    worker.postMessage({warm:true});
    idle=setTimeout(release,90000);
  }catch{release();}
}
let pending=Promise.resolve();
export function identifyTomato(frame,signal,onStatus){
  const job=pending.then(()=>classify(frame,signal,onStatus));
  pending=job.catch(()=>{});
  return job;
}
async function classify(frame,signal,onStatus){
  if(signal?.aborted)throw new DOMException('Scan cancelled','AbortError');
  clearTimeout(idle);
  if(!worker)onStatus?.('Loading the tomato classifier from this site…');
  const scores=await new Promise((resolve,reject)=>{
    const abort=()=>finish(null,new DOMException('Scan cancelled','AbortError'));
    const failed=()=>finish(null,Error('Tomato check unavailable. Check your connection and retry in an updated browser.'));
    const timeout=setTimeout(failed,60000);
    function finish(scores,error){
      clearTimeout(timeout);
      signal?.removeEventListener('abort',abort);
      if(error){release();reject(error);return;}
      worker.onmessage=worker.onerror=null;
      idle=setTimeout(release,90000);
      idle.unref?.();
      resolve(scores);
    }
    try{
      worker??=new Worker(new URL('./tomato-worker.js',import.meta.url),{type:'module'});
      signal?.addEventListener('abort',abort,{once:true});
      worker.onerror=failed;
      worker.onmessage=({data})=>data.scores?finish(data.scores):failed();
      const data=frame.data.slice();
      worker.postMessage({width:frame.width,height:frame.height,data},[data.buffer]);
    }catch{failed();}
  });
  return tomatoStage(scores);
}
