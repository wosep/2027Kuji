import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import worker from '../dist/server/index.js';
const root = resolve(import.meta.dirname, '..');
const scratch = resolve(root, '.local'); mkdirSync(scratch, { recursive: true });
const sqlite = new DatabaseSync(resolve(scratch, 'preview.sqlite'));
if (!sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='draws'").get()) {
  for (const file of readdirSync(resolve(root, 'drizzle')).filter(f => f.endsWith('.sql')).sort()) sqlite.exec(readFileSync(resolve(root, 'drizzle', file), 'utf8'));
}
const DB = { prepare(sql) { const statement = sqlite.prepare(sql); let values = []; const bound = { bind(...args) { values = args; return bound; }, async first() { return statement.get(...values) ?? null; }, async all() { return { results: statement.all(...values) }; } }; return bound; } };
const portFlag=process.argv.indexOf('--port');
const port = Number(portFlag>=0?process.argv[portFlag+1]:(process.env.PORT || 4173));
const host=process.env.SITES_MANAGED_LINUX_CONTAINER==='1'?'0.0.0.0':'127.0.0.1';
const server = http.createServer(async (req, res) => {
 try {
  if(req.url==='/__qa/mobile'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end('<!doctype html><html><head><title>Mobile QA — 390px</title><style>body{margin:0;background:#dedbd7;display:grid;place-items:center;min-height:100vh}iframe{width:390px;height:844px;border:8px solid #40352f;border-radius:28px;background:white;box-sizing:content-box}</style></head><body><iframe title="390px 모바일 미리보기" src="/preview"></iframe></body></html>');return;}
  const chunks=[];let size=0;for await (const chunk of req) { size+=chunk.length;if(size>8192){res.writeHead(413);res.end('Too large');return;}chunks.push(chunk); }
  const request=new Request(`http://${req.headers.host}${req.url}`,{method:req.method,headers:req.headers,...(!['GET','HEAD'].includes(req.method)?{body:Buffer.concat(chunks)}:{})});
  const response=await worker.fetch(request,{DB});res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
 }catch{res.writeHead(500);res.end('Local preview error');}
});
server.listen(port,host,()=>console.log(`Local: http://localhost:${port}\nSafe preview: /preview`));
