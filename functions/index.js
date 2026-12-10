'use strict';
const {initializeApp}=require('firebase-admin/app');
const {getDatabase}=require('firebase-admin/database');
const {onCall,HttpsError}=require('firebase-functions/v2/https');
const {apply}=require('./core.cjs');
const project=process.env.GCLOUD_PROJECT||process.env.GOOGLE_CLOUD_PROJECT;
const emulator=process.env.FIREBASE_DATABASE_EMULATOR_HOST;
if(emulator && project!=='demo-posts-pro') throw Error('Refusing non-demo emulator project');
if(!emulator && project!=='posts-pro') throw Error('Refusing unexpected Firebase project');
const app=initializeApp({projectId:project,databaseURL:emulator?'http://'+emulator+'?ns=demo-posts-pro-default-rtdb':'https://posts-pro-default-rtdb.asia-southeast1.firebasedatabase.app'});
exports.postsCommand=onCall({region:'asia-southeast1',maxInstances:2,timeoutSeconds:30},async req=>{
 if(!req.auth||req.auth.token.email_verified!==true)throw new HttpsError('unauthenticated','Verified login required');
 const now=Date.now();let denied;
 const ref=getDatabase(app).ref('/');
 // A get() does not guarantee the transaction cache is populated. Keep a
 // value listener attached until the transaction finishes.
 let listener;
 try{
  await new Promise((resolve,reject)=>{
   listener=ref.on('value',()=>resolve(),reject);
  });
  const result=await ref.transaction(state=>{
   try{denied=null;return apply(state,req.auth,req.data,now);}
   catch(e){
    denied=e;
    // An unchanged value permits a compare-and-retry if the local cache
    // was stale. A rejected command must never mutate the state.
    return state;
   }
  },undefined,false);
  if(denied?.code)throw new HttpsError(denied.code,denied.message);
  if(denied||!result.committed)throw new HttpsError('aborted','Operation not committed');
  return {ok:true};
 }finally{if(listener)ref.off('value',listener);}
});
