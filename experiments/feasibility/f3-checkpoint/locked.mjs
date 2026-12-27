import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import assert from 'node:assert/strict';
const require=createRequire(new URL('../../../frontend/package.json',import.meta.url));
const {chromium}=require('playwright');
const server=createServer((_,res)=>{res.writeHead(200,{'content-type':'text/html'});res.end('<!doctype html><title>Lock probe</title>');});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({channel:'chrome',headless:true});
try {
 const page=await browser.newPage();await page.goto('http://127.0.0.1:'+server.address().port);
 const result=await page.evaluate(async()=>{
  const root=await navigator.storage.getDirectory(),handle=await root.getFileHandle('locked-synthetic',{create:true});
  const code=`onmessage=async e=>{try{const lock=await e.data.createSyncAccessHandle();postMessage('locked');onmessage=()=>{lock.close();postMessage('released');};}catch(e){postMessage(e.name);}}`;
  const url=URL.createObjectURL(new Blob([code],{type:'text/javascript'}));
  const worker=new Worker(url);
  const next=()=>new Promise(resolve=>{worker.onmessage=e=>resolve(e.data);});
  let reply=next();worker.postMessage(handle);const lock=await reply;
  let writeError=null;
  try {const out=await handle.createWritable({keepExistingData:true});await out.abort();}catch(e){writeError=e.name;}
  reply=next();worker.postMessage('release');const release=await reply;
  const out=await handle.createWritable();await out.abort();
  worker.terminate();URL.revokeObjectURL(url);await root.removeEntry('locked-synthetic');
  return {lock,writeError,release,writeAfterRelease:true};
 });
 assert.equal(result.lock,'locked');
 assert.equal(result.writeError,'NoModificationAllowedError');
 assert.equal(result.release,'released');
 console.log(JSON.stringify({browser:browser.version(),...result},null,2));
} finally {await browser.close();server.close();}
