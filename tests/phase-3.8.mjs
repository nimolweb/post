import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('../index.html', import.meta.url),'utf8');
const rules=JSON.parse(readFileSync(new URL('../firebase/database.rules.json',import.meta.url),'utf8')).rules;
assert.match(html, /"projectId": "posts-pro"/);
assert.doesNotMatch(html,/thythet-podcast|thythet\.com|thythet455@gmail\.com/i);
assert.match(html,/const USE_FIREBASE = false/);
assert.ok(html.includes("connect-src 'none'"));
assert.equal(rules['.read'],false);
assert.equal(rules['.write'],false);
for(const script of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){
  if(!/\bsrc=/.test(script[1])) new Function(script[2]);
}
const source=html.slice(html.indexOf('    function protectedFeedPaths('),html.indexOf('    function limitedPostsQuery('));
const harness=new Function('isVerifiedAdmin','initialUser','blocked','data',`
let currentUser=initialUser;let accountViewGeneration=0;const isBlockedUser=()=>blocked;const db={};
const reads=[];const listeners=new Map();
const fb={dbRef:(_,p)=>p,get:async p=>{reads.push(p);return {val:()=>data[p]}},onValue:(p,cb)=>{listeners.set(p,cb);return ()=>listeners.delete(p)}};
${source}
return {readProtectedFeed,watchProtectedFeed,reads,listeners,setUser:u=>{accountViewGeneration++;currentUser=u;}};
`);
const admin='thythetopen@gmail.com';
const verify=u=>!!u&&u.emailVerified===true&&u.email===admin;
const user={uid:'u1',email:'viewer@example.invalid',emailVerified:true};
for(const [account,blocked,expected] of [
  [null,false,['publicPostContent']],
  [user,false,['publicPostContent','userPostContent/u1']],
  [{...user,emailVerified:false},false,[]],
  [user,true,[]],
  [{uid:'a',email:admin,emailVerified:true},false,['sermonPosts']],
  [{uid:'a',email:admin,emailVerified:false},false,[]]
]){
  const h=harness(verify,account,blocked,{});await h.readProtectedFeed();assert.deepEqual(h.reads,expected);
}
const h=harness(verify,user,false,{'publicPostContent':{p:{title:'Public'}},'userPostContent/u1':{q:{title:'Private'}}});
assert.deepEqual(Object.keys(await h.readProtectedFeed()).sort(),['p','q']);
let count=0;const stop=h.watchProtectedFeed(()=>count++,()=>{});
h.listeners.get('publicPostContent')({val:()=>({p:1})});assert.equal(count,0);
h.listeners.get('userPostContent/u1')({val:()=>({q:2})});assert.equal(count,1);
h.setUser({...user,uid:'u2'});h.listeners.get('userPostContent/u1')({val:()=>({q:3})});assert.equal(count,1);
stop();assert.equal(h.listeners.size,0);
console.log('Static isolation and mocked feed tests passed. No cloud services contacted.');
