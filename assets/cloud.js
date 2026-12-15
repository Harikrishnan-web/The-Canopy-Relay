import {plantCount,slot,bedFor,bedCount,validReading} from './model.js';
import {firebaseConfig,appCheckSiteKey} from './config.js';
import {initializeApp,deleteApp} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js';
import {getAuth,signInWithEmailAndPassword,initializeAuth,inMemoryPersistence,signOut,onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js';
import {getFirestore,collection,doc,query,where,onSnapshot,deleteField,deleteDoc,getDocsFromServer,limit,writeBatch,getDocFromServer,setDoc,addDoc,updateDoc,runTransaction,serverTimestamp} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js';
const app=initializeApp(firebaseConfig);
if (appCheckSiteKey) {
  const {initializeAppCheck, ReCaptchaEnterpriseProvider} = await import('https://www.gstatic.com/firebasejs/11.10.0/firebase-app-check.js');
  initializeAppCheck(app, {
    provider: new ReCaptchaEnterpriseProvider(appCheckSiteKey),
    isTokenAutoRefreshEnabled: true
  });
}
const db=getFirestore(app), auth=getAuth(app);
export const login=(email,password)=>signInWithEmailAndPassword(auth,email,password);
export const logout=()=>signOut(auth);
export const userChanges=fn=>onAuthStateChanged(auth,fn);
export const isAdmin=async user=>!!user && !user.isAnonymous && (await getDocFromServer(doc(db,'admins',user.uid))).exists();
export const farms=(fn,fail)=>onSnapshot(query(collection(db,'farms'),where('isPublic','==',true)),{includeMetadataChanges:true},s=>fn(s.docs.map(d=>({...d.data(),id:d.id})).sort((a,b)=>a.name.localeCompare(b.name)),s.metadata.fromCache),fail);
export const readings=(id,fn,fail)=>onSnapshot(collection(db,'farms',id,'plants'),{includeMetadataChanges:true},s=>fn(s.docs.map(d=>({...d.data(),id:d.id})),s.metadata.fromCache),fail);
const settings=doc(db,'settings','scanner');
export const toggleChanges=(fn,fail)=>onSnapshot(settings,{includeMetadataChanges:true},s=>fn(!s.metadata.fromCache&&!s.metadata.hasPendingWrites&&s.data()?.enabled===true),fail);
export const toggle=enabled=>setDoc(settings,{enabled});
export function createFarm(name,location,dimensions) {
  return addDoc(collection(db,'farms'),{name,location,...dimensions,isPublic:true,schema:2});
}
export function resize(id,dimensions) {
  return updateDoc(doc(db,'farms',id),{counts:deleteField(),bedCounts:deleteField(),...dimensions});
}
export async function save(id,key,data,source,previous){
 return saveReading(db,id,key,data,source,previous);
}
async function saveReading(database,id,key,data,source,previous){
 const ref=doc(database,'farms',id,'plants',key);
 const [v,p]=key.slice(1).split('-P').map(Number);
 return runTransaction(database,async tx=>{
   const layout=(await tx.get(doc(database,'farms',id))).data();
   if(!layout?.isPublic || v>layout.verticals || p>plantCount(layout,v) || data.bed!==bedFor(layout,v,p))
     throw Error('This reading changed location. Select the plant again.');
   const snap=await tx.get(ref);
   const current=snap.data()?.updatedAt;
   if(current ? !previous || !current.isEqual(previous) : !!previous)throw Error('This reading changed. Reopen the plant to use the latest values.');
   tx.set(ref,{...data,v,p,source,updatedAt:serverTimestamp()},{merge:true});
 });
}
// Transactions include every configured position, independent of the visible page.
// Read the layout and all versions before writing to avoid overwriting a concurrent edit.
export async function saveVertical({farmId,v,count,beds,versions},data,progress) {
  const farm=doc(db,'farms',farmId);
  let saved=0;
  try {
    while(saved<count){
      const size=Math.min(100,count-saved);
      const refs=Array.from({length:size},(_,i)=>doc(farm,'plants',slot(v,saved+i+1)));
      await runTransaction(db,async tx=>{
        const layout=(await tx.get(farm)).data();
        if(!layout?.isPublic || v>layout.verticals || plantCount(layout,v)!==count || bedCount(layout,v)!==beds)
          throw Error('Layout changed. Reopen the vertical.');
        const snapshots=await Promise.all(refs.map(ref=>tx.get(ref)));
        snapshots.forEach((snap,i)=>{
          const previous=versions.get(snap.id), current=snap.data()?.updatedAt;
          if(current ? !previous || !current.isEqual(previous) : !!previous)
            throw Error(snap.id+' changed. Reopen the vertical to review the latest readings.');
          tx.set(refs[i],{...data,v,p:saved+i+1,bed:bedFor(layout,v,saved+i+1),source:'manual',updatedAt:serverTimestamp()},{merge:true});
        });
      });
      saved+=size;
      progress(saved);
    }
  } catch(error) {
    throw Error(saved+' of '+count+' plants updated. '+error.message);
  }
}
const submissionAccount='scan-submit@the-leaf-doctor.firebaseapp.com';
export const verifyReportPassword=password=>withPassword(submissionAccount,password);

async function withPassword(email,password,operation) {
  const isolated=initializeApp(firebaseConfig,`action-${Date.now()}-${crypto.getRandomValues(new Uint32Array(1))[0]}`);
  try {
    if(appCheckSiteKey){
      const {initializeAppCheck,ReCaptchaEnterpriseProvider}=await import('https://www.gstatic.com/firebasejs/11.10.0/firebase-app-check.js');
      initializeAppCheck(isolated,{provider:new ReCaptchaEnterpriseProvider(appCheckSiteKey),isTokenAutoRefreshEnabled:true});
    }
    const session=initializeAuth(isolated,{persistence:inMemoryPersistence});
    await signInWithEmailAndPassword(session,email,password);
    if(operation)return await operation(getFirestore(isolated));
  } finally { await deleteApp(isolated); }
}
export async function readVersions(id,v){
  const snap=await getDocsFromServer(query(collection(db,'farms',id,'plants'),where('v','==',v)));
  return new Map(snap.docs.map(d=>[d.id,d.data().updatedAt]));
}
export function saveBatch(farm,groups,password,progress){
  async function saveAll(database){
    for(const [v,{rows,versions}] of groups){
      await writeScan(database,farm.id,v,rows,versions,farm);
      progress(v,rows.length);
    }
  }
  return password===undefined ? saveAll(db) : withPassword(
    submissionAccount,password,saveAll);
}
export function submitScan(id,v,rows,versions,password){
  const write=database=>writeScan(database,id,v,rows,versions);
  return password===undefined ? write(db) : withPassword(
    submissionAccount,password,write);
}
async function writeScan(database,id,v,rows,versions,original){
  const farm=doc(database,'farms',id);
  let saved=0;
  try{
    while(saved<rows.length){
      const part=rows.slice(saved,saved+100);
      await runTransaction(database,async tx=>{
        const layout=(await tx.get(farm)).data();
        if(!layout?.isPublic || v>layout.verticals || (original && (plantCount(original,v)!==plantCount(layout,v) || bedCount(original,v)!==bedCount(layout,v))) || part.some(({p,data})=>
          !validReading(data) || p>plantCount(layout,v) || bedFor(layout,v,p)!==data.bed))
          throw Error('Layout changed. Choose the bed again.');
        const refs=part.map(({p})=>doc(farm,'plants',slot(v,p)));
        const snapshots=await Promise.all(refs.map(ref=>tx.get(ref)));
        snapshots.forEach((snap,i)=>{
          const current=snap.data()?.updatedAt, previous=versions.get(snap.id);
          if(current ? !previous || !current.isEqual(previous) : !!previous)
            throw Error('This reading changed at '+snap.id+'. Review the latest readings before trying again.');
          const {p,data}=part[i];
          tx.set(refs[i],{...data,v,p,source:'scan',updatedAt:serverTimestamp()},{merge:true});
        });
      });
      saved+=part.length;
    }
  }catch(error){
    if(!saved)throw error;
    throw Error(saved+' plants saved. Check the remaining positions. '+error.message);
  }
}
export const pendingDeletions=(fn,fail)=>onSnapshot(query(collection(db,'farms'),where('deleting','==',true)),s=>fn(s.docs.map(d=>({id:d.id,name:d.data().name}))),fail);
export async function removeFarm(id,password){
  const approval=doc(db,'deleteApprovals',id),farm=doc(db,'farms',id);
  await withPassword('farm-removal@the-leaf-doctor.firebaseapp.com',password,
    database=>setDoc(doc(database,'deleteApprovals',id),{at:serverTimestamp()}));
  const batch=writeBatch(db);
  batch.update(farm,{isPublic:false,deleting:true});
  batch.delete(approval);
  await batch.commit();
  await finishRemoval(id);
}
export async function finishRemoval(id){
  const plants=query(collection(db,'farms',id,'plants'),limit(100));
  for(;;){
    const page=await getDocsFromServer(plants);
    if(page.empty)break;
    const batch=writeBatch(db);
    page.forEach(p=>batch.delete(p.ref));
    await batch.commit();
  }
  await deleteDoc(doc(db,'farms',id));
}
