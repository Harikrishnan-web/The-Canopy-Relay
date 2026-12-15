import {preprocess,scoreLabels} from './classifier.js';
import * as ort from './scanner/ort.wasm.min.mjs';

const base=new URL('./scanner/',import.meta.url);
ort.env.wasm.wasmPaths=base.href;
ort.env.wasm.numThreads=1;
ort.env.wasm.proxy=false;
async function asset(file){
  const response=await fetch(new URL(file+new URL(import.meta.url).search,base));
  if(!response.ok)throw Error('Missing scanner asset');
  return response;
}
async function prepare(){
  const [model,labels,bank]=await Promise.all([
    asset('vision.onnx').then(r=>r.arrayBuffer()),
    asset('labels.json').then(r=>r.json()),
    asset('prompts.bin').then(r=>r.arrayBuffer())
  ]);
  const session=await ort.InferenceSession.create(model,{executionProviders:['wasm']});
  return {session,labels,bank:new Float32Array(bank)};
}
let ready;
self.onmessage=async({data:frame})=>{
  if(frame.warm){
    ready??=prepare();
    ready.catch(()=>{ready=null;});
    return;
  }
  let input,result;
  try{
    const {session,labels,bank}=await (ready??=prepare());
    input=new ort.Tensor('float32',preprocess(frame),[1,3,224,224]);
    result=await session.run({pixel_values:input});
    self.postMessage({scores:scoreLabels(result.image_embeds.data,labels,bank)});
  }catch{
    self.postMessage({failed:true});
  }finally{
    frame.data.fill(0);
    if(input){input.data.fill(0);input.dispose();}
    result?.image_embeds.dispose();
  }
};
