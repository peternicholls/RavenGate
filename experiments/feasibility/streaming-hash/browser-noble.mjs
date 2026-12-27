import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const require=createRequire(new URL('../../../frontend/package.json',import.meta.url));
const {chromium,firefox}=require('playwright');
const server=spawn(process.execPath,[new URL('./server.mjs',import.meta.url).pathname],{stdio:['ignore','pipe','inherit']});
await new Promise((resolve,reject)=>{server.stdout.once('data',resolve);server.once('error',reject);server.once('exit',code=>reject(Error('server exited '+code)));});
const results=[];
try {
 for(const [name,launch] of [['chrome',()=>chromium.launch({channel:'chrome',headless:true})],['firefox',()=>firefox.launch({headless:true})]]) {
  const browser=await launch();
  try {
   const page=await browser.newPage();await page.goto('http://127.0.0.1:8767/streaming-hash/');
   for(const size of [64*1024*1024,1024*1024*1024,0]) {
    const r=await page.evaluate(async size=>{
     const worker=new Worker('/streaming-hash/stream-worker.mjs',{type:'module'});
     const ui=[],start=performance.now();let previous=start,cancelAt=null;
     const timer=setInterval(()=>{const now=performance.now();ui.push(Math.max(0,now-previous-20));previous=now;},20);
     return await new Promise((resolve,reject)=>{
      worker.onerror=e=>{clearInterval(timer);worker.terminate();reject(Error(e.message));};
      worker.onmessage=e=>{
       if(e.data.type==='progress'){
        if(size===0&&e.data.done>=128*1024*1024&&!cancelAt){cancelAt=performance.now();worker.postMessage({type:'cancel'});}
        return;
       }
       clearInterval(timer);worker.terminate();
       const sorted=ui.sort((a,b)=>a-b);
       resolve({type:e.data.type,digest:e.data.digest,done:e.data.done,elapsedMs:Math.round(performance.now()-start),uiProbeCount:sorted.length,uiP95Ms:sorted.length?Math.round(sorted[Math.floor((sorted.length-1)*.95)]*100)/100:null,cancelResponseMs:cancelAt?Math.round((performance.now()-cancelAt)*100)/100:null});
      };
      worker.postMessage({type:'hash',library:'noble',bytes:size||1024**3,chunkBytes:4*1024*1024});
     });
    },size);
    if(size) {
     const expected=createHash('sha256'),block=new Uint8Array(4*1024*1024);
     for(let left=size;left>0;left-=block.length)expected.update(block.subarray(0,Math.min(left,block.length)));
     assert.equal(r.digest,expected.digest('hex'));assert.equal(r.type,'done');
    } else assert.equal(r.type,'cancelled');
    results.push({name,version:browser.version(),bytes:size||1024**3,...r,crossCheck:size?'Node/OpenSSL pass':null});
   }
   await page.close();
  } finally {await browser.close();}
 }
 console.log(JSON.stringify(results,null,2));
} finally {server.kill('SIGTERM');}
