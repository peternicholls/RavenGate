// Simultaneous page loss and durable recovery using isolated browser contexts.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
const require = createRequire(new URL('../../../frontend/package.json', import.meta.url));
const { chromium } = require('playwright');
const port = Number(process.env.TRANSFER_TEST_PORT || 5201);
const server = spawn('npm', ['run', 'dev', '--', '--config', new URL('./vite.config.mjs', import.meta.url).pathname,
  '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
  cwd: new URL('../../../frontend/', import.meta.url), stdio: ['ignore', 'pipe', 'pipe'], detached: true
});
let output = '';
server.stdout.on('data', b => { output += b; });
server.stderr.on('data', b => { output += b; });
const url = 'http://127.0.0.1:' + port;
const binding = {
  shareId: 'aaaaaaaa-1234-4123-8123-123456789abc',
  peerBinding: 'bbbbbbbb-1234-4123-8123-123456789abc'
};
const size = 34 * 1024 * 1024 + 37;
async function startPages(contexts, negotiation) {
  const pages = await Promise.all(contexts.map(c => c.newPage()));
  const [a, b] = pages;
  await Promise.all(pages.map(p => p.goto(url)));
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
  await Promise.all(pages.map(p => p.waitForFunction(() => window.dc?.readyState === 'open', {}, { timeout: 20000 })));
  for (const [i, p] of pages.entries()) {
    await p.evaluate(async ({ role, negotiation, binding }) => {
      const { TransferController } = await import('/src/lib/transfer/controller.ts');
      const storage = await import('/src/lib/transfer/storage.ts');
      window.storage = storage;
      window.counts = { gate: 0, complete: 0, sentBytes: 0 };
      const send = window.dc.send.bind(window.dc);
      window.dc.send = data => { window.counts.sentBytes += data.byteLength ?? 0; send(data); };
      window.transfer = new TransferController({
        role, connection: { channel: window.dc, maxMessageSize: window.pc.sctp.maxMessageSize, negotiation, peerBinding: binding.peerBinding },
        recovery: { shareId: binding.shareId, identity: role + '-account' },
        onCompletionStatus: async () => true,
          onManifestAccepted: async () => { window.counts.gate++; },
        onComplete: async () => { window.counts.complete++; }
      });
      window.transfer.subscribe(s => { window.state = s; });
      window.source = size => {
        const bytes = new Uint8Array(size);
        for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 31 + (i >>> 8) * 17) & 255;
        return [new File([bytes], 'synthetic.bin')];
      };
    }, { role: i ? 'receiver' : 'sender', negotiation, binding });
  }
  return pages;
}
let browser;
try {
  let ready = false;
  for (let i = 0; i < 150; i++) {
    if (server.exitCode !== null) throw Error(output);
    try { if ((await fetch(url)).ok) { ready = true; break; } } catch {}
    await new Promise(r => setTimeout(r, 200));
  }
  if (!ready) throw Error(output);
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const contexts = await Promise.all([browser.newContext(), browser.newContext()]);
  let [a, b] = await startPages(contexts, 1);
  await a.evaluate(async size => { window.transfer.setRateLimit(10); await window.transfer.send(window.source(size)); }, size);
  await b.waitForFunction(() => window.state.phase === 'awaiting_acceptance');
  await b.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const output = await window.storage.DurableOutput.create(root, window.state.manifest, window.transfer.recoveryBinding);
    await window.transfer.accept(output);
  });
  await a.waitForFunction(() => window.state.files[0].bytes >= 18 * 1024 * 1024, {}, { timeout: 60000, polling: 250 });
  const before = await b.evaluate(() => ({ bytes: window.state.files[0].bytes, folder: window.state.outputFolder }));
  assert.ok(before.folder);
  // Destroy both documents without calling dispose. The unclosed write is lost.
  await b.close(); await a.close();
  [a, b] = await startPages(contexts, 2);
  assert.equal(await a.evaluate(() => window.transfer.prepareRecovery()), true);
  assert.equal(await b.evaluate(() => window.transfer.prepareRecovery()), true);
  // The sender can reselect and hash while the receiver is still reviewing.
  await a.evaluate(async size => { await window.transfer.recover(window.source(size)); }, size);
  await b.waitForFunction(() => window.state.phase === 'recovery_ready');
  await new Promise(r => setTimeout(r, 100));
  await b.evaluate(() => window.transfer.recover());
  await Promise.all([a, b].map(p => p.waitForFunction(() => ['complete', 'failed', 'cancelled'].includes(window.state.phase), {}, { timeout: 120000, polling: 250 })));
  const states = await Promise.all([a, b].map(p => p.evaluate(() => ({ phase: window.state.phase, error: window.state.error,
    folder: window.state.outputFolder, counts: window.counts, bytes: window.state.files[0].bytes }))));
  assert.equal(states[0].phase, 'complete', JSON.stringify(states));
  assert.equal(states[1].phase, 'complete', JSON.stringify(states));
  assert.ok(states[0].counts.sentBytes < size, JSON.stringify(states));
  const actual = await b.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const dir = await root.getDirectoryHandle(window.state.outputFolder);
    const file = await (await dir.getFileHandle('synthetic.bin')).getFile();
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer())), b => b.toString(16).padStart(2, '0')).join('');
  });
  const bytes = Buffer.alloc(size);
  for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 31 + (i >>> 8) * 17) & 255;
  assert.equal(actual, createHash('sha256').update(bytes).digest('hex'));
  assert.equal(states[1].counts.complete, 1);
  console.log(JSON.stringify({ browser: browser.version(), bytes: size, beforeCrashBytes: before.bytes,
    resumedWireBytes: states[0].counts.sentBytes, verified: 'Node/OpenSSL matched', completionReports: 1 }, null, 2));
  await Promise.all(contexts.map(c => c.close()));
} finally {
  await browser?.close();
  try { if (server.pid) process.kill(-server.pid, 'SIGTERM'); } catch {}
}
