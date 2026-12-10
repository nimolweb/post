import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(new URL('../functions/package.json',import.meta.url));
const {initializeApp,deleteApp}=require('firebase-admin/app');
const {getAuth}=require('firebase-admin/auth');
const {getDatabase}=require('firebase-admin/database');
const projectId='demo-posts-pro';
if(process.env.FIREBASE_DATABASE_EMULATOR_HOST!=='127.0.0.1:9000'||process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9099')throw Error('Local Auth and Database emulators required');
const app=initializeApp({projectId,databaseURL:'http://127.0.0.1:9000?ns=demo-posts-pro-default-rtdb'},'callable-tests');
const db=getDatabase(app),auth=getAuth(app);
const pwd='demo-password-only-12345';
const endpoint='http://127.0.0.1:5001/demo-posts-pro/asia-southeast1/postsCommand';
const records=[['admin','thythetopen@gmail.com','admin','approved',true],['owner','owner@example.invalid','content_creator','approved',true],['viewer','viewer@example.invalid','viewer','viewer',true],['other','other@example.invalid','viewer','viewer',true],['unverified','unverified@example.invalid','viewer','viewer',false]];
const tokens={};
let n=0;
const check=(v,msg)=>{assert.ok(v,msg);n++;};
async function command(who,data,expected='OK'){
 const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json',...(who?{Authorization:'Bearer '+tokens[who]}:{})},body:JSON.stringify({data}),signal:AbortSignal.timeout(30000)});
 const result=await response.json();
 if(expected==='OK'){assert.equal(response.status,200,JSON.stringify(result));assert.equal(result.result?.ok,true);}
 else{assert.equal(result.error?.status,expected,JSON.stringify(result));}
 n++;
}
const state=async()=>(await db.ref('/').get()).val()||{};
try{
 const users={};
 for(const [uid,email,role,status,verified] of records){
  await auth.createUser({uid,email,emailVerified:verified,password:pwd,displayName:uid});
  users[uid]={uid,email,role,status,blocked:false,isPro:false,name:uid,photo:''};
  const response=await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password:pwd,returnSecureToken:true})});
  const result=await response.json();assert.equal(response.status,200,JSON.stringify(result));tokens[uid]=result.idToken;
 }
 await db.ref('/').set({sermonUsers:users});
 const post={title:'Demo',caption:'test',audience:'public',images:['https://example.invalid/demo.jpg'],audioUrls:['https://example.invalid/private.mp3','https://example.invalid/public.mp3'],audioPublic:[false,true],hdImages:[true]};
 await command(null,{action:'sync'},'UNAUTHENTICATED');
 await command('unverified',{action:'syncSelf'},'UNAUTHENTICATED');
 await command('viewer',{action:'sync'},'PERMISSION_DENIED');
 await command('owner',{action:'savePost',postId:'demo',post});
 check(!(await state()).publicPostContent?.demo,'Pending post is not public');
 await command('admin',{action:'moderate',postId:'demo',status:'published'});
 let s=await state();check(s.publicPostContent.demo.audioUrls.length===1,'Private audio excluded');check(!('authorEmail' in s.publicPostContent.demo),'Email excluded');
 await Promise.all([command('viewer',{action:'like',postId:'demo',enabled:true}),command('viewer',{action:'like',postId:'demo',enabled:true}),command('other',{action:'like',postId:'demo',enabled:true})]);
 s=await state();check(s.sermonPosts.demo.likes===2,'Concurrent likes deduplicated');
 await Promise.all([command('viewer',{action:'seen',postId:'demo'}),command('viewer',{action:'seen',postId:'demo'}),command('other',{action:'share',postId:'demo'})]);
 s=await state();check(s.sermonPosts.demo.views===1,'Concurrent views deduplicated');check(s.sermonPosts.demo.shares===1,'Share counted');
 await command('viewer',{action:'follow',targetUid:'owner',enabled:true});
 await command('owner',{action:'savePost',postId:'demo',post:{...post,audience:'followers'}});
 await command('admin',{action:'moderate',postId:'demo',status:'published'});
 s=await state();check(!s.publicPostContent?.demo,'Public projection revoked');check(!!s.userPostContent.viewer.demo,'Follower projection present');check(!s.userPostContent?.other?.demo,'Unrelated user excluded');
 await command('other',{action:'seen',postId:'demo'},'PERMISSION_DENIED');
 await command('viewer',{action:'follow',targetUid:'owner',enabled:false});
 check(!(await state()).userPostContent?.viewer?.demo,'Unfollow revokes private projection');
 await command('owner',{action:'savePost',postId:'demo',post:{...post,audience:'selected',audienceUsers:['other']}});
 await command('admin',{action:'moderate',postId:'demo',status:'published'});
 check(!!(await state()).userPostContent?.other?.demo,'Selected audience receives projection');
 await command('admin',{action:'moderateUser',targetUid:'other',blocked:true});
 check(!(await state()).userPostContent?.other,'Block revokes access');
 await command('other',{action:'like',postId:'demo',enabled:true},'PERMISSION_DENIED');
 await command('owner',{action:'trash',postId:'demo'});
 check((await state()).userPostContent.owner.demo.deleted===true,'Trash metadata retained');
 await command('owner',{action:'requestRestore',postId:'demo'});
 check((await state()).userPostContent.owner.demo.restoreRequested===true,'Restore request retained');
 await command('admin',{action:'purge',postId:'demo'});
 s=await state();check(!s.sermonPosts?.demo&&!s.userPostContent?.owner?.demo,'Purge removes projections');check(!s.sermonPostLikes?.demo,'Purge removes likes');
 console.log(n+' callable emulator checks passed');
}finally{
 await db.ref('/').set(null);
 await deleteApp(app);
}
