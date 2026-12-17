# A→B→A 예약 경쟁 조건 재현 코드

2026-12-17 독립 검수에서 실행한 코드다. 제품 코드를 변경하지 않으며, 브라우저 검사는 별도 테스트 DB에 회원과 예약 기록을 추가한다. DB 초기화는 하지 않는다. 이 문서는 실행 파일이 아닌 증거 보관용이다.

## 실제 스토어 + 모의 HTTP

```ts
import assert from 'node:assert/strict';
async function main(){
 const storage={getItem:()=>null,setItem:()=>{},removeItem:()=>{}};
 Object.assign(globalThis,{window:{localStorage:storage},document:{cookie:'singit_csrf=test'}});
 let account='A',release!:()=>void;const held=new Promise<void>(r=>release=r);let first=true;
 const server:Record<string,string[]>={A:[],B:[]};const writes:unknown[]=[];
 globalThis.fetch=(async(path:string,init:RequestInit={})=>{
  let data:unknown;
  if(path==='/api/catalog')data={songs:[],covers:[],challenges:[],users:[]};
  else if(path==='/api/me/notifications')data=[];
  else if(path==='/api/me/queue'&&init.method==='PUT'){
   const owner=account;const {songIds,ownerId}=JSON.parse(String(init.body));writes.push({owner,songIds});
   if(first){first=false;await held;}
   if(owner!==ownerId)return Response.json({ok:false,error:{code:'OWNER_MISMATCH',message:'mismatch'}},{status:409});
   server[owner]=songIds;data={songIds};
  }else if(path==='/api/me/queue')data={songIds:server[account]};else throw Error(path);
  return Response.json({ok:true,data});
 }) as typeof fetch;
 const {useStore}=await import('/home/huhjk/inven/project/singit/src/lib/store');
 const wait=(ms:number)=>new Promise(r=>setTimeout(r,ms));
 async function login(id:string){await useStore.getState().setMe(null);account=id;await useStore.getState().setMe({id,name:id,role:'USER'} as never);}
 await login('A');useStore.getState().toggleQueue('old-A');await wait(400);
 await login('B');useStore.getState().toggleQueue('new-B');await wait(400);
 await login('A');useStore.getState().toggleQueue('new-A');await wait(400);
 const before={server:structuredClone(server),screen:useStore.getState().queue,sync:useStore.getState().queueSync.status};
 release();await wait(400);
 const after={server,screen:useStore.getState().queue,sync:useStore.getState().queueSync.status};
 console.log(JSON.stringify({transport:'actual store + mocked HTTP; first A request authenticated before logout and commits later',writes,before,after},null,2));
 assert.deepEqual(after.screen,['new-A']);assert.deepEqual(after.server.A,['old-A']);assert.equal(after.sync,'idle');
 console.log('REPRODUCED: stale A overwrites newer A after A-B-A switching.');
}
main().catch(e=>{console.error(e);process.exitCode=1});

```

## 실제 브라우저 + API

```ts
import {chromium,expect} from '/home/huhjk/inven/project/singit/node_modules/@playwright/test';
import {newUser,loginAs} from '/home/huhjk/inven/project/singit/tests/support/api';
async function main(){const a=await newUser('ABA검수A'),b=await newUser('ABA검수B');await a.api.post('/api/me/queue',{songIds:['s1005']},'PUT');await b.api.post('/api/me/queue',{songIds:['s1008']},'PUT');
 const browser=await chromium.launch();try{const context=await browser.newContext({baseURL:process.env.E2E_BASE_URL,viewport:{width:390,height:844}}),p=await context.newPage();await loginAs(p,a);
 let release!:()=>void;const held=new Promise<void>(r=>release=r);let puts=0;const responses:unknown[]=[];
 p.on('response',async r=>{if(r.url().endsWith('/api/me/queue')&&r.request().method()==='PUT')responses.push({status:r.status(),body:await r.json()})});
 await p.route('**/api/me/queue',async r=>{if(r.request().method()==='PUT'){puts++;if(puts===1)await held;}await r.continue()});
 await p.goto('/songs/s1008');await p.getByRole('button',{name:'예약하기',exact:true}).click();await expect.poll(()=>puts).toBe(1);
 async function switchTo(u:typeof a){await p.getByRole('navigation',{name:'주 메뉴'}).getByRole('link',{name:'MY',exact:true}).click();await p.getByTestId('logout').locator('visible=true').click();await expect(p).toHaveURL(/\/$/);await p.getByRole('link',{name:'로그인',exact:true}).click();await p.getByTestId('auth-email').locator('visible=true').fill(u.email);await p.getByTestId('auth-password').locator('visible=true').fill(u.password);const loaded=p.waitForResponse(r=>r.url().endsWith('/api/me/queue')&&r.request().method()==='GET');await p.getByTestId('auth-submit').locator('visible=true').click();await loaded;await expect(p).toHaveURL(/\/my$/);await p.getByRole('navigation',{name:'주 메뉴'}).getByRole('link',{name:'홈',exact:true}).click();}
 async function reserve(n:number,name:string){await p.getByTestId('song-row-'+n).locator('visible=true').click();await p.getByRole('button',{name:name+' 예약',exact:true}).click();}
 async function currentQueue(){return(await(await context.request.get(process.env.E2E_BASE_URL+'/api/me/queue')).json()).data.songIds;}
 await switchTo(b);await reserve(1007,'첫눈 예보');await expect.poll(currentQueue).toEqual(['s1008','s1007']);
 await switchTo(a);await reserve(1009,'달리는 동화');await expect.poll(currentQueue).toEqual(['s1005','s1009']);
 const before=await currentQueue();release();await expect.poll(currentQueue).toEqual(['s1005','s1008']);await p.waitForTimeout(500);await p.getByTestId('open-queue').locator('visible=true').click();
 const text=await p.getByTestId('queue-sheet').locator('visible=true').innerText();const errors=await p.getByTestId('queue-sync-dock').locator('visible=true').count();await p.screenshot({path:'/home/huhjk/inven/project/singit/docs/audit/phase2-verification-recheck/aba-after-390.png'});
 console.log(JSON.stringify({before,after:await currentQueue(),queueSheet:text,saveErrorVisible:errors,puts,responses},null,2));await expect(p.getByTestId('queue-sheet').locator('visible=true')).toContainText('달리는 동화');console.log('REPRODUCED in Chromium and PostgreSQL: screen shows new song; server reverted to old song.');
 }finally{await browser.close();await a.api.ctx.dispose();await b.api.ctx.dispose();}}
main().catch(e=>{console.error(e.message.split('Call log:')[0]);process.exitCode=1});

```

## 별도 검사 서버 실행 및 정리

```js
const {spawn}=require('child_process'),fs=require('fs');const root='/home/huhjk/inven/project/singit';process.chdir(root);process.loadEnvFile('.env');const u=new URL(process.env.TEST_DATABASE_URL);u.pathname='/singit_p2fix_test';const base='http://127.0.0.1:3702';const env={...process.env,TEST_DATABASE_URL:u.toString(),DATABASE_URL:u.toString(),TEST_STORAGE_DIR:'./var/uploads-p2fix-test',STORAGE_LOCAL_DIR:'./var/uploads-p2fix-test',SINGIT_DIST_DIR:'.next-test',E2E_BASE_URL:base,SINGIT_DEMO_MODE:'true',COOKIE_SECURE:'false',RATE_LIMIT_SCALE:'20',LOG_LEVEL:'error'};
const file=fs.openSync('docs/audit/phase2-verification-recheck/aba-server.log','w');const server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-p','3702','-H','127.0.0.1'],{env,stdio:['ignore',file,file]});
(async()=>{try{let ready=false;for(let i=0;i<80;i++){try{const r=await fetch(base+'/api/health');if(r.ok){console.log('HEALTH',await r.text());ready=true;break}}catch{}await new Promise(r=>setTimeout(r,100))}if(!ready)throw Error('audit server unavailable');const log=fs.openSync('docs/audit/phase2-verification-recheck/aba-browser.log','w');const test=spawn(process.execPath,['node_modules/tsx/dist/cli.mjs','/tmp/singit-aba-browser.ts'],{env,stdio:['ignore',log,log]});const code=await new Promise(r=>test.on('exit',r));console.log('targeted exit',code);process.exitCode=code||0;}catch(e){console.error(e.message);process.exitCode=1}finally{server.kill('SIGTERM')}})();

```

