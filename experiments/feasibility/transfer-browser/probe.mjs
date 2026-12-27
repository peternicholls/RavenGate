// Real WebRTC transfer over local host candidates. Synthetic files only.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
const require = createRequire(new URL('../../../frontend/package.json', import.meta.url));
const { chromium, firefox } = require('playwright');
const port = Number(process.env.TRANSFER_TEST_PORT || 5199);
const server = spawn('npm', ['run', 'dev', '--', '--config', new URL('./vite.config.mjs', import.meta.url).pathname, '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
  cwd: new URL('../../../frontend/', import.meta.url), stdio: ['ignore', 'pipe', 'pipe'], detached: true
});
let serverOutput = '';
server.stdout.on('data', b => { serverOutput += b; });
server.stderr.on('data', b => { serverOutput += b; });
const url = 'http://127.0.0.1:' + port;
const waitServer = async () => {
  for (let i = 0; i < 150; i++) {
    if (server.exitCode !== null) throw Error('Vite exited: ' + serverOutput);
    try { if ((await fetch(url)).ok) return; } catch {}
    await new Promise(r => setTimeout(r, 200));
  }
  throw Error('Vite did not start: ' + serverOutput);
};
const browsers = {};
const results = [];
try {
  await waitServer();
  browsers.chrome = await chromium.launch({ channel: 'chrome', headless: true });
  browsers.firefox = await firefox.launch({ headless: true });
  for (const [from, to] of [['chrome', 'chrome'], ['chrome', 'firefox'], ['firefox', 'chrome']]) {
    const a = await browsers[from].newPage(), b = await browsers[to].newPage();
    try {
      await Promise.all([a.goto(url), b.goto(url)]);
      await a.evaluate(() => {
        window.pc = new RTCPeerConnection({ iceServers: [] });
        window.dc = window.pc.createDataChannel('transfer', { ordered: true, protocol: 'p2p-transfer-v1' });
        window.dc.binaryType = 'arraybuffer';
      });
      await b.evaluate(() => {
        window.pc = new RTCPeerConnection({ iceServers: [] });
        window.pc.ondatachannel = e => { window.dc = e.channel; window.dc.binaryType = 'arraybuffer'; };
      });
      const offer = await a.evaluate(async () => {
        await window.pc.setLocalDescription(await window.pc.createOffer());
        if (window.pc.iceGatheringState !== 'complete') await new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(Error('ICE gathering timeout')), 10000);
          window.pc.addEventListener('icegatheringstatechange', () => {
            if (window.pc.iceGatheringState === 'complete') { clearTimeout(timer); resolve(); }
          });
        });
        return window.pc.localDescription.toJSON();
      });
      const answer = await b.evaluate(async offer => {
        await window.pc.setRemoteDescription(offer);
        await window.pc.setLocalDescription(await window.pc.createAnswer());
        if (window.pc.iceGatheringState !== 'complete') await new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(Error('ICE gathering timeout')), 10000);
          window.pc.addEventListener('icegatheringstatechange', () => {
            if (window.pc.iceGatheringState === 'complete') { clearTimeout(timer); resolve(); }
          });
        });
        return window.pc.localDescription.toJSON();
      }, offer);
      await a.evaluate(answer => window.pc.setRemoteDescription(answer), answer);
      await Promise.all([a, b].map(p => p.waitForFunction(() => window.dc?.readyState === 'open', {}, { timeout: 20000 })));
      const init = async role => {
        const { TransferController } = await import('/src/lib/transfer/controller.ts');
        window.counts = { accepted: 0, complete: 0 };
        window.transfer = new TransferController({
          role, connection: { channel: window.dc, maxMessageSize: window.pc.sctp.maxMessageSize, negotiation: 1 },
          onCompletionStatus: async () => true,
          onManifestAccepted: async () => { window.counts.accepted++; },
          onComplete: async () => { window.counts.complete++; }
        });
        window.transfer.subscribe(s => { window.state = s; });
      };
      await Promise.all([a.evaluate(init, 'sender'), b.evaluate(init, 'receiver')]);
      const start = Date.now();
      await a.evaluate(async () => {
        const bytes = new Uint8Array(8 * 1024 * 1024 + 37);
        for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 31 + (i >>> 8) * 17) & 255;
        await window.transfer.send([new File([], 'empty.txt'), new File([bytes], 'rush.mov'), new File(['abc'], 'notes.txt')]);
      });
      await b.waitForFunction(() => window.state?.phase === 'awaiting_acceptance');
      assert.equal(await b.evaluate(() => window.state.files.every(f => f.bytes === 0) && window.counts.accepted === 0), true);
      await b.evaluate(() => window.transfer.accept());
      await Promise.all([a, b].map(p => p.waitForFunction(() => ['complete', 'failed', 'cancelled', 'reconnecting'].includes(window.state?.phase), {}, { timeout: 60000 })));
      const states = await Promise.all([a, b].map(p => p.evaluate(() => ({
        phase: window.state.phase, error: window.state.error, files: window.state.files.map(f => ({ size: f.size, bytes: f.bytes, status: f.status, available: f.available })), counts: window.counts
      }))));
      assert.equal(states[0].phase, 'complete', JSON.stringify(states));
      assert.equal(states[1].phase, 'complete', JSON.stringify(states));
      assert.equal(states[1].counts.complete, 1);
      const digests = await b.evaluate(async () => {
        const blobs = [];
        const create = URL.createObjectURL;
        const click = HTMLAnchorElement.prototype.click;
        URL.createObjectURL = blob => { blobs.push(blob); return 'blob:synthetic'; };
        HTMLAnchorElement.prototype.click = () => {};
        try { for (const id of ['1', '2', '3']) window.transfer.downloadFile(id); }
        finally { URL.createObjectURL = create; HTMLAnchorElement.prototype.click = click; }
        return await Promise.all(blobs.map(async blob => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())), x => x.toString(16).padStart(2, '0')).join('')));
      });
      const expected = [
        createHash('sha256').update('').digest('hex'),
        (() => { const bytes = Buffer.alloc(8 * 1024 * 1024 + 37); for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 31 + (i >>> 8) * 17) & 255; return createHash('sha256').update(bytes).digest('hex'); })(),
        createHash('sha256').update('abc').digest('hex')
      ];
      assert.deepEqual(digests, expected);
      results.push({ from, to, versions: [browsers[from].version(), browsers[to].version()], files: 3,
        bytes: states[1].files.reduce((n, f) => n + f.bytes, 0), elapsedMs: Date.now() - start,
        verification: 'Node/OpenSSL matched', gatedBeforeAcceptance: true, completionReports: 1 });
    } finally { await Promise.all([a.close(), b.close()]); }
  }
  console.log(JSON.stringify(results, null, 2));
} finally {
  await Promise.all(Object.values(browsers).map(b => b.close()));
  try { process.kill(-server.pid, 'SIGTERM'); } catch {}
}
