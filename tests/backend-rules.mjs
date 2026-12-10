import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing';
import {ref,get,set,update} from 'firebase/database';
import {readFileSync} from 'node:fs';
const projectId='demo-posts-pro';
if(process.env.FIREBASE_DATABASE_EMULATOR_HOST!=='127.0.0.1:9000') throw Error('Local emulator required');
const env=await initializeTestEnvironment({projectId,database:{host:'127.0.0.1',port:9000,rules:readFileSync('firebase/database.backend-candidate.rules.json','utf8')}});
const account=(uid,email)=>({uid,email,role:'viewer',status:'viewer',blocked:false,isPro:false});
try{
 await env.withSecurityRulesDisabled(async ctx=>set(ref(ctx.database()),{sermonUsers:{a:account('a','a@example.invalid'),b:account('b','b@example.invalid'),c:{...account('c','c@example.invalid'),blocked:true}},sermonPosts:{private:{authorUid:'b',status:'published',audience:'only_me'}},publicPostContent:{public:{title:'Public'}},userPostContent:{b:{private:{title:'Private'}}},userSocialState:{a:{following:{b:true}}},sermonNotifications:{a:{n:{read:false,type:'like'}}}}));
 const guest=env.unauthenticatedContext().database();
 const a=env.authenticatedContext('a',{email:'a@example.invalid',email_verified:true}).database();
 const b=env.authenticatedContext('b',{email:'b@example.invalid',email_verified:true}).database();
 const blocked=env.authenticatedContext('c',{email:'c@example.invalid',email_verified:true}).database();
 const unverified=env.authenticatedContext('a',{email:'a@example.invalid',email_verified:false}).database();
 const admin=env.authenticatedContext('admin',{email:'thythetopen@gmail.com',email_verified:true}).database();
 let n=0;const ok=async promise=>{await assertSucceeds(promise);n++};const no=async promise=>{await assertFails(promise);n++};
 await ok(get(ref(guest,'publicPostContent')));await no(get(ref(guest,'sermonUsers')));await no(set(ref(guest,'publicPostContent/x'),true));
 await no(get(ref(a,'sermonPosts')));await no(get(ref(a,'sermonPosts/private')));await ok(get(ref(b,'sermonPosts/private')));
 await no(get(ref(a,'userPostContent/b')));await ok(get(ref(b,'userPostContent/b')));await no(get(ref(blocked,'userPostContent/c')));await no(get(ref(unverified,'userSocialState/a')));
 await ok(get(ref(a,'userSocialState/a')));await no(get(ref(b,'userSocialState/a')));
 await no(update(ref(a,'sermonUsers/a'),{isPro:true}));await no(update(ref(a,'sermonUsers/a'),{role:'admin'}));await no(update(ref(admin,'sermonUsers/a'),{blocked:true}));
 await no(set(ref(a,'sermonFollows/b/a'),{uid:'a'}));await no(set(ref(a,'sermonPostLikes/private/a'),true));await no(set(ref(a,'shareCounts/private'),999));await no(set(ref(admin,'publicPostContent/private'),{title:'leak'}));
 await no(set(ref(admin,'sermonPosts/private/status'),'pending'));await no(set(ref(a,'sermonNotifications/b/fake'),{type:'like'}));await ok(set(ref(a,'sermonNotifications/a/n/read'),true));
 await no(set(ref(a,'sermonNotifications/a/n/type'),'forged'));await ok(set(ref(a,'sermonNotifications/a/n'),null));await no(get(ref(a,'backendRate')));
 console.log(n+' emulator authorization cases passed');
}finally{await env.cleanup();}
