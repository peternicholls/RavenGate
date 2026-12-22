import { Worker } from 'node:worker_threads';
const total=1024**3,chunkBytes=4*1024*1024;
for(const library of ['hash-wasm','noble']){
  const worker=new Worker(new URL('./rss-worker.mjs',import.meta.url),{workerData:{library,bytes:total,chunkBytes}});
  const result=await new Promise((resolve,reject)=>{
    let cancelAt=null,ended=false;
    worker.on('message',async m=>{
      if(m.type==='progress'&&m.done>=128*1024*1024&&!ended){ended=true;cancelAt=performance.now();const code=await worker.terminate();resolve({library,requestedAtBytes:m.done,terminateMs:Math.round((performance.now()-cancelAt)*100)/100,exitCode:code,workerCompleted:false});}
      else if(m.type==='done'&&!ended)resolve({library,completed:true});
    });
    worker.on('error',reject);
  });
  console.log(JSON.stringify(result));
}
