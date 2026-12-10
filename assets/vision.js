// Each scan owns one worker. Termination releases the decoder, pixels and tensors together.
import {AutoProcessor,AutoModelForVision2Seq,RawImage,env} from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.2/dist/transformers.min.js';
env.allowLocalModels=false;
const modelId='HuggingFaceTB/SmolVLM-500M-Instruct';
function integer(answer,max){
 const match=answer.trim().match(/^(\d{1,4})(?:\s*%|\s+tomatoes)?[.!]?$/i);
 return match&&Number(match[1])<=max?Number(match[1]):null;
}
self.onmessage=async event=>{
 try{
   if(!navigator.gpu||!await navigator.gpu.requestAdapter())throw Error('Photo analysis requires a WebGPU-capable browser and device.');
   const bitmap=await createImageBitmap(event.data);
   const scale=Math.min(1,768/Math.max(bitmap.width,bitmap.height));
   const canvas=new OffscreenCanvas(Math.max(1,Math.round(bitmap.width*scale)),Math.max(1,Math.round(bitmap.height*scale)));
   const ctx=canvas.getContext('2d');ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
   const {data,width,height}=ctx.getImageData(0,0,canvas.width,canvas.height);
   canvas.width=1;canvas.height=1;
   const photo=new RawImage(data,width,height,4);
   const processor=await AutoProcessor.from_pretrained(modelId);
   const model=await AutoModelForVision2Seq.from_pretrained(modelId,{device:'webgpu',dtype:{embed_tokens:'fp16',vision_encoder:'q4',decoder_model_merged:'q4'}});
   async function ask(question){
     const prompt=processor.apply_chat_template([{role:'user',content:[{type:'image'},{type:'text',text:question}]}],{add_generation_prompt:true});
     const inputs=await processor(prompt,[photo],{do_image_splitting:false});
     const generated=await model.generate({...inputs,max_new_tokens:30,do_sample:false});
     const answer=processor.batch_decode(generated.slice(null,[inputs.input_ids.dims.at(-1),null]),{skip_special_tokens:true})[0].trim();
     return answer;
   }
   self.postMessage({status:'Inspecting the plant on this device…'});
   if(!/^yes\b/i.test(await ask('Does this photograph show a tomato plant? Answer yes or no.')))throw Error('No tomato plant confidently identified. Choose a clearer photo.');
   const stage=(await ask('Classify this tomato plant as sapling, growing, or fruiting. Answer with one of these words only.')).toLowerCase().match(/^(sapling|growing|fruiting)[.!]?$/)?.[1]||null;
   const count=integer(await ask('Count the visible tomatoes. Answer with a single integer, or unknown if obscured.'),9999);
   const disease=await ask('Describe visible disease symptoms in a few words. Say None visible if healthy, or Unknown if unclear.');
   const health=integer(await ask('Estimate visual plant health from 0 (dead) to 100 (healthy). Give only a whole number or unknown.'),100);
   const moisture=integer(await ask('If soil is clearly visible, estimate relative surface wetness from 0 (dry) to 100 (saturated). Give only a whole number. If unclear answer unknown.'),100);
   self.postMessage({reading:{stage,count,disease:disease.length<=80?disease:'Unknown',health,moisture}});
 }catch(err){self.postMessage({error:err.message||'Could not analyze the photo.'});}
};