import { createSHA256 } from '/streaming-hash/node_modules/hash-wasm/dist/index.esm.js';
import { sha256 } from '/streaming-hash/node_modules/@noble/hashes/sha2.js';
import { bytesToHex } from '/streaming-hash/node_modules/@noble/hashes/utils.js';
let cancelled=false;
onmessage=async e=>{
 if(e.data.type==='cancel'){cancelled=true;return;}
 if(e.data.type!=='hash')return;
 const {library,bytes,chunkBytes,file}=e.data;
 const chunk=new Uint8Array(chunkBytes); // one fixed-size input buffer, reused for whole file
 let hasher;
 if(library==='hash-wasm'){hasher=await createSHA256();hasher.init();}
 else if(library==='noble'){hasher=sha256.create();}
 else throw Error('unknown library');
 const start=performance.now();let done=0;
 while(done<bytes){
   if(cancelled){postMessage({type:'cancelled',done,elapsed_ms:Math.round(performance.now()-start),input_buffer_bytes:chunkBytes,fileInput:!!file});return;}
   const length=Math.min(chunkBytes,bytes-done);
   const input=file?new Uint8Array(await file.slice(done,done+length).arrayBuffer()):(length===chunkBytes?chunk:chunk.subarray(0,length));
   hasher.update(input);
   done+=length;
   if(done%(64*1024*1024)===0||done===bytes)postMessage({type:'progress',done});
   await new Promise(r=>setTimeout(r,0));
 }
 const digest=library==='hash-wasm'?hasher.digest('hex'):bytesToHex(hasher.digest());
 postMessage({type:'done',digest,hash_ms:Math.round(performance.now()-start),chunk_bytes:chunkBytes,input_buffer_bytes:chunkBytes});
};
