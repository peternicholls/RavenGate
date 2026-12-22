import { Worker } from 'node:worker_threads';
const bytes=1024*1024*1024,chunkBytes=4*1024*1024;
for(const library of ['hash-wasm','noble']){
  const baseline=process.memoryUsage().rss;let peak=baseline;let done=0;const t=performance.now();
  const worker=new Worker(new URL('./rss-worker.mjs',import.meta.url),{workerData:{library,bytes,chunkBytes}});
  const sampler=setInterval(()=>{peak=Math.max(peak,process.memoryUsage().rss);},20);
  const result=await new Promise((resolve,reject)=>{worker.on('message',m=>{if(m.type==='progress')done=m.done;else if(m.type==='done')resolve(m);});worker.on('error',reject);});
  clearInterval(sampler);peak=Math.max(peak,process.memoryUsage().rss);await worker.terminate();
  console.log(JSON.stringify({library,expectedBytes:bytes,hash_ms:result.hash_ms,digest:result.digest,baselineRssBytes:baseline,peakRssBytes:peak,incrementalRssBytes:peak-baseline,progressBytes:done,total_elapsed_ms:Math.round(performance.now()-t)}));
}
