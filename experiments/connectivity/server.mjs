import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root=path.dirname(fileURLToPath(import.meta.url));
const rooms=new Map();
function room(id){if(!/^[a-zA-Z0-9_-]{1,80}$/.test(id))throw Error('bad room');if(!rooms.has(id))rooms.set(id,{offer:null,answer:null,results:{}});return rooms.get(id);}
function json(res,status,data){res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(data));}
async function body(req){let b='';for await(const c of req){b+=c;if(b.length>2_000_000)throw Error('body too large');}return JSON.parse(b||'{}');}
const server=http.createServer(async(req,res)=>{
 try{
  const u=new URL(req.url,'http://127.0.0.1:8766');
  if(req.method==='GET'&&u.pathname==='/') {res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store'});res.end(fs.readFileSync(path.join(root,'index.html')));return;}
  const parts=u.pathname.split('/').filter(Boolean);
  if(parts[0]==='api'&&parts[1]==='offer'&&parts.length===3){const r=room(parts[2]);if(req.method==='POST'){r.offer=(await body(req)).sdp;json(res,204,{});}else json(res,200,{sdp:r.offer});return;}
  if(parts[0]==='api'&&parts[1]==='answer'&&parts.length===3){const r=room(parts[2]);if(req.method==='POST'){r.answer=(await body(req)).sdp;json(res,204,{});}else json(res,200,{sdp:r.answer});return;}
  if(parts[0]==='api'&&parts[1]==='result'&&parts.length===4&&req.method==='POST'){const r=room(parts[2]);r.results[parts[3]]=await body(req);json(res,204,{});return;}
  if(parts[0]==='api'&&parts[1]==='results'&&parts.length===3){json(res,200,room(parts[2]).results);return;}
  json(res,404,{error:'not_found'});
 } catch(e){json(res,400,{error:String(e.message||e)});}
});
server.listen(8766,'127.0.0.1',()=>process.stdout.write('B1 local signaling fixture listening on 127.0.0.1:8766\n'));
