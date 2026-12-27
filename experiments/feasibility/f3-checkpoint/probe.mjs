// Synthetic OPFS checkpoint experiment. Uses a disposable browser profile and origin.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
const require=createRequire(new URL('../../../frontend/package.json',import.meta.url));
const {chromium}=require('playwright');
const server=createServer((_,res)=>{res.writeHead(200,{'content-type':'text/html'});res.end('<!doctype html><title>Checkpoint probe</title>');});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({channel:'chrome',headless:true});
try {
 const page=await browser.newPage();
 await page.goto('http://127.0.0.1:'+server.address().port);
 const initial=await page.evaluate(async()=>{
   if(!navigator.storage?.getDirectory) return {supported:false};
   const root=await navigator.storage.getDirectory();
   const handle=await root.getFileHandle('synthetic-checkpoint.bin',{create:true});
   const db=await new Promise((resolve,reject)=>{
     const req=indexedDB.open('synthetic-checkpoint',1);
     req.onupgradeneeded=()=>req.result.createObjectStore('records');
     req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
   });
   const save=record=>new Promise((resolve,reject)=>{
     const tx=db.transaction('records','readwrite');tx.objectStore('records').put(record,'checkpoint');
     tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);
   });
   const timings=[];
   const MiB=1024*1024, chunk=new Uint8Array(4*MiB);
   chunk.fill(0x5a);
   const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
   const expected=await digest(chunk);
   let beforeClose, afterClose;
   for(let i=0;i<16;i++){
     const start=performance.now();
     const output=await handle.createWritable({keepExistingData:true});
     await output.write({type:'write',position:i*chunk.length,data:chunk});
     beforeClose=(await handle.getFile()).size;
     await output.close();
     afterClose=(await handle.getFile()).size;
     await save({handle,committed:i+1,chunkBytes:chunk.length,digest:expected});
     timings.push(Math.round(performance.now()-start));
   }
   const out=await handle.createWritable({keepExistingData:true});
   await out.write({type:'write',position:16*chunk.length,data:chunk});
   await out.abort();
   const afterAbort=(await handle.getFile()).size;
   db.close();
   return {supported:true,beforeClose,afterClose,afterAbort,timingsMs:timings};
 });
 await page.reload();
 const restored=await page.evaluate(async()=>{
   const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('synthetic-checkpoint');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
   const record=await new Promise((resolve,reject)=>{const r=db.transaction('records').objectStore('records').get('checkpoint');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
   const file=await record.handle.getFile();
   const bytes=await file.slice(0,record.chunkBytes).arrayBuffer();
   const actual=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
   const writer=await record.handle.createWritable({keepExistingData:true});
   await writer.write({type:'write',position:0,data:new Uint8Array(record.chunkBytes)});
   await writer.close();
   const changed=await (await record.handle.getFile()).slice(0,record.chunkBytes).arrayBuffer();
   const changedHash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',changed)),x=>x.toString(16).padStart(2,'0')).join('');
   db.close();
   await navigator.storage.getDirectory().then(root=>root.removeEntry('synthetic-checkpoint.bin'));
   indexedDB.deleteDatabase('synthetic-checkpoint');
   return {committedChunks:record.committed,size:file.size,firstChunkValid:actual===record.digest,modifiedChunkRejected:changedHash!==record.digest};
 });
 console.log(JSON.stringify({browser:browser.version(),initial,restored},null,2));
} finally {await browser.close();server.close();}
