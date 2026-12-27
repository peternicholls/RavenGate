// Synthetic same-host SCTP probe. No SDP, addresses, or payloads are recorded.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
const require = createRequire(new URL('../../../frontend/package.json', import.meta.url));
const { chromium, firefox } = require('playwright');
const server = createServer((_, res) => { res.writeHead(200, {'content-type':'text/html'}); res.end('<!doctype html><title>SCTP size probe</title>'); });
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const url = 'http://127.0.0.1:' + server.address().port;
const browsers = {};
const sizes = [16384, 65536, 65536+68, 1048576+68, 4194304+68];
const results = [];
try {
  browsers.chrome = await chromium.launch({channel:'chrome', headless:true});
  browsers.firefox = await firefox.launch({headless:true});
  browsers.firefoxPeer = await firefox.launch({headless:true});
  for (const [from,to] of [['chrome','firefox'],['firefox','chrome'],['chrome','chrome'],['firefox','firefox']]) {
    const a = await browsers[from].newPage(), b = await browsers[from === 'firefox' && to === 'firefox' ? 'firefoxPeer' : to].newPage();
    await Promise.all([a.goto(url), b.goto(url)]);
    try {
      await a.evaluate(() => {
        window.pc = new RTCPeerConnection({iceServers:[]});
        window.dc = window.pc.createDataChannel('transfer', {ordered:true,protocol:'p2p-transfer-v1'});
        window.dc.binaryType='arraybuffer';
      });
      await b.evaluate(() => {
        window.pc = new RTCPeerConnection({iceServers:[]});
        window.pc.ondatachannel = e => {
          window.dc=e.channel; window.dc.binaryType='arraybuffer';
          window.dc.onmessage = m => { if(window.dc.readyState==='open') window.dc.send(String(m.data.byteLength)); };
        };
      });
      const offer = await a.evaluate(async () => {
        await window.pc.setLocalDescription(await window.pc.createOffer());
        if(window.pc.iceGatheringState!=='complete') await new Promise((resolve,reject) => {
          const t=setTimeout(()=>reject(Error('ICE timeout')),10000);
          window.pc.addEventListener('icegatheringstatechange',()=>{if(window.pc.iceGatheringState==='complete'){clearTimeout(t);resolve();}});
        });
        return window.pc.localDescription.toJSON();
      });
      const answer = await b.evaluate(async offer => {
        await window.pc.setRemoteDescription(offer);
        await window.pc.setLocalDescription(await window.pc.createAnswer());
        if(window.pc.iceGatheringState!=='complete') await new Promise((resolve,reject) => {
          const t=setTimeout(()=>reject(Error('ICE timeout')),10000);
          window.pc.addEventListener('icegatheringstatechange',()=>{if(window.pc.iceGatheringState==='complete'){clearTimeout(t);resolve();}});
        });
        return window.pc.localDescription.toJSON();
      },offer);
      await a.evaluate(answer => window.pc.setRemoteDescription(answer),answer);
      await Promise.all([a,b].map(p=>p.waitForFunction(()=>window.dc?.readyState==='open',{},{timeout:15000})));
      const max = await a.evaluate(()=>window.pc.sctp?.maxMessageSize);
      const ver = [browsers[from].version(), browsers[to].version()];
      for (const size of sizes) {
        const result = await a.evaluate(async size => {
          const dc=window.dc;
          return await new Promise(resolve=>{
            const timer=setTimeout(()=>{dc.onmessage=null;resolve('ack_timeout');},5000);
            dc.onmessage=e=>{clearTimeout(timer);dc.onmessage=null;resolve(String(e.data)===String(size)?'ack':'wrong_ack');};
            try { dc.send(new Uint8Array(size)); }
            catch(e) {clearTimeout(timer);dc.onmessage=null;resolve(e.name);}
          });
        },size);
        results.push({from,to,versions:ver,max:Number.isFinite(max)?max:'unbounded',size,result});
        if(result==='ack_timeout') break; // avoid late acknowledgments contaminating later probes
      }
    } catch(e) {
      const diagnostics=await Promise.all([a,b].map(p=>p.evaluate(()=>({ice:window.pc?.iceConnectionState,localCandidates:(window.pc?.localDescription?.sdp.match(/^a=candidate:/gm)||[]).length,remoteCandidates:(window.pc?.remoteDescription?.sdp.match(/^a=candidate:/gm)||[]).length})).catch(()=>({}))));
      results.push({from,to,error:String(e).split('\n')[0],diagnostics});
    }
    await Promise.all([a.close(),b.close()]);
  }
} finally {
  await Promise.all(Object.values(browsers).map(b=>b.close()));
  server.close();
}
console.log(JSON.stringify(results,null,2));
