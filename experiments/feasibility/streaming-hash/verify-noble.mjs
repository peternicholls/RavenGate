import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {sha256} from '@noble/hashes/sha2.js';
import {bytesToHex} from '@noble/hashes/utils.js';
const pkg=JSON.parse(await readFile(new URL('./node_modules/@noble/hashes/package.json',import.meta.url)));
const lock=JSON.parse(await readFile(new URL('./package-lock.json',import.meta.url)));
assert.equal(pkg.version,'2.5.1');
assert.equal(lock.packages['node_modules/@noble/hashes'].version,'2.5.1');
assert.match(lock.packages['node_modules/@noble/hashes'].integrity,/^sha512-/);
const vectors=[
 [new Uint8Array(), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'],
 [new TextEncoder().encode('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad']
];
for(const [bytes,expected] of vectors) {
 const h=sha256.create();h.update(bytes);assert.equal(bytesToHex(h.digest()),expected);
}
const cases=[1,55,56,63,64,65,127,128,129,65535,65536,65537,4194303,4194304,4194305];
for(const size of cases) {
 const data=Uint8Array.from({length:size},(_,i)=>(i*31+(i>>>8)*17+29)&255);
 const reference=createHash('sha256').update(data).digest('hex');
 for(const step of [1,63,64,65,4096,4194304]) {
  if(size>65537&&step<4096)continue;
  const h=sha256.create();
  for(let i=0;i<size;i+=step)h.update(data.subarray(i,Math.min(i+step,size)));
  assert.equal(bytesToHex(h.digest()),reference,`size=${size} step=${step}`);
 }
}
console.log(JSON.stringify({version:pkg.version,lockIntegrity:lock.packages['node_modules/@noble/hashes'].integrity,knownAnswers:2,boundaryCases:cases.length,crossCheck:'Node/OpenSSL',status:'pass'}));
