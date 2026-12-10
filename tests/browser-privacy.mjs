import assert from 'node:assert/strict';
import {readFileSync,existsSync,statSync} from 'node:fs';
import {resolve,extname} from 'node:path';
import {chromium,firefox} from 'playwright';
const html=readFileSync('index.html','utf8');
assert.match(html,/const USE_FIREBASE = false/);
assert.ok(html.includes("connect-src 'none'"));
const hook=String.raw`
window.__postsTest = {
 session(uid,role="viewer"){
  const user=uid?{uid,email:uid+"@example.invalid",emailVerified:true,displayName:uid,photoURL:""}:null;
  resetAccountView(user);
  if(user)currentProfile={uid,role,status:role==="viewer"?"viewer":"approved",blocked:false,isPro:false};
  renderAuthGate();updateAuthUI();renderRoleUI();
 },
 setFeed(records){applyPostsSnapshot(records,true);},
 getPosts(){return firebasePosts.map(p=>p.id);},
 getPaths(){return protectedFeedPaths();},
 block(){currentProfile.blocked=true;applyBlockedUserUI();},
 storageSet(key,value){postLocalStorage.setItem(key,value);},
 storageGet(key){return postLocalStorage.getItem(key);},
 counters(){return {render:feedRenderPosts.length,seen:Object.keys(postSeenUsers).length};},
 startWatch(){
  const listeners=new Map();
  fb={dbRef:(_,path)=>path,onValue:(path,cb,err)=>{listeners.set(path,{cb,err});return ()=>{};}};
  const stop=watchProtectedFeed(snap=>applyPostsSnapshot(snap.val(),true),()=>{firebasePosts=[];renderPosts([]);});
  return {listeners,stop};
 },
 openEdit(id){setComposerMode(firebasePosts.find(p=>p.id===id));},
 setDark(on){setDarkMode(on);},
 storageFixture(rows){currentProfile.cloudinaryStorages=rows;renderCloudinarySettings();renderCloudinaryStorageSelect();},
 storageChoice(){return activeCloudinarySettings();},
};
`;
const end=html.lastIndexOf('</script>');
const fixture=html.slice(0,end)+hook+html.slice(end);
const mime={'.html':'text/html','.svg':'image/svg+xml','.js':'text/javascript','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2'};
const root=process.cwd();
const image='https://posts.test/assets/site-icon.svg';
const post=(author,title,audience='public')=>({authorUid:author,authorName:author,authorPhoto:image,title,caption:'Local test only',images:[image],hdImages:[true],audioUrls:[],audioPublic:[],audience,status:'published',likes:7,views:13,shares:2,createdAt:1000});
let checks=0;
function check(x,msg){assert.ok(x,msg);checks++;}
for(const [browserType,opts] of [[chromium,{viewport:{width:1440,height:900}}],[chromium,{viewport:{width:390,height:844},isMobile:true,hasTouch:true}],[firefox,{viewport:{width:1280,height:800}}]]){
 const browser=await browserType.launch({headless:true});
 const context=await browser.newContext({...opts,serviceWorkers:'block'});
 const errors=[],blockedExternal=[],localMissing=[];
 const page=await context.newPage();
 page.on('pageerror',e=>errors.push(e.message));
 await context.route('**/*',async route=>{
  const u=new URL(route.request().url());
  if(u.hostname!=='posts.test'||u.protocol!=='https:'){blockedExternal.push(u.hostname);return route.abort();}
  if(u.pathname==='/'){return route.fulfill({contentType:'text/html',body:html});}
  if(u.pathname==='/fixture'){return route.fulfill({contentType:'text/html',body:fixture});}
  const path=resolve(root,'.'+decodeURIComponent(u.pathname));
  if(!path.startsWith(root+'/')||!existsSync(path)||!statSync(path).isFile()){localMissing.push(u.pathname);return route.fulfill({status:404,body:'Not found'});}
  return route.fulfill({path,contentType:mime[extname(path)]||'application/octet-stream'});
 });
 try{
  await page.goto('https://posts.test/',{waitUntil:'load'});
  await page.waitForFunction(()=>document.querySelector('#gateLoginBtn').disabled);
  check((await page.locator('#authCopy').textContent()).includes('cloud services are disabled'),'Release gate visible');
  check(await page.locator('#gateLoginBtn').isDisabled(),'Live login disabled');
  check(errors.length===0,'Original page runtime errors: '+errors.join(';'));
  await page.goto('https://posts.test/fixture',{waitUntil:'load'});
  await page.waitForFunction(()=>!!window.__postsTest);
  await page.evaluate(()=>window.__postsTest.session('alice','content_creator'));
  await page.evaluate(()=>window.__postsTest.storageFixture([{cloudName:'alice-cloud',uploadPreset:'alice-preset',folder:'church'},{cloudName:'alice-second',uploadPreset:'second-preset',folder:'sermons'}]));
  check(await page.locator('#cloudinaryStorageSelect option').count()===2,'Two personal storage choices');
  await page.locator('#cloudinaryStorageSelect').evaluate(el=>{el.value='1';el.dispatchEvent(new Event('change'));});
  check((await page.evaluate(()=>window.__postsTest.storageChoice())).cloudName==='alice-second','Selected second storage');
  await page.locator('#addCloudinaryStorageBtn').evaluate(el=>el.click());
  check(await page.locator('.cloudinary-storage-card').count()===3,'Add blank storage row retained');
  check(await page.locator('#cloudinaryStorageSelect option').count()===2,'Blank row excluded from upload choices');
  const publicPost=post('alice','Public demo');
  const secret=post('alice','Secret owner-only demo','only_me');
  await page.evaluate(({publicPost,secret})=>window.__postsTest.setFeed({pub:publicPost,secret}),{publicPost,secret});
  check(await page.locator('.post[data-post-id="pub"]').count()===1,'Public post rendered');
  check(await page.locator('.post[data-post-id="secret"]').count()===1,'Owner private post rendered');
  await page.evaluate(()=>window.__postsTest.openEdit('secret'));
  check(await page.locator('#titleInput').inputValue()==='Secret owner-only demo','Existing composer editing retained');
  await page.evaluate(()=>window.__postsTest.storageSet('sermonComposerDraft','alice private draft'));
  await page.evaluate(()=>{window.__oldWatch=window.__postsTest.startWatch();const {listeners}=window.__oldWatch;listeners.get('publicPostContent').cb({val:()=>({})});listeners.get('userPostContent/alice').cb({val:()=>({})});});
  await page.evaluate(()=>window.__postsTest.session('bob'));
  check(await page.locator('#feed .post[data-post-id]').count()===0,'Previous feed removed immediately');
  check(await page.locator('#titleInput').inputValue()==='','Private composer cleared');
  check((await page.evaluate(()=>window.__postsTest.storageChoice())).cloudName==='','Previous storage not available to next account');
  check(await page.evaluate(()=>window.__postsTest.storageGet('sermonComposerDraft'))===null,'Drafts scoped by account');
  await page.evaluate(({secret})=>{const w=window.__oldWatch;w.listeners.get('userPostContent/alice').cb({val:()=>({secret})});w.listeners.get('publicPostContent').cb({val:()=>({})});},{secret});
  check(await page.locator('.post[data-post-id="secret"]').count()===0,'Stale account callback rejected');
  check((await page.evaluate(()=>window.__postsTest.getPaths())).join(',')==='publicPostContent,userPostContent/bob','New account read paths');
  const selected=post('alice','Selected demo','selected');
  await page.evaluate(({publicPost,selected})=>window.__postsTest.setFeed({pub:publicPost,sel:selected}),{publicPost,selected});
  // The actual production gate is false; selected audience is rendered in
  // development only via the authorized owner fixture below.
  await page.evaluate(()=>window.__postsTest.session('alice','content_creator'));
  await page.evaluate(({publicPost,secret})=>window.__postsTest.setFeed({pub:publicPost,secret}),{publicPost,secret});
  check(await page.evaluate(()=>window.__postsTest.storageGet('sermonComposerDraft'))==='alice private draft','Correct account draft retained');
  await page.evaluate(({secret})=>{const w=window.__oldWatch;w.listeners.get('userPostContent/alice').cb({val:()=>({stale:secret})});w.listeners.get('publicPostContent').cb({val:()=>({})});},{secret});
  check(await page.locator('#feed .post[data-post-id="stale"]').count()===0,'Same-account re-login rejects prior session callback');
  await page.evaluate(({publicPost})=>window.__postsTest.setFeed({pub:publicPost}),{publicPost});
  check(await page.locator('.post[data-post-id="secret"]').count()===0,'Revoked feed record removed');
  await page.evaluate(()=>window.__postsTest.setDark(true));
  check(await page.locator('body').evaluate(e=>e.classList.contains('dark-mode')||document.documentElement.classList.contains('dark-mode'))||await page.locator('#darkModeToggle').getAttribute('aria-pressed')==='true','Dark mode works');
  await page.evaluate(()=>window.__postsTest.block());
  check(await page.locator('#feed .post[data-post-id]').count()===0,'Blocked account loses rendered feed');
  check((await page.evaluate(()=>window.__postsTest.getPaths())).length===0,'Blocked account has no private reads');
  check((await page.evaluate(()=>window.__postsTest.counters())).render===0,'Blocked account render cache cleared');
  await page.evaluate(()=>window.__postsTest.session(null));
  check(await page.locator('#feed .post[data-post-id]').count()===0,'Logout clears feed');
  check(await page.locator('#authGate').isVisible(),'Guest auth gate restored');
  check(errors.length===0,'Browser runtime errors: '+errors.join(';'));
  check(!blockedExternal.some(h=>/firebase|cloudfunctions|cloudinary|thythet/i.test(h)),'No live service request');
  check(localMissing.length===0,'Missing local assets: '+[...new Set(localMissing)].join(','));
  console.log(browserType.name(),opts.viewport.width,'passed; missing local assets:',[...new Set(localMissing)].join(',')||'none');
 }finally{await browser.close();}
}
console.log(checks+' isolated browser checks passed');
