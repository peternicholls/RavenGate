onmessage=async e=>{
 const {mode,size}=e.data;
 if(mode==='cancel'){postMessage({started:true});const a=new Uint8Array(8*1024*1024);let n=0;const end=Date.now()+5000;while(Date.now()<end){for(let i=0;i<a.length;i+=4096)n+=a[i];}postMessage({done:true,n});return;}
 const start=performance.now();
 const bytes=new Uint8Array(size);
 for(let i=0;i<size;i++)bytes[i]=(i*31+7)&255;
 const allocation_ready_ms=performance.now()-start;
 const hash=await crypto.subtle.digest('SHA-256',bytes);
 const hex=Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('');
 postMessage({bytes:size,allocation_ready_ms:Math.round(allocation_ready_ms),digest_ms:Math.round(performance.now()-start-allocation_ready_ms),total_ms:Math.round(performance.now()-start),sha256:hex,one_shot_input_bytes:size});
};
