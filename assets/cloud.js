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
export function createFarm(name,location,verticals,perVertical,counts) {
  const data = {name,location,verticals,perVertical,isPublic:true,schema:2};
  if (counts) data.counts = counts;
  return addDoc(collection(db,'farms'),data);
}
export function resize(id,verticals,perVertical,counts) {
  return updateDoc(doc(db,'farms',id),{verticals,perVertical,counts:counts ?? deleteField()});
}
export async function save(id,key,data,source,previous){
 return saveReading(db,id,key,data,source,previous);
}
async function saveReading(database,id,key,data,source,previous){
 const ref=doc(database,'farms',id,'plants',key);
 const [v,p]=key.slice(1).split('-P').map(Number);
 return runTransaction(database,async tx=>{
   const snap=await tx.get(ref);
   const current=snap.data()?.updatedAt;
   if(current ? !previous || !current.isEqual(previous) : !!previous)throw Error('This reading changed. Reopen the plant to use the latest values.');
   tx.set(ref,{...data,v,p,source,updatedAt:serverTimestamp()},{merge:true});
 });
}
async function withPassword(email,password,operation) {
  const isolated=initializeApp(firebaseConfig,`action-${Date.now()}-${crypto.getRandomValues(new Uint32Array(1))[0]}`);
  try {
    if(appCheckSiteKey){
      const {initializeAppCheck,ReCaptchaEnterpriseProvider}=await import('https://www.gstatic.com/firebasejs/11.10.0/firebase-app-check.js');
      initializeAppCheck(isolated,{provider:new ReCaptchaEnterpriseProvider(appCheckSiteKey),isTokenAutoRefreshEnabled:true});
    }
    const session=initializeAuth(isolated,{persistence:inMemoryPersistence});
    await signInWithEmailAndPassword(session,email,password);
    return await operation(getFirestore(isolated));
  } finally { await deleteApp(isolated); }
}
export const readSlot=async(id,key)=>(await getDocFromServer(doc(db,'farms',id,'plants',key))).data();
export const submitScan=(id,key,data,password,previous)=>withPassword(
  'scan-submit@the-leaf-doctor.firebaseapp.com',password,
  database=>saveReading(database,id,key,data,'scan',previous)
);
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
