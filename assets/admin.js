import {$,cloud,workspace} from './ui.js';
import {rackArt} from './art.js';
$('loginArt').innerHTML=rackArt();
const msg=text=>{$('notice').textContent=text;};
let service,version=0,unwatch=()=>{},shownLayout='';
const ws=workspace({admin:true,onRender(f){
 $('resize').hidden=f?.schema!==2;
 const signature=f?[f.id,f.verticals,f.perVertical].join('/'):'';
 if(f?.schema===2&&shownLayout!==signature){$('resize').elements.verticals.value=f.verticals;$('resize').elements.perVertical.value=f.perVertical;}
 shownLayout=signature;
},onError:e=>msg(e.message)});
$('login').onsubmit=async e=>{
 e.preventDefault();const form=e.target,btn=form.querySelector('button');btn.disabled=true;
 try{await (await cloud).login('farm-admin@the-leaf-doctor.firebaseapp.com',form.password.value);form.reset();}catch(err){msg(err.message);}finally{btn.disabled=false;}
};
$('logout').onclick=()=>service.logout().catch(e=>msg(e.message));
cloud.then(c=>{
 service=c;c.userChanges(async user=>{
 const ticket=++version;ws.stop();unwatch();$('controls').hidden=true;$('toggle').disabled=true;
 const signed=!!user&&!user.isAnonymous;$('login').hidden=signed;$('logout').hidden=!signed;
 if(!signed){msg('Enter the farm administrator password.');return;}
 try{const allowed=await c.isAdmin(user);if(ticket!==version)return;
 if(!allowed){msg('This account has no administrator access.');return;}
 $('controls').hidden=false;msg('Signed in as farm administrator.');await ws.start();if(ticket!==version)return;
 unwatch=c.toggleChanges(value=>{$('toggle').checked=value;$('toggle').disabled=false;},err=>msg(err.message));
 }catch(err){msg(err.message);}
 });
}).catch(e=>msg('Firebase connection failed. '+e.message));
$('toggle').onchange=async e=>{
 const box=e.target,value=box.checked;box.disabled=true;
 try{await service.toggle(value);msg(value?'Public scanner enabled.':'Public scanner disabled.');}
 catch(err){box.checked=!value;msg(err.message);}finally{box.disabled=false;}
};
for(const id of ['create','resize'])$(id).onsubmit=async e=>{
 e.preventDefault();const form=e.target,values=new FormData(form),btn=form.querySelector('button');
 const v=Number(values.get('verticals')),p=Number(values.get('perVertical'));btn.disabled=true;
 try{if(id==='create'){
 const name=String(values.get('name')).trim();if(!name)throw Error('Enter a farm name.');
 const ref=await service.createFarm(name,values.get('location').trim(),v,p);form.reset();ws.select(ref.id);msg('Registered '+name+'.');
 }else{await service.resize(ws.farm.id,v,p);msg('Farm layout updated.');}}
 catch(err){msg(err.message);}finally{btn.disabled=false;}
};