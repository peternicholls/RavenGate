import { parentPort, workerData } from 'node:worker_threads';
import { createSHA256 } from 'hash-wasm';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
const {library,bytes,chunkBytes}=workerData;
const hash=library==='hash-wasm'?await createSHA256():sha256.create();
if(library==='hash-wasm')hash.init();
const chunk=new Uint8Array(chunkBytes);
parentPort.postMessage({type:'ready',chunkBytes});
const t=performance.now();let done=0;
while(done<bytes){const n=Math.min(chunkBytes,bytes-done);hash.update(n===chunkBytes?chunk:chunk.subarray(0,n));done+=n;if(done%(64*1024*1024)===0)parentPort.postMessage({type:'progress',done});}
const digest=library==='hash-wasm'?hash.digest('hex'):bytesToHex(hash.digest());
parentPort.postMessage({type:'done',digest,hash_ms:Math.round(performance.now()-t),bytes,chunkBytes});
