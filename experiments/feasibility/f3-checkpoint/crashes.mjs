// Synthetic crash-boundary test using disposable Chromium OPFS and IndexedDB.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import assert from 'node:assert/strict';
const require=createRequire(new URL('../../../frontend/package.json',import.meta.url));
const {chromium}=require('playwright');
const server=createServer((_,res)=>{res.writeHead(200,{'content-type':'text/html'});res.end('<!doctype html><title>Crash probe</title>');});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({channel:'chrome',headless:true});
const context=await browser.newContext();
const results=[];
try {
 for(const boundary of ['before_close','after_close_before_checkpoint','after_checkpoint','missing_output']) {
   let page=await context.newPage(); await page.goto(url);
   await page.evaluate(async boundary=>{
     const root=await navigator.storage.getDirectory();
     const handle=await root.getFileHandle(boundary,{create:true});
     const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('crash-'+boundary,1);r.onupgradeneeded=()=>r.result.createObjectStore('records');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
     const commit=record=>new Promise((resolve,reject)=>{const tx=db.transaction('records','readwrite');tx.objectStore('records').put(record,'state');tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});
     const chunk=new Uint8Array(4096);chunk.fill(7);
     const hash=async data=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),x=>x.toString(16).padStart(2,'0')).join('');
     const digest=await hash(chunk);
     let out=await handle.createWritable(); await out.write(chunk); await out.close();
     await commit({handle,committed:1,digest,chunkBytes:chunk.length});
     if(boundary==='missing_output') {await root.removeEntry(boundary);db.close();return;}
     out=await handle.createWritable({keepExistingData:true});
     await out.write({type:'write',position:chunk.length,data:chunk});
     if(boundary==='before_close') {window.openWriter=out;return;} // Destroy page with writer open.
     await out.close();
     if(boundary==='after_close_before_checkpoint') return;
     await commit({handle,committed:2,digest,chunkBytes:chunk.length});
     db.close();
   },boundary);
   await page.close(); // Simulate loss of the document at the named boundary.
   page=await context.newPage();await page.goto(url);
   const result=await page.evaluate(async boundary=>{
     const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('crash-'+boundary);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
     const record=await new Promise((resolve,reject)=>{const r=db.transaction('records').objectStore('records').get('state');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
     let fileSize=null,valid=0,writeError=null;
     try {
       const file=await record.handle.getFile();fileSize=file.size;
       for(let i=0;i<record.committed;i++) {
         const chunk=await file.slice(i*record.chunkBytes,(i+1)*record.chunkBytes).arrayBuffer();
         const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',chunk)),x=>x.toString(16).padStart(2,'0')).join('');
         if(chunk.byteLength!==record.chunkBytes||digest!==record.digest) break;
         valid++;
       }
     } catch(e) {writeError=e.name;}
     if(boundary==='missing_output') {
       try {const w=await record.handle.createWritable({keepExistingData:true});await w.abort();}catch(e){writeError=e.name;}
     }
     db.close();
     return {boundary,checkpointChunks:record.committed,fileSize,validatedChunks:valid,writeError};
   },boundary);
   results.push(result);
   await page.close();
 }
 assert.deepEqual(results.map(r=>r.validatedChunks),[1,1,2,0]);
 assert.equal(results[0].fileSize,4096);
 assert.equal(results[1].fileSize,8192);
 assert.equal(results[2].fileSize,8192);
 assert.equal(results[3].writeError,'NotFoundError');
 console.log(JSON.stringify({browser:browser.version(),results},null,2));
} finally {await context.close();await browser.close();server.close();}
