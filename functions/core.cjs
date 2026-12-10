'use strict';
// Pure transaction reducer: no network or service credentials.
const ADMIN='thythetopen@gmail.com';
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o||{},k);
const obj=x=>x&&typeof x==='object'&&!Array.isArray(x)?x:{};
const key=x=>{if(typeof x!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(x)||['__proto__','constructor','prototype','__appSettings'].includes(x)) fail('invalid-argument','Invalid identifier');return x;};
function fail(code,message){throw Object.assign(new Error(message),{code});}
const text=(x,max)=>typeof x==='string'?x.slice(0,max):'';
const admin=a=>a?.token?.email_verified===true&&a.token.email===ADMIN;
function actor(root,a){
 if(!a?.uid||a.token?.email_verified!==true) fail('unauthenticated','Verified sign-in required');
 const uid=key(a.uid),u=obj(root.sermonUsers?.[uid]);
 if(u.blocked===true||(!admin(a)&&u.email!==a.token.email)) fail('permission-denied','Account not available');
 return {uid,email:a.token.email,name:text(u.name||a.token.name,160),photo:text(u.photo,2048),admin:admin(a),profile:u};
}
function visible(root,p,uid){
 if(!p||p.deleted===true||p.blockedByAdmin===true||root.sermonUsers?.[p.authorUid]?.blocked===true)return false;
 if(uid&&uid===p.authorUid)return true;
 if(p.status!=='published')return false;
 if(p.audience==='public')return true;
 if(!uid||!root.sermonUsers?.[uid]||root.sermonUsers[uid].blocked===true)return false;
 const follower=own(root.sermonFollows?.[p.authorUid],uid), following=own(root.sermonFollows?.[uid],p.authorUid);
 return p.audience==='followers'?follower:p.audience==='following'?following:p.audience==='followers_following'?(follower||following):p.audience==='selected'?p.audienceUidMap?.[uid]===true:false;
}
const fields=['authorUid','authorName','authorPhoto','images','hdImages','hdUpload','audioUrl','audioUrls','audioPublic','title','caption','audience','likes','views','shares','createdAt','updatedAt','status','shareToken'];
function projection(p,owner=false){
 const out={};for(const k of fields)if(own(p,k))out[k]=p[k];
 if(!owner){const urls=(Array.isArray(p.audioUrls)?p.audioUrls:[]).filter((_,i)=>Array.isArray(p.audioPublic)?p.audioPublic[i]===true:p.audioPublic===true);out.audioUrls=urls;out.audioUrl=urls[0]||'';out.audioPublic=urls.map(()=>true);}
 if(owner)for(const k of ['authorEmail','audienceUsers','deletedAt','deletedBy','deletedByName','restoreRequested','restoreRequestedAt','restoreRequestedBy','restoreRequestedByName','restoredAt','restoredBy','restoreRejectedAt','restoreRejectedBy','approvedAt','approvedBy'])if(own(p,k))out[k]=p[k];
 return out;
}
function rebuild(root){
 const pub={},pi={},users={},ui={},social={};
 const ids=Object.keys(obj(root.sermonUsers));
 const posts=Object.entries(obj(root.sermonPosts)).filter(([id])=>id!=='__appSettings');
 if(ids.length>500||posts.length>2000||ids.length*posts.length>100000) fail('resource-exhausted','Development projection capacity exceeded');
 for(const uid of ids){const u=root.sermonUsers[uid];if(u.blocked!==true)social[uid]={following:{},followers:{},liked:{},seen:{}};}
 for(const [target,edges] of Object.entries(obj(root.sermonFollows)))for(const follower of Object.keys(obj(edges))){
  if(social[target]&&social[follower]){social[target].followers[follower]=true;social[follower].following[target]=true;}
 }
 for(const [id,p] of posts){
  p.likes=Object.keys(obj(root.sermonPostLikes?.[id])).length;
  p.views=Object.keys(obj(root.sermonPostSeen?.[id])).length;
  p.shares=Object.keys(obj(root.postShareReceipts?.[id])).length;
  for(const uid of Object.keys(obj(root.sermonPostLikes?.[id])))if(social[uid]&&visible(root,p,uid))social[uid].liked[id]=true;
  for(const uid of Object.keys(obj(root.sermonPostSeen?.[id])))if(social[uid]&&visible(root,p,uid))social[uid].seen[id]=true;
  if(visible(root,p,null)){pub[id]=projection(p);pi[id]=true;}
  for(const uid of Object.keys(social)){
   if(uid===p.authorUid){(users[uid]??={})[id]={...projection(p,true),deleted:p.deleted===true,blockedByAdmin:p.blockedByAdmin===true};(ui[uid]??={})[id]=true;}
   else if(p.audience!=='public'&&visible(root,p,uid)){(users[uid]??={})[id]=projection(p);(ui[uid]??={})[id]=true;}
  }
 }
 root.publicPostContent=pub;root.publicPostIndex=pi;root.userPostContent=users;root.userPostIndex=ui;root.userSocialState=social;root.publicFollowerCounts=Object.fromEntries(Object.entries(social).map(([uid,v])=>[uid,Object.keys(v.followers).length]));
 // Remove notifications when their linked post is no longer visible to the recipient.
 for(const [uid,list] of Object.entries(obj(root.sermonNotifications)))for(const [nid,n] of Object.entries(obj(list)))if(n.postId&&!visible(root,root.sermonPosts?.[n.postId],uid))delete list[nid];
 root.shareCounts=Object.fromEntries(posts.map(([id,p])=>[id,p.shares]));
}
function safeUrl(x){if(typeof x!=='string'||x.length>2048)fail('invalid-argument','Invalid media URL');let u;try{u=new URL(x);}catch{fail('invalid-argument','Invalid media URL');}if(u.protocol!=='https:'||u.username||u.password||/(^|\.)thythet\.com$/i.test(u.hostname)||u.href.includes('thythet-podcast'))fail('invalid-argument','Independent HTTPS media required');return u.href;}
function cleanPost(input,root){
 const x=obj(input),aud=x.audience;
 if(!['public','only_me','followers','following','followers_following','selected'].includes(aud))fail('invalid-argument','Invalid audience');
 const array=(v,n)=>{if(!Array.isArray(v)||v.length>n)fail('invalid-argument','Invalid media list');return v.map(safeUrl);};
 const images=array(x.images,30);if(!images.length)fail('invalid-argument','Image required');
 const audioUrls=array(x.audioUrls||[],10);
 const audienceUsers=aud==='selected'?[...new Set((Array.isArray(x.audienceUsers)?x.audienceUsers:[]).map(v=>{if(typeof v!=='string')fail('invalid-argument','Invalid selected viewer');const uid=v.includes('@')?Object.keys(obj(root.sermonUsers)).find(k=>root.sermonUsers[k].email?.toLowerCase()===v.toLowerCase()):v;return key(uid);}))]:[];
 if(audienceUsers.length>100||(aud==='selected'&&!audienceUsers.length))fail('invalid-argument','Invalid selected audience');
 const out={images,hdImages:Array.isArray(x.hdImages)?x.hdImages.slice(0,images.length).map(Boolean):[],hdUpload:x.hdUpload===true,audioUrls,audioUrl:audioUrls[0]||'',audioPublic:audioUrls.map((_,i)=>Array.isArray(x.audioPublic)?x.audioPublic[i]===true:x.audioPublic===true),title:text(x.title,300),caption:text(x.caption,10000),audience:aud,audienceUsers,audienceUidMap:Object.fromEntries(audienceUsers.map(u=>[u,true]))};
 return out;
}
function note(root,to,id,a,type,pid,p,now){
 if(to===a.uid||!root.sermonUsers?.[to]||root.sermonUsers[to].blocked===true)return;
 ((root.sermonNotifications??={})[to]??={})[id]={type,actorUid:a.uid,actorName:a.name,actorPhoto:a.photo,actorEmail:a.email,createdAt:now,read:false,...(pid?{postId:pid,postCaption:text(p?.caption||p?.title,80)}:{})};
}
function unnote(root,to,id){if(root.sermonNotifications?.[to])delete root.sermonNotifications[to][id];}
function removePost(root,id){
 for(const u of Object.values(obj(root.sermonUsers)))if(u?.savedPosts)delete u.savedPosts[id];
 delete root.sermonPosts[id];for(const k of ['sermonPostLikes','sermonPostSeen','postShareReceipts','sermonPostSaves'])if(root[k])delete root[k][id];
 for(const list of Object.values(obj(root.sermonNotifications)))for(const [nid,n] of Object.entries(obj(list)))if(n.postId===id)delete list[nid];
}
function apply(state,auth,input,now=Date.now()){
 const root=structuredClone(obj(state)),a=actor(root,auth),d=obj(input),action=d.action;
 const posts=root.sermonPosts??={};
 // Limit unique mutations per account, including repeated toggles; no anonymous writes.
 const rate=(root.backendRate??={})[a.uid]??={start:now,count:0};
 if(now-rate.start>=60000){rate.start=now;rate.count=0;}
 if(++rate.count>120)fail('resource-exhausted','Too many operations');
 const id=d.postId===undefined?null:key(d.postId),p=id?posts[id]:null;
 const mustPost=()=>{if(!p)fail('not-found','Post not found');};
 const mustOwner=()=>{mustPost();if(!a.admin&&p.authorUid!==a.uid)fail('permission-denied','Post owner required');};
 const mustAdmin=()=>{if(!a.admin)fail('permission-denied','Administrator required');};
 if(action==='savePost'){
  if(!id)fail('invalid-argument','Post ID required');
  if(p)mustOwner();
  if(!a.admin&&!(a.profile.status==='approved'&&(['content_creator','subscriber'].includes(a.profile.role)||a.profile.isPro===true)))fail('permission-denied','Creator approval required');
  if(p?.deleted||p?.blockedByAdmin&&!a.admin)fail('permission-denied','Post unavailable');
  const clean=cleanPost(d.post,root);
  const limit=a.admin||a.profile.isPro===true?30:5;if(clean.images.length>limit)fail('invalid-argument','Image limit exceeded');
  const status=a.admin||a.profile.isPro===true?'published':'pending';
  posts[id]={...(p||{}),...clean,authorUid:p?.authorUid||a.uid,authorEmail:p?.authorEmail||a.email,authorName:p?.authorName||a.name,authorPhoto:p?.authorPhoto||a.photo,createdAt:p?.createdAt||now,updatedAt:now,status,shareToken:p?.shareToken||id};
  if(status==='published'&&p?.status!=='published')for(const follower of Object.keys(obj(root.sermonFollows?.[posts[id].authorUid])))if(visible(root,posts[id],follower))note(root,follower,'post_'+id,a,'new_post',id,posts[id],now);
 }else if(action==='follow'){
  const target=key(d.targetUid);if(target===a.uid||!root.sermonUsers?.[target]||root.sermonUsers[target].blocked===true||typeof d.enabled!=='boolean')fail('invalid-argument','Invalid follow target');
  const edges=((root.sermonFollows??={})[target]??={});
  if(d.enabled){if(!own(edges,a.uid)){edges[a.uid]={uid:a.uid,name:a.name,photo:a.photo,at:now};note(root,target,'follow_'+a.uid,a,'follow',null,null,now);}}else{delete edges[a.uid];unnote(root,target,'follow_'+a.uid);}
 }else if(['like','seen','share'].includes(action)){
  mustPost();if(!visible(root,p,a.uid)||p.status!=='published')fail('permission-denied','Post is not visible');
  const path=action==='like'?'sermonPostLikes':action==='seen'?'sermonPostSeen':'postShareReceipts';
  const records=((root[path]??={})[id]??={});
  if(action==='like'&&typeof d.enabled!=='boolean')fail('invalid-argument','Like state required');
  if(action==='like'&&!d.enabled){delete records[a.uid];unnote(root,p.authorUid,'like_'+id+'_'+a.uid);}
  else if(!own(records,a.uid)){records[a.uid]={uid:a.uid,email:a.email,name:a.name,photo:a.photo,at:now};if(action!=='seen')note(root,p.authorUid,action+'_'+id+'_'+a.uid,a,action,id,p,now);}
 }else if(action==='trash'){mustOwner();p.deleted=true;p.deletedAt=now;p.deletedBy=a.uid;p.deletedByName=a.name;
 }else if(action==='requestRestore'){mustOwner();if(!p.deleted)fail('failed-precondition','Not deleted');p.restoreRequested=true;p.restoreRequestedAt=now;p.restoreRequestedBy=a.uid;p.restoreRequestedByName=a.name;
 }else if(action==='restore'){mustAdmin();mustPost();for(const k of ['deleted','deletedAt','deletedBy','deletedByName','restoreRequested','restoreRequestedAt','restoreRequestedBy','restoreRequestedByName'])delete p[k];p.restoredAt=now;p.restoredBy=a.uid;
 }else if(action==='rejectRestore'){mustAdmin();mustPost();for(const k of ['restoreRequested','restoreRequestedAt','restoreRequestedBy','restoreRequestedByName'])delete p[k];p.restoreRejectedAt=now;p.restoreRejectedBy=a.uid;
 }else if(action==='purge'){mustAdmin();mustPost();removePost(root,id);
 }else if(action==='moderate'){mustAdmin();mustPost();if(!['published','rejected','pending'].includes(d.status))fail('invalid-argument','Invalid status');const was=p.status;p.status=d.status;p.updatedAt=now;if(d.status==='published'){p.approvedAt=now;p.approvedBy=a.uid;if(was!=='published')for(const uid of Object.keys(obj(root.sermonFollows?.[p.authorUid])))if(visible(root,p,uid))note(root,uid,'post_'+id,{uid:p.authorUid,name:p.authorName,email:p.authorEmail,photo:p.authorPhoto},'new_post',id,p,now);}else{delete p.approvedAt;delete p.approvedBy;}
 }else if(action==='blockPost'){mustAdmin();mustPost();if(typeof d.blocked!=='boolean')fail('invalid-argument','Blocked state required');p.blockedByAdmin=d.blocked;
 }else if(action==='moderateUser'){
  mustAdmin();const uid=key(d.targetUid),u=root.sermonUsers?.[uid];if(!u||u.email===ADMIN)fail('permission-denied','Invalid target');
  if(own(d,'blocked')){if(typeof d.blocked!=='boolean')fail('invalid-argument','Invalid blocked state');u.blocked=d.blocked;u.updatedAt=now;if(d.blocked){delete root.sermonPresence?.[uid];delete root.publicProfiles?.[uid];}else{(root.publicProfiles??={})[uid]={uid,name:text(u.name,160),photo:text(u.photo,2048)};}}
  if(own(d,'isPro')){if(typeof d.isPro!=='boolean')fail('invalid-argument','Invalid Pro state');u.isPro=d.isPro;}
  if(own(d,'role')){if(!['viewer','content_creator','subscriber'].includes(d.role)||!['viewer','approved','rejected','requested'].includes(d.status))fail('invalid-argument','Invalid role');u.role=d.role;u.status=d.status;}
  }else if(action==='deleteUser'){
  mustAdmin();const uid=key(d.targetUid),u=root.sermonUsers?.[uid];if(!u||u.email===ADMIN)fail('permission-denied','Invalid target');
  for(const [pid,post] of Object.entries(posts))if(post?.authorUid===uid)removePost(root,pid);
  for(const path of ['sermonPostLikes','sermonPostSeen','postShareReceipts','sermonFollows'])for(const records of Object.values(obj(root[path])))if(records)delete records[uid];
  for(const path of ['sermonUsers','publicProfiles','sermonPresence','sermonAudioStorageBases','sermonFollows','sermonNotifications','backendRate'])if(root[path])delete root[path][uid];
  for(const records of Object.values(obj(root.sermonNotifications)))for(const [nid,n] of Object.entries(obj(records)))if(n.actorUid===uid)delete records[nid];
  for(const user of Object.values(obj(root.sermonUsers)))if(user?.favoriteUsers)delete user.favoriteUsers[uid];
  for(const post of Object.values(posts))if(post?.audienceUidMap?.[uid]){delete post.audienceUidMap[uid];post.audienceUsers=(post.audienceUsers||[]).filter(id=>id!==uid);}
 }else if(action==='syncSelf'){ /* Refresh projections for a newly registered, verified account. */ }
 else if(action==='sync'){mustAdmin();}
 else fail('invalid-argument','Unknown operation');
 rebuild(root);return root;
}
module.exports={apply,visible,rebuild};
