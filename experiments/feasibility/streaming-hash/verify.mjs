import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createSHA256 } from 'hash-wasm';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';

const vectors=[
  [new Uint8Array(), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'],
  [new TextEncoder().encode('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'],
];
for(const [input,expected] of vectors){
  const wasm=await createSHA256(); wasm.init(); wasm.update(input);
  assert.equal(wasm.digest('hex'),expected,'hash-wasm known-answer vector');
  const nh=sha256.create(); nh.update(input);
  assert.equal(bytesToHex(nh.digest()),expected,'noble known-answer vector');
}

const total=1024**3, chunkSize=4*1024*1024, chunk=new Uint8Array(chunkSize);
const node=createHash('sha256');
for(let left=total;left>0;left-=chunkSize)node.update(chunk.subarray(0,Math.min(left,chunkSize)));
const expected=node.digest('hex');
for(const library of ['hash-wasm','noble']){
  const hasher=library==='hash-wasm'?await createSHA256():sha256.create();
  if(library==='hash-wasm')hasher.init();
  const t=performance.now();
  for(let left=total;left>0;left-=chunkSize){
    const piece=left>=chunkSize?chunk:chunk.subarray(0,left);
    hasher.update(piece);
  }
  const result=library==='hash-wasm'?hasher.digest('hex'):bytesToHex(hasher.digest());
  assert.equal(result,expected,`${library} 1 GiB streaming digest must equal Node/OpenSSL`);
  console.log(JSON.stringify({library,bytes:total,chunkBytes:chunkSize,hashMs:Math.round(performance.now()-t),digest:result,knownAnswerVectors:'2/2 pass'}));
}
console.log('PASS: two FIPS-compatible known-answer checks and both 1 GiB stream digests match Node/OpenSSL');
