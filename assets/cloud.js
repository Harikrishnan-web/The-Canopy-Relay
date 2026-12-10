import {firebaseConfig,appCheckSiteKey} from './config.js';
import {initializeApp} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js';
import {getAuth,signInWithEmailAndPassword,signInAnonymously,signOut,onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js';
import {getFirestore,collection,doc,query,where,onSnapshot,getDocFromServer,setDoc,addDoc,updateDoc,runTransaction,serverTimestamp} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js';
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
export const createFarm=(name,location,verticals,perVertical)=>addDoc(collection(db,'farms'),{name,location,verticals,perVertical,isPublic:true,schema:2});
export const resize=(id,verticals,perVertical)=>updateDoc(doc(db,'farms',id),{verticals,perVertical});
export async function save(id,key,data,source,previous){
 if(!auth.currentUser&&source==='scan')await signInAnonymously(auth);
 const ref=doc(db,'farms',id,'plants',key);
 const [v,p]=key.slice(1).split('-P').map(Number);
 return runTransaction(db,async tx=>{
   const snap=await tx.get(ref);
   const current=snap.data()?.updatedAt;
   if(current ? !previous || !current.isEqual(previous) : !!previous)throw Error('This reading changed. Reopen the plant to use the latest values.');
   tx.set(ref,{...data,v,p,source,updatedAt:serverTimestamp()});
 });
}