import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { draw, getState, getResult, applyRequestedTestReset } from '../lib/kuji.mjs';
import worker from '../dist/server/index.js';
import { PRIZES } from '../lib/prizes.mjs';
import { RULES_VERSION } from '../lib/rules.mjs';
function database() {
  const sqlite=new DatabaseSync(':memory:');
  for(const file of readdirSync(new URL('../drizzle/',import.meta.url)).filter(f=>f.endsWith('.sql')).sort())sqlite.exec(readFileSync(new URL(`../drizzle/${file}`,import.meta.url),'utf8'));
  return {prepare(sql){const statement=sqlite.prepare(sql);let values=[];const bound={bind(...args){values=args;return bound;},async first(){return statement.get(...values)??null;},async all(){return {results:statement.all(...values)};}};return bound;}};
}
const request=(name,envelope,requestId=crypto.randomUUID(),origin='https://kuji.test',acceptedRules=RULES_VERSION)=>new Request('https://kuji.test/api/draw',{method:'POST',headers:{'Content-Type':'application/json',Origin:origin},body:JSON.stringify({name,envelope,requestId,acceptedRules})});
test('simultaneous draws allocate exactly 20 rewards with the specified quantities',async()=>{
 const db=database();const replies=await Promise.all(Array.from({length:20},(_,i)=>draw(request(`친구${i}`,i+1),db)));
 assert.ok(replies.every(r=>r.status===201));const state=await getState(db);
 assert.equal(state.remaining,0);assert.equal(state.winners.length,20);assert.equal(new Set(state.winners.map(w=>w.envelope)).size,20);
 assert.deepEqual(Object.fromEntries(state.prizes.map(p=>[p.grade,state.winners.filter(w=>w.grade===p.grade).length])),{A:1,B:1,C:2,D:3,E:5,F:8});
 assert.equal((await draw(request('초과',1),db)).status,409);
 assert.ok(!JSON.stringify(state).includes('request_id'));assert.ok(!JSON.stringify(state).includes('reward_slot'));
});
test('forty contenders for one envelope result in exactly one draw',async()=>{
 const db=database();const results=await Promise.all(Array.from({length:40},(_,i)=>draw(request(`사람${i}`,7),db)));
 assert.equal(results.filter(r=>r.status===201).length,1);assert.equal((await getState(db)).remaining,19);
 assert.ok(results.every(r=>r.status===201||r.status===409));
});
test('duplicate names are normalized and cannot take multiple prizes',async()=>{
 const db=database();const results=await Promise.all([draw(request('다 솜',1),db),draw(request(' 다솜 ',2),db)]);
 assert.deepEqual(results.map(r=>r.status).sort(),[201,409]);assert.equal((await getState(db)).remaining,19);
 const db2=database();assert.equal((await draw(request('Ｄａｙａ',1),db2)).status,201);assert.equal((await draw(request('daya',2),db2)).status,409);
});
test('retries recover the original result without consuming another reward',async()=>{
 const db=database(),id=crypto.randomUUID();const results=await Promise.all(Array.from({length:12},()=>draw(request('다솜',3,id),db)));
 const data=await Promise.all(results.map(r=>r.json()));assert.ok(data.every(d=>d.winner.grade===data[0].winner.grade&&d.winner.envelope===3));
 assert.equal((await getState(db)).winners.length,1);
 const replay=await draw(request('이름변경',4,id),db);assert.equal((await replay.json()).winner.name,'다솜');assert.equal((await getState(db)).remaining,19);
 assert.equal((await getResult(db,id)).status,200);
});
test('last-prize retries remain recoverable after inventory reaches zero',async()=>{
 const db=database();let lastId;
 for(let i=1;i<=20;i++){const id=crypto.randomUUID();if(i===20)lastId=id;assert.equal((await draw(request(`참가${i}`,i,id),db)).status,201);}
 const response=await draw(request('참가20',20,lastId),db);assert.equal(response.status,200);assert.equal((await response.json()).replay,true);assert.equal((await getState(db)).remaining,0);
});
test('invalid input and cross-site requests never consume a prize',async()=>{
 const db=database();for(const name of [' ','다\u200b솜','<script>','가'.repeat(17)])assert.equal((await draw(request(name,1),db)).status,400);
 assert.equal((await draw(request('친구',21),db)).status,400);assert.equal((await draw(request('친구',1,crypto.randomUUID(),'https://other.test'),db)).status,403);
 assert.equal((await draw(request('가'.repeat(5000),1),db)).status,413);
 assert.equal((await getState(db)).remaining,20);assert.equal((await getResult(db,'bad')).status,400);
});
test('built Worker serves demo, CSS, JS and real APIs without cross-contaminating inventory',async()=>{
 const DB=database();
 for(const path of ['/','/join','/draw','/preview','/preview/join','/preview/draw','/style.css','/theme.css','/flow.css','/app.js','/favicon.svg']){const r=await worker.fetch(new Request('https://kuji.test'+path),{DB});assert.equal(r.status,200);const text=await r.text();assert.ok(text.length>50);assert.ok(!text.includes('__PRIZE_CATALOG__'));assert.ok(!text.includes('__RULES_VERSION__'));}
 assert.equal((await getState(DB)).remaining,20);
 const post=await worker.fetch(request('통합확인',8),{DB});assert.equal(post.status,201);
 const state=await worker.fetch(new Request('https://kuji.test/api/state'),{DB});assert.equal((await state.json()).remaining,19);
 assert.equal((await worker.fetch(new Request('https://kuji.test/missing'),{DB})).status,404);
 assert.equal((await worker.fetch(new Request('https://kuji.test/api/state'),{})).status,503);
});
test('all six locally hosted product photos are served byte-for-byte with correct content types',async()=>{
 const DB=database();
 for(const prize of PRIZES){assert.ok(prize.image);const response=await worker.fetch(new Request('https://kuji.test'+prize.image),{DB});assert.equal(response.status,200);assert.equal(response.headers.get('Content-Type'),'image/webp');assert.deepEqual(Buffer.from(await response.arrayBuffer()),readFileSync(new URL('../public'+prize.image,import.meta.url)));}
 assert.equal((await getState(DB)).remaining,20);
});
test('authorized test reset deletes only the selected old requests and pauses draws while active',async()=>{
 const DB=database(),first=crypto.randomUUID(),second=crypto.randomUUID();
 await draw(request('테스트첫째',1,first),DB);await draw(request('둘째',2,second),DB);
 const config=JSON.stringify({requestIds:[first],expiresAt:Date.now()+60000});
 assert.equal(await applyRequestedTestReset(DB,config),true);
 assert.equal((await getResult(DB,first)).status,404);assert.equal((await getResult(DB,second)).status,200);
 assert.equal((await getState(DB)).remaining,19);
 const paused=await worker.fetch(request('테스트첫째',1),{DB,KUJI_TEST_RESET:config});assert.equal(paused.status,503);
 const next=await worker.fetch(request('테스트첫째',1),{DB});assert.equal(next.status,201);
 await applyRequestedTestReset(DB,config);assert.equal((await getState(DB)).remaining,18);
 assert.equal(await applyRequestedTestReset(DB,JSON.stringify({requestIds:[second],expiresAt:Date.now()-1})),false);
 assert.equal((await getResult(DB,second)).status,200);
});
test('new draws require current participation agreement, while existing results remain recoverable',async()=>{
 const DB=database(),id=crypto.randomUUID();
 for(const acceptedRules of [null,false,'old-rules']){const response=await draw(request('약속친구',1,id,'https://kuji.test',acceptedRules),DB);assert.equal(response.status,403);assert.equal((await response.json()).code,'AGREEMENT_REQUIRED');}
 assert.equal((await getState(DB)).remaining,20);
 assert.equal((await draw(request('약속친구',1,id),DB)).status,201);
 const replay=await draw(request('약속친구',1,id,'https://kuji.test',null),DB);assert.equal(replay.status,200);assert.equal((await replay.json()).replay,true);
 assert.equal((await getState(DB)).remaining,19);
});
