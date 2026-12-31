import { readFile, writeFile, mkdir, cp } from 'node:fs/promises';
import { resolve } from 'node:path';
import { PRIZES } from '../lib/prizes.mjs';
import { RULES_VERSION } from '../lib/rules.mjs';
const root = resolve(import.meta.dirname, '..');
const read = path => readFile(resolve(root, path), 'utf8');
await mkdir(resolve(root, 'dist/server'), { recursive: true });
await mkdir(resolve(root, 'dist/.openai'), { recursive: true });
const html=await read('web/index.html');
const assets = { '/': html, '/join': html, '/draw': html, '/preview': html, '/preview/join': html, '/preview/draw': html, '/style.css': await read('web/style.css'), '/theme.css': await read('web/theme.css'), '/flow.css': await read('web/flow.css'), '/app.js': (await read('web/app.js')).replace('__PRIZE_CATALOG__', JSON.stringify(PRIZES)).replace('__RULES_VERSION__', JSON.stringify(RULES_VERSION)), '/favicon.svg': await read('public/favicon.svg') };
const images = {};
for(const prize of PRIZES){if(prize.image){const bytes=await readFile(resolve(root,'public'+prize.image));images[prize.image]={base64:bytes.toString('base64'),type:prize.image.endsWith('.webp')?'image/webp':prize.image.endsWith('.png')?'image/png':'image/jpeg'};}}
const source = await read('lib/rules.mjs') + '\n' + await read('lib/prizes.mjs') + '\n' + (await read('lib/kuji.mjs')).replace(/^import .*;\n/gm, '');
const worker = `\nconst ASSETS=${JSON.stringify(assets)};\nconst IMAGES=${JSON.stringify(images)};
export default {async fetch(request,env){const path=new URL(request.url).pathname.replace(/\\/$/,'')||'/';
try{
 if(path.startsWith('/api/')){
  if(!env.DB)return json({error:'경품 정보를 준비 중입니다. 잠시 후 다시 시도해 주세요.',code:'RETRY'},503);
  const db=typeof env.DB.withSession==='function'?env.DB.withSession('first-primary'):env.DB;
  const resetting=await applyRequestedTestReset(db,env.KUJI_TEST_RESET);
  if(resetting&&path==='/api/draw')return json({error:'테스트 기록을 초기화하는 중입니다. 잠시 후 새로고침해 주세요.',code:'RETRY'},503);
  if(path==='/api/state'&&request.method==='GET')return json(await getState(db));
  if(path==='/api/draw'&&request.method==='POST')return await draw(request,db);
  if(path==='/api/result'&&request.method==='GET')return await getResult(db,new URL(request.url).searchParams.get('id')??'');
  return json({error:'요청 경로를 확인해 주세요.'},404);
 }
 if(request.method!=='GET'&&request.method!=='HEAD')return new Response('Method not allowed',{status:405,headers:{Allow:'GET, HEAD'}});
 if(Object.hasOwn(IMAGES,path)){const image=IMAGES[path];return new Response(request.method==='HEAD'?null:Uint8Array.from(atob(image.base64),c=>c.charCodeAt(0)),{headers:{'Content-Type':image.type,'Cache-Control':'public, max-age=3600','X-Content-Type-Options':'nosniff'}});}
 if(!(path in ASSETS))return new Response('페이지를 찾을 수 없습니다.',{status:404});
 const type=path.endsWith('.css')?'text/css':path.endsWith('.js')?'application/javascript':path.endsWith('.svg')?'image/svg+xml':'text/html';
 return new Response(request.method==='HEAD'?null:ASSETS[path],{headers:{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin','Content-Security-Policy':\"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'self'\"}});
}catch(error){console.error('Kuji request failed',error instanceof Error?error.message:'unknown');return json({error:'일시적으로 연결할 수 없습니다. 같은 정보로 다시 시도해 주세요.',code:'RETRY'},503);}}};`;
await writeFile(resolve(root, 'dist/server/index.js'), source + worker);
await cp(resolve(root, '.openai/hosting.json'), resolve(root, 'dist/.openai/hosting.json'));
await cp(resolve(root, 'drizzle'), resolve(root, 'dist/.openai/drizzle'), { recursive: true });
console.log('Built: dependency-free Worker, 6 prize categories, 20 rewards, shared D1 database.');
